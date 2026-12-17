import assert from "node:assert/strict";
import test from "node:test";
import { createPasswordHash, verifyPasswordHash } from "../src/server/password";

test("new password hashes verify and reject a different password", () => {
  const hash = createPasswordHash("correct horse battery staple");
  assert.match(hash, /^pbkdf2:sha256:1000000\$/);
  assert.equal(verifyPasswordHash("correct horse battery staple", hash), true);
  assert.equal(verifyPasswordHash("incorrect password", hash), false);
});


