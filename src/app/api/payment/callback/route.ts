import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// Step 5: Callback endpoint for successful payments.
// The guideline asks for 200 on success and 400 on failure. It does not say how
// the bank computes `Signature`; verify it here once that is documented.
export async function POST(request: NextRequest) {
  try {
    // ✅ Read Authorization header
    const authHeader = request.headers.get("Authorization");
    const maskHeader = (s: string) => (s.length <= 8 ? '****' : `${s.slice(0, 4)}...${s.slice(-4)}`);
    const safeHeaders = Object.fromEntries(
      Array.from(request.headers.entries()).map(([key, value]) => {
        const lower = key.toLowerCase();
        if (lower === 'authorization' || lower === 'cookie') {
          return [key, maskHeader(value)];
        }
        return [key, value];
      })
    );
    console.log('Payment callback - incoming headers:', safeHeaders);

    if (!authHeader) {
      console.error("❌ Missing Authorization header.");
      return NextResponse.json({ message: "Missing Authorization header" }, { status: 400 });
    }

    // Match: Bearer {token: <JWT>}
    const match = authHeader.match(/Bearer\s*\{\s*token\s*:\s*([A-Za-z0-9\-_\.]+)\s*\}/);
    const fixedAuthHeader = match ? match[1].trim() : null;

    if (!fixedAuthHeader) {
      console.error("❌ Could not extract token from Authorization header:", maskHeader(authHeader));
      return NextResponse.json({ message: "Invalid Authorization header format" }, { status: 400 });
    }

    const fixedAuthHeader1 = `Bearer ${fixedAuthHeader}`;
    // Continue with validation
    const VALIDATE_TOKEN_URL = process.env.VALIDATE_TOKEN_URL;

    if (!VALIDATE_TOKEN_URL) {
      console.error("❌ VALIDATE_TOKEN_URL environment variable not set");
      if (process.env.NODE_ENV === "production") {
        return NextResponse.json({ message: "Server configuration error" }, { status: 500 });
      }
      console.warn("⚠️ Skipping token validation in development mode");
    }

    if (VALIDATE_TOKEN_URL) {
      try {
        // Fix: Use the correct variable name (VALIDATE_TOKEN_URL)
        let externalResponse = await fetch(VALIDATE_TOKEN_URL, {
          method: "GET",
          headers: {
            Authorization: fixedAuthHeader1,
            Accept: "application/json",
          },
          cache: "no-store",
        });

        // Retry with POST if GET not allowed
        if (externalResponse.status === 405) {
          externalResponse = await fetch(VALIDATE_TOKEN_URL, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Accept: "application/json",
            },
            body: JSON.stringify({ token: fixedAuthHeader }),
            cache: "no-store",
          });
        }

        const text = await externalResponse.text();
        const validateData = text ? JSON.parse(text) : null;

        if (!externalResponse.ok) {
          console.error("❌ Token validation failed:", validateData || externalResponse.statusText);
          return NextResponse.json({ message: "Invalid token" }, { status: 400 });
        }

      } catch (error) {
        console.error("❌ Callback Error: Failed to call validation URL.", error);
        if (process.env.NODE_ENV === "production") {
          return NextResponse.json({ message: "Error validating token." }, { status: 500 });
        }
        console.warn("⚠️ Continuing after token validation error in development mode");
      }
    }

    // ✅ Parse the JSON body
    let requestBody;
    try {
      requestBody = await request.json();
    } catch (e) {
      console.error("❌ Callback Error: Invalid JSON in request body.", e);
      return NextResponse.json({ message: "Invalid JSON in request body" }, { status: 400 });
    }

    console.log('Payment callback - parsed body keys:', Object.keys(requestBody || {}));

    const {
      paidAmount,
      paidByNumber,
      txnRef,
      transactionId,
      transactionTime,
      accountNo,
      token,
      Signature: receivedSignature,
    } = requestBody;

    const mask = (s?: string) => (s ? (s.length <= 8 ? '****' : `${s.slice(0,4)}...${s.slice(-4)}`) : null);
    console.log('Payment callback - txnRef:', txnRef, 'paidByNumber(masked):', mask(paidByNumber), 'token(masked):', mask(token));


    // ✅ Check required fields
    const missingFields = [];
    if (!paidAmount) missingFields.push("paidAmount");
    if (!paidByNumber) missingFields.push("paidByNumber");
    if (!txnRef) missingFields.push("txnRef");
    // transactionId from gateway is not always present, txnRef is the important one.
    // if (!transactionId) missingFields.push("transactionId"); 
    if (!transactionTime) missingFields.push("transactionTime");
    if (!accountNo) missingFields.push("accountNo");
    if (!token) missingFields.push("token");

    if (missingFields.length > 0) {
      console.error("❌ Missing required fields in callback body:", missingFields);
      return NextResponse.json(
        { message: `Missing required fields: ${missingFields.join(", ")}` },
        { status: 400 }
      );
    }


    // ✅ Process appointment update
    const appointment = await prisma.appointment.findUnique({
      where: { transactionId: String(txnRef) },
      select: {
        id: true,
        status: true,
        doctor: { select: { consultationFee: true } },
        hospital: { select: { accountNumber: true } },
      },
    });

    if (!appointment) {
      console.error("❌ Appointment not found for transaction (txnRef):", txnRef);
      return NextResponse.json({ message: "Appointment not found" }, { status: 400 });
    }

    // The paid amount and receiving account must match what we requested.
    const expectedAmount = Number(appointment.doctor?.consultationFee);
    const paid = Number(paidAmount);
    if (!Number.isFinite(paid) || !Number.isFinite(expectedAmount) || paid + 0.005 < expectedAmount) {
      console.error("❌ Payment amount mismatch for appointment", appointment.id, { paid, expectedAmount });
      return NextResponse.json({ message: "Paid amount does not match" }, { status: 400 });
    }

    const expectedAccount = appointment.hospital?.accountNumber?.trim();
    if (!expectedAccount || String(accountNo).trim() !== expectedAccount) {
      console.error("❌ Payment account mismatch for appointment", appointment.id);
      return NextResponse.json({ message: "Receiving account does not match" }, { status: 400 });
    }

    // The bank may repeat a callback; the payment it reports was accepted.
    if (appointment.status === "confirmed") {
      return NextResponse.json({ message: "Payment already confirmed." }, { status: 200 });
    }

    // Only an appointment that is still awaiting payment can be confirmed. This
    // blocks replaying a callback to revive cancelled/completed appointments.
    if (appointment.status !== "pending-payment") {
      console.warn("⚠️ Payment callback for appointment not awaiting payment:", appointment.id, appointment.status);
      return NextResponse.json({ message: "Appointment is not awaiting payment" }, { status: 400 });
    }

    // Conditional update so two concurrent callbacks cannot both succeed.
    const updated = await prisma.appointment.updateMany({
      where: { id: appointment.id, status: "pending-payment" },
      data: {
        status: "confirmed",
        updatedAt: new Date(),
      },
    });
    if (updated.count === 0) {
      return NextResponse.json({ message: "Appointment is not awaiting payment" }, { status: 400 });
    }

    // ✅ Respond success
    return NextResponse.json({ message: "Payment confirmed and updated." }, { status: 200 });
  } catch (error) {
    console.error("❌ Callback server error:", error);
    return NextResponse.json({ message: "Server error during callback." }, { status: 500 });
  }
}
