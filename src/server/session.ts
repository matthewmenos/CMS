import {
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import type { IncomingMessage } from "node:http";
import type { VercelResponse } from "./vercel.js";

const SESSION_COOKIE = "cms_session";
const CSRF_COOKIE = "cms_csrf";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 14;

type SessionPayload = {
  userId: number;
  expiresAt: number;
};

function secret(): string {
  const value = process.env.SESSION_SECRET;
  if (!value || value.length < 32 || value.startsWith("replace-") || value === "change-me") {
    throw new Error("SESSION_SECRET must contain at least 32 characters.");
  }
  return value;
}

function sign(value: string): string {
  return createHmac("sha256", secret()).update(value).digest("base64url");
}

function readCookies(request: IncomingMessage): Map<string, string> {
  const header = request.headers.cookie;
  const cookieHeader = Array.isArray(header) ? header.join(";") : header ?? "";
  const cookies = new Map<string, string>();
  for (const part of cookieHeader.split(";")) {
    const separator = part.indexOf("=");
    if (separator <= 0) continue;
    try {
      cookies.set(part.slice(0, separator).trim(), decodeURIComponent(part.slice(separator + 1).trim()));
    } catch {
      continue;
    }
  }
  return cookies;
}

function cookieOptions(httpOnly: boolean): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `Path=/; SameSite=Lax${secure}${httpOnly ? "; HttpOnly" : ""}`;
}

export function getSession(request: IncomingMessage): SessionPayload | null {
  const token = readCookies(request).get(SESSION_COOKIE);
  if (!token) return null;
  const separator = token.lastIndexOf(".");
  if (separator < 0) return null;
  const content = token.slice(0, separator);
  const signature = token.slice(separator + 1);
  const expected = sign(content);
  const receivedBytes = Buffer.from(signature);
  const expectedBytes = Buffer.from(expected);
  if (receivedBytes.length !== expectedBytes.length || !timingSafeEqual(receivedBytes, expectedBytes)) return null;

  try {
    const payload = JSON.parse(Buffer.from(content, "base64url").toString("utf8")) as SessionPayload;
    if (!Number.isSafeInteger(payload.userId) || payload.expiresAt <= Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

export function issueCsrfCookie(response: VercelResponse): string {
  const token = randomBytes(32).toString("base64url");
  const value = `${token}.${sign(token)}`;
  response.setHeader("Set-Cookie", `${CSRF_COOKIE}=${encodeURIComponent(value)}; ${cookieOptions(false)}`);
  return value;
}

export function verifyCsrf(request: IncomingMessage): boolean {
  const cookies = readCookies(request);
  const cookieValue = cookies.get(CSRF_COOKIE);
  const headerValue = request.headers["x-csrf-token"];
  const submitted = Array.isArray(headerValue) ? headerValue[0] : headerValue;
  if (!cookieValue || !submitted || cookieValue !== submitted) return false;

  const separator = cookieValue.lastIndexOf(".");
  if (separator <= 0) return false;
  const token = cookieValue.slice(0, separator);
  const signature = cookieValue.slice(separator + 1);
  const expected = sign(token);
  const receivedBytes = Buffer.from(signature);
  const expectedBytes = Buffer.from(expected);
  return receivedBytes.length === expectedBytes.length && timingSafeEqual(receivedBytes, expectedBytes);
}

export function setSessionCookie(response: VercelResponse, userId: number): void {
  const payload: SessionPayload = { userId, expiresAt: Date.now() + SESSION_TTL_SECONDS * 1000 };
  const content = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const value = `${content}.${sign(content)}`;
  const previous = response.getHeader("Set-Cookie");
  const cookies = Array.isArray(previous) ? previous.map(String) : previous ? [String(previous)] : [];
  cookies.push(`${SESSION_COOKIE}=${encodeURIComponent(value)}; Max-Age=${SESSION_TTL_SECONDS}; ${cookieOptions(true)}`);
  response.setHeader("Set-Cookie", cookies);
}

export function clearSessionCookie(response: VercelResponse): void {
  response.setHeader("Set-Cookie", [
    `${SESSION_COOKIE}=; Max-Age=0; ${cookieOptions(true)}`,
    `${CSRF_COOKIE}=; Max-Age=0; ${cookieOptions(false)}`,
  ]);
}
