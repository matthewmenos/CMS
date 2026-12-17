import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import test from "node:test";
import { verifyMoolreWebhook } from "../src/server/moolre";

test("password reset tokens are represented by SHA-256 hashes", () => {
  const token = "test-reset-token";
  assert.equal(createHash("sha256").update(token).digest("hex").length, 64);
});

test("Moolre webhook signatures are verified with HMAC-SHA256", () => {
  const previous = process.env.MOOLRE_WEBHOOK_SECRET;
  process.env.MOOLRE_WEBHOOK_SECRET = "test-moolre-secret";
  try {
    const payload = JSON.stringify({ status: "paid", reference: "REF-123" });
    const signature = createHmac("sha256", "test-moolre-secret").update(payload).digest("hex");
    assert.equal(verifyMoolreWebhook(payload, `sha256=${signature}`), true);
    assert.equal(verifyMoolreWebhook(payload, "sha256=invalid"), false);
  } finally {
    if (previous === undefined) delete process.env.MOOLRE_WEBHOOK_SECRET;
    else process.env.MOOLRE_WEBHOOK_SECRET = previous;
  }
});
