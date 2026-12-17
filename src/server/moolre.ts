import { createHmac, timingSafeEqual } from "node:crypto";

export type MoolrePaymentRequest = {
  amount: number;
  currency: string;
  reference: string;
  callbackUrl: string;
  payerEmail: string;
  payerName: string;
};

export type MoolrePaymentResponse = {
  reference?: string;
  transactionReference?: string;
  checkoutUrl?: string;
  authorizationUrl?: string;
  [key: string]: unknown;
};

export function verifyMoolreWebhook(rawPayload: string, signature: string | undefined): boolean {
  const secret = process.env.MOOLRE_WEBHOOK_SECRET;
  if (!secret || !signature) return false;
  const expected = createHmac("sha256", secret).update(rawPayload).digest("hex");
  const supplied = signature.replace(/^sha256=/i, "").trim();
  const expectedBytes = Buffer.from(expected);
  const suppliedBytes = Buffer.from(supplied);
  return expectedBytes.length === suppliedBytes.length && timingSafeEqual(expectedBytes, suppliedBytes);
}

export async function initiateMoolrePayment(request: MoolrePaymentRequest): Promise<MoolrePaymentResponse> {
  const url = process.env.MOOLRE_PAYMENT_URL;
  const apiKey = process.env.MOOLRE_API_KEY;
  const apiUser = process.env.MOOLRE_API_USER;
  if (!url || !apiKey || !apiUser) throw new Error("Moolre is not configured.");

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${apiKey}`,
      "X-API-KEY": apiKey,
      "X-API-USER": apiUser,
    },
    body: JSON.stringify({
      amount: request.amount,
      currency: request.currency,
      external_reference: request.reference,
      reference: request.reference,
      callback_url: request.callbackUrl,
      customer: {
        name: request.payerName,
        email: request.payerEmail,
      },
      metadata: { giving_reference: request.reference },
    }),
  });

  const body = await response.json().catch(() => ({})) as MoolrePaymentResponse;
  if (!response.ok) throw new Error(typeof body.message === "string" ? body.message : "Moolre payment initiation failed.");
  return body;
}
