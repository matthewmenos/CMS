import { pbkdf2Sync, randomBytes, timingSafeEqual } from "node:crypto";

export function createPasswordHash(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const iterations = 1_000_000;
  const hash = pbkdf2Sync(password, salt, iterations, 32, "sha256").toString("hex");
  return `pbkdf2:sha256:${iterations}$${salt}$${hash}`;
}

export function verifyPasswordHash(password: string, encoded: string): boolean {
  try {
    const [method, salt, expectedText] = encoded.split("$");
    if (!method || !salt || !expectedText) return false;
    let actual: Buffer;

    if (method.startsWith("pbkdf2:sha256:")) {
      const iterations = Number(method.slice("pbkdf2:sha256:".length));
      if (!Number.isSafeInteger(iterations) || iterations < 1 || iterations > 10_000_000) return false;
      actual = pbkdf2Sync(password, salt, iterations, expectedText.length / 2, "sha256");
    } else {
      return false;
    }

    const expected = Buffer.from(expectedText, "hex");
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}
