/**
 * Checks the YagoutPay client, webhook verification, outcome rules and central
 * log against a fake API. Needs no database, keys or network:
 *
 *   node scripts/yagout-selftest.mjs
 *
 * With sandbox keys in the environment it also opens and reads back one real
 * sandbox session:
 *
 *   YAGOUTPAY_PUBLISHABLE_KEY=yp_pk_test_... YAGOUTPAY_SECRET_KEY=yp_sk_test_... \
 *   node scripts/yagout-selftest.mjs --sandbox
 */

import { createHmac } from "node:crypto"
import assert from "node:assert/strict"
import {
  createYagoutSession,
  getYagoutSession,
  isYagoutCheckoutUrl,
  normalizeYagoutPhone,
  yagoutModeOf,
  YagoutApiError,
} from "../src/lib/yagout-api.ts"
import { logYagoutWebhook, maskYagoutSecrets, yagoutCallLogger } from "../src/lib/yagout-log.ts"
import { yagoutOutcome } from "../src/lib/yagout-outcome.ts"
import { verifyYagoutWebhook } from "../src/lib/yagout-webhook.ts"

let failures = 0
async function test(label, run) {
  try {
    await run()
    console.log(`PASS  ${label}`)
  } catch (error) {
    failures++
    console.log(`FAIL  ${label}\n      ${error.message}`)
  }
}

const realFetch = globalThis.fetch
const keys = (n) => ({ publishableKey: `yp_pk_test_${n}`, secretKey: `yp_sk_test_${n}` })
const json = (status, body) => new Response(JSON.stringify(body), { status })
const session = (over = {}) => ({
  sessionId: "cs_1", requestId: "refabc", amount: 250, currency: "ETB", status: "open",
  checkoutUrl: "https://portal.yagoutpay.com/checkout/cs_1?t=x", ...over,
})
const urls = { successUrl: "https://a.et/s", failUrl: "https://a.et/f", cancelUrl: "https://a.et/c" }

/** Answers token requests itself and passes the rest to `handler`. */
function fakeApi(handler) {
  const calls = { token: 0, api: [] }
  globalThis.fetch = async (url, init) => {
    if (url.endsWith("/auth/token")) {
      calls.token++
      return json(200, { token_type: "Bearer", access_token: `tok${calls.token}`, expires_in: 3600 })
    }
    calls.api.push({ url, ...init })
    return handler(calls.api.length, url, init)
  }
  return calls
}

await test("keys choose the environment, and mixed or malformed keys are refused", () => {
  assert.equal(yagoutModeOf(keys("a")), "sandbox")
  assert.equal(yagoutModeOf({ publishableKey: "yp_pk_live_a", secretKey: "yp_sk_live_a" }), "live")
  assert.equal(yagoutModeOf({ publishableKey: "yp_pk_live_a", secretKey: "yp_sk_test_a" }), null)
  assert.equal(yagoutModeOf({ publishableKey: "202505060003", secretKey: "x" }), null)
})

await test("phone numbers become the documented local form", () => {
  for (const phone of ["0912345678", "912345678", "251912345678", "+251 912-345-678"]) {
    assert.equal(normalizeYagoutPhone(phone), "0912345678")
  }
  assert.equal(normalizeYagoutPhone("12345"), null)
})

await test("a session is created with the documented request, sharing one token", async () => {
  const calls = fakeApi(() => json(201, { success: true, data: session() }))
  const input = { requestId: "refabc", amount: 250.004, customerPhone: "251912345678", description: "Tea", ...urls }
  const [created] = await Promise.all([createYagoutSession(keys("b"), input), createYagoutSession(keys("b"), input)])
  assert.equal(created.checkoutUrl, session().checkoutUrl)
  assert.equal(calls.token, 1)
  assert.equal(calls.api[0].url, "https://portal.yagoutpay.com/api/sandbox/v1/checkout/sessions")
  assert.equal(calls.api[0].headers.Authorization, "Bearer tok1")
  assert.deepEqual(JSON.parse(calls.api[0].body), {
    requestId: "refabc", amount: 250, description: "Tea", customerPhone: "0912345678", ...urls,
  })
})

await test("a rejected token is renewed once", async () => {
  const calls = fakeApi((n) => (n === 1 ? json(401, { error: "unauthorized" }) : json(200, { data: session() })))
  assert.equal((await getYagoutSession(keys("c"), "refabc")).status, "open")
  assert.equal(calls.token, 2)
})

await test("a session that keeps being refused fails without looping", async () => {
  const calls = fakeApi(() => json(401, { error: "unauthorized" }))
  await assert.rejects(getYagoutSession(keys("d"), "refabc"), YagoutApiError)
  assert.equal(calls.api.length, 2)
})

await test("an unknown session is null, but an outage is an error", async () => {
  fakeApi(() => json(404, { success: false, error: "not_found" }))
  assert.equal(await getYagoutSession(keys("e"), "refabc"), null)
  fakeApi(() => new Response("<html>", { status: 502 }))
  await assert.rejects(getYagoutSession(keys("e"), "refabc"), { httpStatus: 502 })
  fakeApi(() => new Response("<html>", { status: 200 }))
  await assert.rejects(getYagoutSession(keys("e"), "refabc"), { code: "unexpected_response" })
})

await test("customers are only ever sent to a YagoutPay https page", () => {
  assert.equal(isYagoutCheckoutUrl("https://portal.yagoutpay.com/checkout/cs_1"), true)
  assert.equal(isYagoutCheckoutUrl("http://portal.yagoutpay.com/checkout/cs_1"), false)
  assert.equal(isYagoutCheckoutUrl("https://yagoutpay.com.evil.et/"), false)
  assert.equal(isYagoutCheckoutUrl(null), false)
})

await test("webhook signatures: valid passes; tampered, stale, unsigned and wrong-secret fail", () => {
  const now = 1_800_000_000_000
  const body = '{"type":"payment.succeeded"}'
  const sign = (t, secret = "whsec_a") =>
    `t=${t},v1=${createHmac("sha256", secret).update(`${t}.${body}`).digest("hex")}`
  assert.equal(verifyYagoutWebhook(body, sign(now / 1000), "whsec_a", now), true)
  assert.equal(verifyYagoutWebhook(body + " ", sign(now / 1000), "whsec_a", now), false)
  assert.equal(verifyYagoutWebhook(body, sign(now / 1000 - 301), "whsec_a", now), false)
  assert.equal(verifyYagoutWebhook(body, sign(now / 1000, "whsec_b"), "whsec_a", now), false)
  assert.equal(verifyYagoutWebhook(body, null, "whsec_a", now), false)
  assert.equal(verifyYagoutWebhook(body, sign(now / 1000, ""), "", now), false)
  assert.equal(verifyYagoutWebhook(body, `t=${now / 1000},v1=zz`, "whsec_a", now), false)
})

await test("outcome rules", () => {
  const outcome = (over) => yagoutOutcome(session(over), 250)
  assert.equal(outcome({ status: "completed" }).kind, "paid")
  assert.equal(outcome({ status: "completed", amount: 249 }).reason, "AMOUNT_MISMATCH")
  assert.equal(outcome({ status: "completed", amount: null }).reason, "AMOUNT_MISMATCH")
  assert.equal(yagoutOutcome(session({ status: "completed" }), NaN).reason, "AMOUNT_MISMATCH")
  assert.equal(outcome({ status: "completed", currency: "USD" }).reason, "CURRENCY_MISMATCH")
  assert.equal(outcome({ status: "failed" }).kind, "failed")
  assert.equal(outcome({ status: "cancelled" }).kind, "failed")
  assert.equal(outcome({ status: "expired" }).kind, "expired")
  for (const status of ["open", "pending", "something_new"]) assert.equal(outcome({ status }).kind, "waiting")
})

// Extra fields stand in for a query that reads too much: none may reach the log.
const appointment = {
  id: "a1", orderNo: "refabc", hospitalId: 7, paymentRequest: { amount: "250.00", checkoutUrl: "https://x" },
  hospital: { name: "Test Hospital" }, patient: { phone: "251912345678", name: "Private Name" },
  symptoms: "private-symptoms", doctor: { name: "Private Doctor", specialty: "private-specialty" },
}
const secretKeys = (n) => ({ publishableKey: `yp_pk_test_log${n}`, secretKey: `yp_sk_test_0123456789abcdef${n}` })
const LOG_URL = "http://log.test:3001/api/ingest"

/** Routes central-log requests to `onLog` and everything else to the fake YagoutPay. */
function fakeLog(onLog, handler) {
  fakeApi(handler)
  const gateway = globalThis.fetch
  const logs = []
  globalThis.fetch = (url, init) => {
    if (url !== LOG_URL) return gateway(url, init)
    logs.push({ ...init, json: JSON.parse(init.body) })
    return onLog(init)
  }
  return logs
}

process.env.YAGOUT_LOG_BASE_URL = LOG_URL
process.env.YAGOUT_LOG_API_KEY = "log-key"
delete process.env.SYSTEM_NAME
const warn = console.warn
console.warn = () => {}

await test("central log: each step is sent under one reference, without secrets or medical details", async () => {
  const logs = fakeLog(async () => json(200, { success: true }), () => json(201, { success: true, data: session() }))
  const credentials = secretKeys("a")
  const observe = yagoutCallLogger(appointment, credentials)
  await createYagoutSession(credentials, { requestId: "refabc", amount: 250, ...urls }, observe)
  await getYagoutSession(credentials, "refabc", observe)
  logYagoutWebhook(appointment, credentials, { type: "payment.succeeded", data: { requestId: "refabc" } })
  assert.deepEqual(logs.map((l) => l.json.eventType), ["YAGOUT_AUTH", "YAGOUT_CHECKOUT", "YAGOUT_BY_REQUEST", "YAGOUT_WEBHOOK"])
  for (const log of logs) {
    assert.equal(log.headers["x-api-key"], "log-key")
    const { sourceSystem, sourceSystemRef, gateway, sourceContext } = log.json
    assert.deepEqual([sourceSystem, sourceSystemRef, gateway.orderNo, gateway.amount, gateway.merchantId],
      ["nib-appointment", "refabc", "refabc", "250.00", credentials.publishableKey])
    assert.deepEqual(sourceContext, { appointmentId: "a1", hospitalId: 7, hospitalName: "Test Hospital", customerPhone: "251912345678" })
    assert.doesNotMatch(log.body, /yp_sk_test_0123456789abcdef|"tok1"|Bearer tok|private/i)
  }
  assert.match(logs[0].json.gateway.rawRequest.client_secret, /^yp_sk_te\.\.\./)
  assert.deepEqual([logs[1].json.httpStatus, logs[1].json.gateway.status, logs[1].json.gateway.ref], [201, "open", "cs_1"])
})

await test("central log: failed calls are sent too", async () => {
  const logs = fakeLog(async () => json(200, {}), () => json(500, { error: "server_error", message: "boom" }))
  const credentials = secretKeys("b")
  await assert.rejects(getYagoutSession(credentials, "refabc", yagoutCallLogger(appointment, credentials)), { httpStatus: 500 })
  const { httpStatus, gateway } = logs.at(-1).json
  assert.deepEqual([httpStatus, gateway.status, gateway.resMessage], [500, undefined, "boom"])
})

await test("central log: hanging, offline, refusing or unconfigured never affects a payment", async () => {
  const credentials = secretKeys("c")
  const observe = yagoutCallLogger(appointment, credentials)
  const signals = []
  const hang = ({ signal }) => { signals.push(signal); return new Promise(() => {}) }
  for (const onLog of [hang, async () => { throw new Error("offline") }, () => { throw new Error("sync") }, async () => json(429, {})]) {
    fakeLog(onLog, () => json(200, { data: session() }))
    const started = Date.now()
    assert.equal((await getYagoutSession(credentials, "refabc", observe)).status, "open")
    assert.ok(Date.now() - started < 500, "the payment waited for the log")
  }
  await new Promise((resolve) => setTimeout(resolve, 2_700))
  assert.ok(signals.length > 0 && signals.every((signal) => signal.aborted), "a hanging entry was not given up")
  delete process.env.YAGOUT_LOG_API_KEY
  const logs = fakeLog(async () => json(200, {}), () => json(200, { data: session() }))
  await getYagoutSession(credentials, "refabc", observe)
  assert.equal(logs.length, 0)
})

await test("central log: masking reaches nested fields and free text", () => {
  assert.deepEqual(
    maskYagoutSecrets({ expires_in: 3600, token_type: "Bearer", a: [{ access_token: "ypat_sbx_0123456789" }], note: "key yp_sk_live_0123456789 bad", pin: 1234 }),
    { expires_in: 3600, token_type: "Bearer", a: [{ access_token: "ypat_sbx...6789" }], note: "key yp_sk_li...6789 bad", pin: "****" },
  )
})
console.warn = warn

globalThis.fetch = realFetch
if (process.argv.includes("--sandbox")) {
  const credentials = {
    publishableKey: process.env.YAGOUTPAY_PUBLISHABLE_KEY?.trim() ?? "",
    secretKey: process.env.YAGOUTPAY_SECRET_KEY?.trim() ?? "",
  }
  await test("sandbox: create a session, reuse it, read it back", async () => {
    assert.equal(yagoutModeOf(credentials), "sandbox", "set yp_pk_test_ and yp_sk_test_ keys")
    const requestId = `selftest${Date.now().toString(36)}`
    const input = {
      requestId, amount: 1, customerPhone: "0912345678",
      successUrl: "https://example.com/s", failUrl: "https://example.com/f", cancelUrl: "https://example.com/c",
    }
    const created = await createYagoutSession(credentials, input)
    assert.equal(isYagoutCheckoutUrl(created.checkoutUrl), true)
    assert.equal((await createYagoutSession(credentials, input)).sessionId, created.sessionId)
    const read = await getYagoutSession(credentials, requestId)
    assert.deepEqual([read.requestId, read.amount, read.currency, read.status], [requestId, 1, "ETB", "open"])
    assert.equal(await getYagoutSession(credentials, `${requestId}-none`), null)
  })
}

console.log(failures ? `\n${failures} failed` : "\nAll passed")
process.exit(failures ? 1 : 0)
