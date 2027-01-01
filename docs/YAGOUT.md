# YagoutPay web payments

NibTena takes payments through two paths:

| Visitor | Identity | Pays with | Money goes to |
|---|---|---|---|
| Inside the NIB Super App (mini app) | `miniapp_session` cookie | Super App (`NIB_PAYMENT_URL`) | `hospital.accountNumber` |
| Public web | Phone OTP, `nib-tena-patient-session` cookie | YagoutPay hosted checkout | That hospital's own YagoutPay account |

The mini-app path is unchanged. This document covers the YagoutPay path.

## Multi-tenancy

Every hospital is its own YagoutPay merchant, with its own publishable key, secret key and webhook secret.
A payment for an appointment is always raised against the account of the hospital it is booked at.

There is **no platform-wide fallback account**. If a hospital has not configured YagoutPay, web patients see
"Online payment not yet available for this hospital" and cannot book there. Super App bookings at that hospital still work.

## API

NibTena uses YagoutPay's checkout API (<https://portal.yagoutpay.com/docs>). It replaced the encrypted form-post API,
whose hosts no longer resolve. The client is `src/lib/yagout-api.ts`, shared in design with payget.

- Live keys (`yp_pk_live_`, `yp_sk_live_`) use `https://portal.yagoutpay.com/api/v1`; test keys use
  `https://portal.yagoutpay.com/api/sandbox/v1`. The keys select the environment, so there is no URL to configure.
- The key pair is exchanged for an access token, which is cached until it nears expiry.

## Flow

1. The patient picks a doctor and slot on `/user/...` and fills in the booking form (`/user/book/[doctorId]`).
2. If they are not already verified for that phone, an OTP is sent (`startBookingProcess` → `requestOtp`) and they
   verify on `/user/verify/otp`. That sets `nib-tena-patient-session` (15 minutes).
3. **Proceed to Payment** calls `initiateYagoutBooking` (`src/app/user/book/[doctorId]/yagout-actions.ts`), which:
   - takes the patient only from the verified cookie and the fee only from `doctor.consultationFee`;
   - resolves the hospital's own YagoutPay keys (or refuses);
   - creates the appointment as `pending-payment`, `paymentMethod = "YAGOUT"`, a fresh `orderNo`, and
     `paymentExpiresAt = now + YAGOUT_PAYMENT_HOLD_MINUTES` (the slot hold);
   - opens a checkout session with `requestId = orderNo` and stores `{ sessionId, checkoutUrl, ... }` in
     `appointment.paymentRequest`.
4. The browser goes to `/user/pay/[appointmentId]`, which redirects to the session's `checkoutUrl`. A session can be
   paid for about 10 minutes.
5. `syncYagoutPayment` (`src/lib/yagout-settlement.ts`) asks YagoutPay's status API for the outcome. It is prompted by:
   - the patient's return to `/api/payments/yagout/return/{success|fail|cancel}/{orderNo}`;
   - the hospital's signed webhook at `/api/payments/yagout/webhook/{hospitalId}`;
   - the confirmation page, which polls for two minutes while a payment is pending;
   - the cron, for every unsettled payment of the last 12 hours.

   None of these is trusted for the outcome itself. Then:
   - `completed` with the right amount and currency: `pending-payment → confirmed`, with `paymentRef` (the YagoutPay
     session ID), `paidAmount` and `paidAt`;
   - `completed` after the hold lapsed, or after an earlier failure: confirmed if the slot is still free, otherwise
     `paid-slot-conflict`;
   - `failed` or `cancelled` → `payment-failed`; `expired` → `payment-expired`. Neither ever replaces a success.
6. The patient lands on `/user/confirmation/[appointmentId]`, which shows confirmed / pending / failed / expired /
   conflict, with **Try payment again** (a new appointment, new `orderNo`, new hold) for failed or expired payments.
   YagoutPay is asked about the old payment first, so a patient who has paid is not sent to pay again.

Refunds and disputes are not handled: their webhooks are logged and must be dealt with in the YagoutPay portal.

## Central log

Each YagoutPay call, and each webhook with a valid signature, is also copied to the bank's Yagout_log service
(`src/lib/yagout-log.ts`) so support, finance and auditors can trace a payment across systems.

- Set `SYSTEM_NAME` (default `nib-appointment`), `YAGOUT_LOG_BASE_URL` and `YAGOUT_LOG_API_KEY`, then restart. It is off
  while the URL or the key is empty. The app server must be able to reach the log server (port 3001).
- Steps sent: `YAGOUT_AUTH`, `YAGOUT_CHECKOUT`, `YAGOUT_BY_REQUEST` and `YAGOUT_WEBHOOK`, failures included, all under
  the appointment's `orderNo`. Auth appears only when a new token was requested, not when a cached one was reused.
- Nothing waits for it. An entry is given up after 2.5 seconds and never retried, so the log can have gaps and must not
  be used to decide whether a payment was made.
- Secret keys, tokens and webhook secrets are masked. Of the patient, only the phone number is sent: never the name,
  doctor, specialty or symptoms.
- Admins testing or approving keys is not logged: no payment is involved, so there is no reference to log it under.

## Appointment statuses added

| Status | Meaning | Slot |
|---|---|---|
| `pending-payment` with `paymentExpiresAt` in the future | Patient is paying | Held |
| `payment-expired` | Hold or checkout session lapsed without a payment | Free |
| `payment-failed` | Yagout reported failure | Free |
| `payment-failed` with `paidAmount` set | Yagout reported success for a different amount. **Needs action** | Free |
| `paid-slot-conflict` | Paid after the hold lapsed and someone else took the slot. **Refund or rebook** | Not held |

Hospital admin lists and reports show payment method, YagoutPay reference, paid amount and paid time, and highlight the
"needs action" rows.

## Server setup (once)

1. Apply the migrations `20261231000000_yagout_checkout_api` and `20261231010000_remove_payment_settings_permission`.
2. Set `NEXT_PUBLIC_BASE_URL` (must be **https**), `HOSPITAL_SECRET_KEY`, `YAGOUT_PAYMENT_HOLD_MINUTES`, `CRON_SECRET`
   and the SMS provider variables. No YagoutPay key goes in env.
   These are no longer read and can be removed: `YAGOUTPAY_AGGREGATOR_ID`, `YAGOUTPAY_POST_URL`,
   `YAGOUTPAY_ALLOWED_HOSTS`, `YAGOUT_FALLBACK_EMAIL`.
3. Schedule `POST /api/cron/expire-payment-holds` with header `x-cron-secret: $CRON_SECRET` (e.g. every 5 minutes).
   It catches payments whose return and webhook were both missed.

## Hospital onboarding

Hospitals set up for the old API must do this too: the old Merchant ID and Encryption Key do not work with the new API,
and web booking at a hospital is unavailable until its new keys are saved.

YagoutPay is set up in the admin portal, not by the hospital, and every change needs two people.

1. The hospital creates its API keys in the YagoutPay portal and gives them to the bank.
2. A **maker** opens **Hospitals → (hospital) → YagoutPay**, enters the publishable and secret keys and submits. Keys
   YagoutPay rejects cannot be submitted. Secrets are write-only; leave them blank on later changes to keep them.
3. Optional: under **Instant payment notifications**, the maker adds the webhook signing secret (`whsec_...`). The
   webhook URL to register in the YagoutPay portal (events `payment.*` and `checkout.*`) is shown there. Without it,
   payments are still confirmed by the patient's return, the confirmation page and the cron.
4. A different admin with the **checker** role approves the request under **Approvals**. The old keys stay in use until
   then. The checker sees the publishable key and which secrets change, never the secrets.
5. **Test current keys** checks the approved keys against YagoutPay without raising a payment.

Each publishable key can belong to only one hospital.

## Testing

`node scripts/yagout-selftest.mjs` checks the client, webhook signatures and outcome rules against a fake API. With
sandbox keys, `--sandbox` also opens and reads back a real sandbox session (see the top of the script).

## Security notes

- The secret key and webhook secret are AES-256-GCM encrypted at rest with `HOSPITAL_SECRET_KEY`
  (`src/lib/hospital-secret.ts`) and are omitted from every Prisma query by default (`src/lib/prisma.ts`). So are
  `paymentRequest` and `paymentRaw`.
- A proposed secret is encrypted in the pending `HospitalRequest` too, and is removed from it once reviewed.
- Outcomes come only from the status API, asked with the appointment's own hospital's keys.
- Webhooks must carry a valid signature under that hospital's secret, at most 5 minutes old, and may only name that
  hospital's appointments.
- Patients are only ever sent to an https page on `yagoutpay.com`.
- OTP sends are limited per phone (3 per 15 min) and per IP (10 per 15 min); verification per IP (30 per 15 min) on top
  of the existing per-phone lockout.
