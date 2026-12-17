import {
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { sendPasswordResetEmail } from "../src/server/email.js";
import { initiateMoolrePayment, verifyMoolreWebhook } from "../src/server/moolre.js";
import { sendPushNotification } from "../src/server/push.js";
import { getCentralPool, getTenantContext, NotFoundError } from "../src/server/db.js";
import { createPasswordHash, verifyPasswordHash } from "../src/server/password.js";
import {
  clearSessionCookie,
  getSession,
  issueCsrfCookie,
  setSessionCookie,
  verifyCsrf,
} from "../src/server/session.js";
import type { Pool, PoolClient, QueryResultRow } from "pg";
import type { VercelRequest, VercelResponse } from "../src/server/vercel.js";

type UserRow = QueryResultRow & {
  id: string;
  church_id: string;
  username: string;
  email: string;
  role: string;
  is_active: boolean;
  password_hash: string;
  church_slug: string;
  church_name: string;
};

type AuthenticatedUser = Omit<UserRow, "password_hash">;
type JsonObject = Record<string, unknown>;

const usernamePattern = /^[a-zA-Z0-9._]{3,30}$/;
const emailPattern = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const allowedMediaTypes = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "video/mp4",
  "video/quicktime",
  "video/webm",
  "audio/mpeg",
  "audio/mp4",
]);
const dailyVerses = [
  { reference: "John 3:16", text: "For God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have everlasting life." },
  { reference: "Jeremiah 29:11", text: "For I know the thoughts that I think toward you, saith the LORD, thoughts of peace, and not of evil, to give you an expected end." },
  { reference: "Philippians 4:13", text: "I can do all things through Christ which strengtheneth me." },
  { reference: "Psalm 23:1", text: "The LORD is my shepherd; I shall not want." },
  { reference: "Romans 8:28", text: "And we know that all things work together for good to them that love God, to them who are the called according to his purpose." },
  { reference: "Proverbs 3:5-6", text: "Trust in the LORD with all thine heart; and lean not unto thine own understanding. In all thy ways acknowledge him, and he shall direct thy paths." },
  { reference: "Matthew 11:28", text: "Come unto me, all ye that labour and are heavy laden, and I will give you rest." },
  { reference: "Isaiah 40:31", text: "But they that wait upon the LORD shall renew their strength; they shall mount up with wings as eagles; they shall run, and not be weary; and they shall walk, and not faint." },
];
const pageSize = 12;
let r2: S3Client | undefined;

class HttpError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

function json(response: VercelResponse, status: number, body: JsonObject): void {
  response.status(status);
  response.setHeader("Cache-Control", "no-store");
  response.json(body);
}

function error(response: VercelResponse, message: string, status = 400): void {
  json(response, status, { ok: false, error: message });
}

function bodyOf(request: VercelRequest): JsonObject {
  if (!request.body || typeof request.body !== "object" || Array.isArray(request.body)) return {};
  return request.body as JsonObject;
}

function stringValue(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function mediaUrl(key: string | null | undefined): string {
  if (!key) return "";
  const base = process.env.R2_PUBLIC_URL?.replace(/\/+$/, "");
  return base ? `${base}/${key}` : "";
}

function s3Client(): S3Client {
  if (r2) return r2;
  const accountId = process.env.R2_ACCOUNT_ID;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  if (!accountId || !accessKeyId || !secretAccessKey) {
    throw new Error("Cloudflare R2 is not configured.");
  }
  r2 = new S3Client({
    region: "auto",
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId, secretAccessKey },
  });
  return r2;
}

async function consumeRateLimit(bucket: string, maximum: number, windowSeconds: number): Promise<void> {
  const central = getCentralPool();
  const result = await central.query<{ request_count: number }>(
    `INSERT INTO api_rate_limits (bucket_key, window_started_at, request_count)
     VALUES ($1, CURRENT_TIMESTAMP, 1)
     ON CONFLICT (bucket_key) DO UPDATE SET
       request_count = CASE
         WHEN api_rate_limits.window_started_at <= CURRENT_TIMESTAMP - ($2::double precision * INTERVAL '1 second') THEN 1
         ELSE api_rate_limits.request_count + 1
       END,
       window_started_at = CASE
         WHEN api_rate_limits.window_started_at <= CURRENT_TIMESTAMP - ($2::double precision * INTERVAL '1 second') THEN CURRENT_TIMESTAMP
         ELSE api_rate_limits.window_started_at
       END
     RETURNING request_count`,
    [bucket, windowSeconds],
  );
  if (result.rows[0].request_count > maximum) {
    throw new HttpError("Too many requests. Please try again later.", 429);
  }
  await central.query("DELETE FROM api_rate_limits WHERE window_started_at < CURRENT_TIMESTAMP - INTERVAL '1 day'");
}

function requestIp(request: VercelRequest): string {
  const forwarded = request.headers["x-forwarded-for"];
  const ip = Array.isArray(forwarded) ? forwarded[0] : forwarded?.split(",")[0]?.trim();
  return ip || request.socket.remoteAddress || "unknown";
}

function rateBucket(request: VercelRequest, purpose: string): string {
  return createHash("sha256").update(`${purpose}:${requestIp(request)}`).digest("hex");
}

async function currentUser(request: VercelRequest): Promise<AuthenticatedUser> {
  const session = getSession(request);
  if (!session) throw new HttpError("Authentication required.", 401);
  const result = await getCentralPool().query<UserRow>(
    `SELECT u.id, u.church_id, u.username, u.email, u.role, u.is_active,
            u.password_hash, c.slug AS church_slug, c.name AS church_name
       FROM global_users u
       JOIN churches c ON c.id = u.church_id
      WHERE u.id = $1 AND c.is_active = TRUE`,
    [session.userId],
  );
  const user = result.rows[0];
  if (!user || !user.is_active) throw new HttpError("Authentication required.", 401);
  const { password_hash: _passwordHash, ...safeUser } = user;
  return safeUser;
}

async function sendPushForMember(pool: Pool, memberId: string, title: string, body: string, data: Record<string, string>): Promise<void> {
  const tokens = await pool.query<{ fcm_token: string }>("SELECT fcm_token FROM device_tokens WHERE member_id = $1", [memberId]);
  if (!tokens.rows.length) return;
  try {
    const result = await sendPushNotification(tokens.rows.map((row) => row.fcm_token), title, body, data);
    if (result.failedTokens.length) {
      await pool.query("DELETE FROM device_tokens WHERE fcm_token = ANY($1::text[])", [result.failedTokens]);
    }
  } catch (error) {
    console.error("Push notification failed", error);
  }
}

async function memberFor(client: Pool | PoolClient, user: AuthenticatedUser): Promise<QueryResultRow> {
  const inserted = await client.query(
    `INSERT INTO members (global_user_id, display_name)
     VALUES ($1, $2)
     ON CONFLICT (global_user_id) DO NOTHING
     RETURNING *`,
    [user.id, user.username],
  );
  if (inserted.rows[0]) return inserted.rows[0];
  const existing = await client.query("SELECT * FROM members WHERE global_user_id = $1", [user.id]);
  if (!existing.rows[0]) throw new Error("Member profile could not be loaded.");
  return existing.rows[0];
}

function userPayload(user: AuthenticatedUser) {
  return {
    id: Number(user.id),
    username: user.username,
    email: user.email,
    role: user.role,
    display_name: user.username,
    avatar_url: "",
    church_slug: user.church_slug,
    church_name: user.church_name,
  };
}

async function auditAdminAction(pool: Pool, user: AuthenticatedUser, action: string, details: JsonObject): Promise<void> {
  const member = await memberFor(pool, user);
  await pool.query(
    "INSERT INTO admin_audit (user_id, action, details) VALUES ($1, $2, $3)",
    [member.id, action, JSON.stringify(details)],
  );
}

async function authRoutes(
  request: VercelRequest,
  response: VercelResponse,
  path: string,
): Promise<boolean> {
  if (path === "/api/auth/csrf" && request.method === "GET") {
    const token = issueCsrfCookie(response);
    json(response, 200, { ok: true, data: { csrf_token: token } });
    return true;
  }

  if (path === "/api/auth/me" && request.method === "GET") {
    const user = await currentUser(request);
    json(response, 200, { ok: true, data: { user: userPayload(user) } });
    return true;
  }

  if (path === "/api/auth/login" && request.method === "POST") {
    await consumeRateLimit(rateBucket(request, "login"), 10, 60);
    const identifier = stringValue(bodyOf(request).identifier).toLowerCase();
    const password = stringValue(bodyOf(request).password);
    const churchSlug = stringValue(bodyOf(request).church_slug);
    if (!identifier || !password || !churchSlug) throw new HttpError("Church, email/username, and password are required.", 400);
    const result = await getCentralPool().query<UserRow>(
      `SELECT u.id, u.church_id, u.username, u.email, u.role, u.is_active,
              u.password_hash, c.slug AS church_slug, c.name AS church_name
         FROM global_users u
         JOIN churches c ON c.id = u.church_id
        WHERE (LOWER(u.email) = $1 OR LOWER(u.username) = $1)
          AND c.slug = $2 AND c.is_active = TRUE
        LIMIT 1`,
      [identifier, churchSlug],
    );
    const user = result.rows[0];
    if (!user || !verifyPasswordHash(password, user.password_hash)) {
      throw new HttpError("Invalid credentials.", 401);
    }
    if (!user.is_active) throw new HttpError("Account suspended. Contact your church admin.", 403);
    await getCentralPool().query("UPDATE global_users SET last_login = CURRENT_TIMESTAMP WHERE id = $1", [user.id]);
    setSessionCookie(response, Number(user.id));
    const { password_hash: _passwordHash, ...safeUser } = user;
    json(response, 200, { ok: true, user: { id: Number(user.id), username: user.username, role: user.role, church_slug: user.church_slug }, data: { user: userPayload(safeUser) } });
    return true;
  }

  if (path === "/api/auth/signup" && request.method === "POST") {
    await consumeRateLimit(rateBucket(request, "signup"), 5, 60);
    const body = bodyOf(request);
    const username = stringValue(body.username);
    const email = stringValue(body.email).toLowerCase();
    const password = stringValue(body.password);
    const confirm = stringValue(body.confirm);
    const churchSlug = stringValue(body.church_slug);
    if (!username || !email || !password || !confirm || !churchSlug) throw new HttpError("All fields are required.", 400);
    if (!usernamePattern.test(username)) throw new HttpError("Username must be 3-30 characters (letters, numbers, . and _ only).", 400);
    if (!emailPattern.test(email)) throw new HttpError("Invalid email address.", 400);
    if (password.length < 8) throw new HttpError("Password must be at least 8 characters.", 400);
    if (password !== confirm) throw new HttpError("Passwords do not match.", 400);

    const central = getCentralPool();
    const churchResult = await central.query<{ id: string; slug: string }>(
      "SELECT id, slug FROM churches WHERE slug = $1 AND is_active = TRUE",
      [churchSlug],
    );
    const church = churchResult.rows[0];
    if (!church) throw new HttpError("Select an active church.", 400);

    const existing = await central.query<{ exists: boolean }>(
      `SELECT EXISTS(
         SELECT 1 FROM public.global_users
          WHERE church_id = $3 AND (LOWER(username) = LOWER($1) OR LOWER(email) = $2)
       ) AS exists`,
      [username, email, church.id],
    );
    if (existing.rows[0].exists) throw new HttpError("That username or email is already in use.", 409);

    const { pool } = await getTenantContext(church.slug);
    await pool.query("SELECT 1");
    const centralClient = await central.connect();
    let userId: number | undefined;
    try {
      await centralClient.query("BEGIN");
      const inserted = await centralClient.query<{ id: string }>(
        `INSERT INTO global_users (church_id, username, email, password_hash, role)
         VALUES ($1, $2, $3, $4, 'member') RETURNING id`,
        [church.id, username, email, createPasswordHash(password)],
      );
      userId = Number(inserted.rows[0].id);
      await pool.query(
        `INSERT INTO members (global_user_id, display_name)
         VALUES ($1, $2) ON CONFLICT (global_user_id) DO NOTHING`,
        [userId, username],
      );
      await centralClient.query("COMMIT");
    } catch (cause) {
      await centralClient.query("ROLLBACK");
      if (userId !== undefined) {
        await pool.query("DELETE FROM members WHERE global_user_id = $1", [userId]);
      }
      throw cause;
    } finally {
      centralClient.release();
    }
    setSessionCookie(response, userId);
    json(response, 201, { ok: true, data: { message: "Account created." } });
    return true;
  }

  if (path === "/api/auth/logout" && request.method === "POST") {
    clearSessionCookie(response);
    json(response, 200, { ok: true, data: { message: "Signed out." } });
    return true;
  }

  if (path === "/api/auth/password-reset/request" && request.method === "POST") {
    await consumeRateLimit(rateBucket(request, "password-reset"), 5, 600);
    const email = stringValue(bodyOf(request).email).toLowerCase();
    const churchSlug = stringValue(bodyOf(request).church_slug);
    if (email && emailPattern.test(email) && /^[a-z0-9-]{1,80}$/.test(churchSlug)) {
      const account = await getCentralPool().query<{ id: string; username: string }>(
        `SELECT u.id, u.username
           FROM public.global_users u
           JOIN public.churches c ON c.id = u.church_id
          WHERE LOWER(u.email) = $1 AND c.slug = $2
            AND c.is_active = TRUE AND u.is_active = TRUE`,
        [email, churchSlug],
      );
      if (account.rows[0]) {
        const token = randomBytes(32).toString("base64url");
        const tokenHash = createHash("sha256").update(token).digest("hex");
        await getCentralPool().query(
          "INSERT INTO password_reset_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, CURRENT_TIMESTAMP + INTERVAL '30 minutes')",
          [account.rows[0].id, tokenHash],
        );
        const baseUrl = process.env.APP_URL ?? `${request.headers["x-forwarded-proto"] === "https" ? "https" : "http"}://${request.headers.host ?? "localhost:5174"}`;
        try {
          await sendPasswordResetEmail(email, `${baseUrl.replace(/\/+$/, "")}/auth/reset-password/${encodeURIComponent(token)}`);
        } catch (error) {
          console.error("Password reset email failed", error);
        }
      }
    }
    json(response, 200, { ok: true, data: { message: "If the email exists, a reset link will be sent." } });
    return true;
  }

  if (path === "/api/auth/password-reset/confirm" && request.method === "POST") {
    const token = stringValue(bodyOf(request).token);
    const password = stringValue(bodyOf(request).password);
    const confirm = stringValue(bodyOf(request).confirm);
    if (!token || !password || password !== confirm) throw new HttpError("A valid token and matching passwords are required.", 400);
    if (password.length < 8) throw new HttpError("Password must be at least 8 characters.", 400);
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const central = getCentralPool();
    const client = await central.connect();
    try {
      await client.query("BEGIN");
      const reset = await client.query<{ user_id: string }>(
        `SELECT user_id FROM password_reset_tokens
          WHERE token_hash = $1 AND used_at IS NULL AND expires_at > CURRENT_TIMESTAMP
          FOR UPDATE`,
        [tokenHash],
      );
      if (!reset.rows[0]) throw new HttpError("Reset link is invalid or expired.", 400);
      await client.query("UPDATE global_users SET password_hash = $1 WHERE id = $2", [createPasswordHash(password), reset.rows[0].user_id]);
      await client.query("UPDATE password_reset_tokens SET used_at = CURRENT_TIMESTAMP WHERE token_hash = $1", [tokenHash]);
      await client.query("DELETE FROM password_reset_tokens WHERE user_id = $1 AND used_at IS NULL", [reset.rows[0].user_id]);
      await client.query("COMMIT");
    } catch (cause) {
      await client.query("ROLLBACK");
      throw cause;
    } finally {
      client.release();
    }
    json(response, 200, { ok: true, data: { message: "Password updated." } });
    return true;
  }

  return false;
}

async function handleApi(
  request: VercelRequest,
  response: VercelResponse,
  path: string,
): Promise<void> {
  if (request.method === "OPTIONS") {
    response.status(204).end();
    return;
  }

  if (path === "/api/health" && request.method === "GET") {
    await getCentralPool().query("SELECT 1");
    json(response, 200, { ok: true, data: { status: "ok" } });
    return;
  }

  if (path === "/api/churches" && request.method === "GET") {
    const churches = await getCentralPool().query<{ name: string; slug: string; logo_url: string }>(
      "SELECT name, slug, logo_url FROM public.churches WHERE is_active = TRUE ORDER BY name, id",
    );
    json(response, 200, { ok: true, data: { churches: churches.rows } });
    return;
  }

  if (path === "/api/payments/moolre/webhook" && request.method === "POST") {
    const signature = stringValue(request.headers["x-moolre-signature"] ?? request.headers["moolre-signature"]);
    if (!verifyMoolreWebhook(JSON.stringify(bodyOf(request)), signature)) {
      throw new HttpError("Invalid Moolre webhook signature.", 401);
    }
    const body = bodyOf(request);
    const reference = stringValue(body.external_reference) || stringValue(body.reference) || stringValue(body.order_id);
    const statusText = stringValue(body.status).toLowerCase();
    if (!reference) throw new HttpError("Payment reference is missing.", 400);
    const tenantSlug = new URL(request.url ?? "/", "http://localhost").searchParams.get("church") ?? "";
    if (!/^[a-z0-9-]{1,80}$/.test(tenantSlug)) throw new HttpError("Church is missing from payment callback.", 400);
    const { pool } = await getTenantContext(tenantSlug);
    const confirmed = ["paid", "success", "successful", "completed", "complete"].includes(statusText);
    const result = await pool.query(
      `UPDATE giving SET status = $1, provider = 'moolre', provider_reference = $2,
                        paid_at = CASE WHEN $1 = 'confirmed' THEN to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') ELSE paid_at END
        WHERE reference = $2 OR provider_reference = $2
        RETURNING id, reference`,
      [confirmed ? "confirmed" : "failed", reference],
    );
    json(response, 200, { ok: true, data: { processed: (result.rowCount ?? 0) > 0 } });
    return;
  }

  if (path === "/api/bible/verse" && request.method === "GET") {
    const now = new Date();
    const startOfYear = Date.UTC(now.getUTCFullYear(), 0, 0);
    const dayOfYear = Math.floor((Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - startOfYear) / 86_400_000);
    json(response, 200, { ok: true, data: dailyVerses[dayOfYear % dailyVerses.length] });
    return;
  }

  if (!["GET", "HEAD", "OPTIONS"].includes(request.method ?? "GET") && !verifyCsrf(request)) {
    throw new HttpError("Invalid or missing CSRF token.", 403);
  }

  if (await authRoutes(request, response, path)) return;

  const user = await currentUser(request);
  const url = new URL(request.url ?? "/", "http://localhost");
  if (path === "/api/bible/passage" && request.method === "GET") {
    const reference = stringValue(url.searchParams.get("reference"));
    const translation = stringValue(url.searchParams.get("translation")) || "kjv";
    const translations = new Set(["kjv", "web", "asv", "bbe", "ylt", "darby", "oeb-us"]);
    if (!reference || reference.length > 120) throw new HttpError("Enter a Bible passage to read.", 400);
    if (!translations.has(translation)) throw new HttpError("Choose a supported translation.", 400);

    let passageResponse: Response;
    try {
      passageResponse = await fetch(
        `https://bible-api.com/${encodeURIComponent(reference)}?translation=${encodeURIComponent(translation)}`,
        { signal: AbortSignal.timeout(10_000) },
      );
    } catch (cause) {
      console.error("Bible passage provider request failed", cause);
      throw new HttpError("The Bible service is temporarily unavailable. Please try again.", 502);
    }
    if (passageResponse.status === 404 || passageResponse.status === 400) {
      throw new HttpError("That passage could not be found.", 404);
    }
    if (!passageResponse.ok) throw new HttpError("The Bible service is temporarily unavailable. Please try again.", 502);
    let passage: unknown;
    try {
      passage = await passageResponse.json();
    } catch (cause) {
      console.error("Bible passage provider returned invalid JSON", cause);
      throw new HttpError("The Bible service returned an invalid response.", 502);
    }
    if (!passage || typeof passage !== "object" || Array.isArray(passage)) {
      throw new HttpError("The Bible service returned an invalid response.", 502);
    }
    json(response, 200, { ok: true, data: passage as JsonObject });
    return;
  }

  const { pool } = await getTenantContext(user.church_slug);
  const member = await memberFor(pool, user);

  if (path === "/api/upload/presign" && request.method === "POST") {
    await consumeRateLimit(rateBucket(request, "upload"), 20, 60);
    const body = bodyOf(request);
    const contentType = stringValue(body.content_type);
    if (!allowedMediaTypes.has(contentType)) throw new HttpError(`Unsupported content type: ${contentType}`, 400);
    const fileSize = Number(body.file_size);
    const maxBytes = contentType.startsWith("image/") ? 10 * 1024 * 1024
      : contentType.startsWith("video/") ? 500 * 1024 * 1024
        : 100 * 1024 * 1024;
    if (!Number.isSafeInteger(fileSize) || fileSize <= 0 || fileSize > maxBytes) {
      throw new HttpError(`File size must be between 1 byte and ${maxBytes} bytes.`, 400);
    }
    const bucket = process.env.R2_BUCKET_MEDIA;
    if (!bucket) throw new Error("R2_BUCKET_MEDIA is not configured.");
    const extension = contentType.split("/")[1].replace("quicktime", "mov");
    const objectKey = `media/${user.church_slug}/${randomUUID()}.${extension}`;
    const command = new PutObjectCommand({ Bucket: bucket, Key: objectKey, ContentType: contentType, ContentLength: fileSize });
    const uploadUrl = await getSignedUrl(s3Client(), command, { expiresIn: 600 });
    json(response, 200, { ok: true, data: { upload_url: uploadUrl, object_key: objectKey, public_url: mediaUrl(objectKey) } });
    return;
  }

  if (path === "/api/feed" && request.method === "GET") {
    const cursor = Math.max(0, Number.parseInt(url.searchParams.get("cursor") ?? "0", 10) || 0);
    const mediaType = url.searchParams.get("type");
    if (mediaType && !["image", "video", "reel"].includes(mediaType)) throw new HttpError("Invalid media type.", 400);
    const result = await pool.query(
      `SELECT p.*, m.display_name, m.avatar_key, m.global_user_id,
              EXISTS(SELECT 1 FROM likes l WHERE l.post_id = p.id AND l.member_id = $1) AS liked
         FROM posts p JOIN members m ON m.id = p.member_id
        WHERE p.is_deleted = 0 AND ($4::text IS NULL OR p.media_type = $4)
        ORDER BY p.id DESC LIMIT $2 OFFSET $3`,
      [member.id, pageSize, cursor, mediaType],
    );
    const posts = result.rows.map((post) => ({
      ...post,
      id: Number(post.id),
      member_id: Number(post.member_id),
      media_url: mediaUrl(post.media_key),
      avatar_url: mediaUrl(post.avatar_key),
      avatar_key: undefined,
    }));
    json(response, 200, { ok: true, data: posts, next_cursor: posts.length === pageSize ? cursor + pageSize : null });
    return;
  }

  if (path === "/api/posts" && request.method === "POST") {
    const body = bodyOf(request);
    const mediaKey = stringValue(body.media_key);
    const mediaType = stringValue(body.media_type) || "image";
    if (!mediaKey || !mediaKey.startsWith(`media/${user.church_slug}/`)) throw new HttpError("A valid media_key is required.", 400);
    if (!["image", "video", "reel"].includes(mediaType)) throw new HttpError("media_type must be image, video, or reel.", 400);
    const caption = stringValue(body.caption).slice(0, 2200);
    const location = stringValue(body.location).slice(0, 100);
    const result = await pool.query(
      `INSERT INTO posts (member_id, media_key, media_type, caption, location)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [member.id, mediaKey, mediaType, caption, location],
    );
    await pool.query("UPDATE members SET post_count = post_count + 1 WHERE id = $1", [member.id]);
    json(response, 201, { ok: true, data: { ...result.rows[0], id: Number(result.rows[0].id), liked: false, media_url: mediaUrl(mediaKey), display_name: member.display_name, avatar_url: mediaUrl(member.avatar_key) } });
    return;
  }

  if (path === "/api/stories" && request.method === "GET") {
    const result = await pool.query(
      `SELECT s.*, m.display_name, m.avatar_key, m.global_user_id
         FROM stories s JOIN members m ON m.id = s.member_id
        WHERE s.is_deleted = 0 AND s.expires_at > $1
        ORDER BY s.created_at DESC`,
      [new Date().toISOString()],
    );
    json(response, 200, { ok: true, data: result.rows.map((story) => ({
      ...story,
      id: Number(story.id),
      member_id: Number(story.member_id),
      media_url: mediaUrl(story.media_key),
      avatar_url: mediaUrl(story.avatar_key),
    })) });
    return;
  }

  if (path === "/api/stories" && request.method === "POST") {
    const body = bodyOf(request);
    const mediaKey = stringValue(body.media_key);
    const mediaType = stringValue(body.media_type) || "image";
    if (!mediaKey || !mediaKey.startsWith(`media/${user.church_slug}/`)) throw new HttpError("A valid media_key is required.", 400);
    if (!["image", "video"].includes(mediaType)) throw new HttpError("media_type must be image or video.", 400);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const result = await pool.query(
      `INSERT INTO stories (member_id, media_key, media_type, caption, expires_at)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [member.id, mediaKey, mediaType, stringValue(body.caption).slice(0, 300), expiresAt],
    );
    json(response, 201, { ok: true, data: { ...result.rows[0], id: Number(result.rows[0].id), display_name: member.display_name, media_url: mediaUrl(mediaKey) } });
    return;
  }

  if (path === "/api/events" && request.method === "GET") {
    const result = await pool.query(
      "SELECT * FROM events WHERE starts_at >= $1 ORDER BY starts_at LIMIT 20",
      [new Date().toISOString()],
    );
    json(response, 200, { ok: true, data: result.rows.map((event) => ({ ...event, id: Number(event.id), banner_url: mediaUrl(event.banner_key) })) });
    return;
  }

  const likeMatch = path.match(/^\/api\/posts\/(\d+)\/like$/);
  if (likeMatch && request.method === "POST") {
    const postId = Number(likeMatch[1]);
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const post = await client.query(
        "SELECT id, member_id FROM posts WHERE id = $1 AND is_deleted = 0 FOR UPDATE",
        [postId],
      );
      if (!post.rowCount) throw new HttpError("Post not found.", 404);
      const existing = await client.query("SELECT 1 FROM likes WHERE post_id = $1 AND member_id = $2", [postId, member.id]);
      let liked: boolean;
      if (existing.rowCount) {
        await client.query("DELETE FROM likes WHERE post_id = $1 AND member_id = $2", [postId, member.id]);
        await client.query("UPDATE posts SET like_count = GREATEST(like_count - 1, 0) WHERE id = $1", [postId]);
        liked = false;
      } else {
        await client.query("INSERT INTO likes (post_id, member_id) VALUES ($1, $2)", [postId, member.id]);
        await client.query("UPDATE posts SET like_count = like_count + 1 WHERE id = $1", [postId]);
        if (String(post.rows[0].member_id) !== String(member.id)) {
          await client.query(
            "INSERT INTO notifications (recipient_id, actor_id, type, post_id) VALUES ($1, $2, 'like', $3)",
            [post.rows[0].member_id, member.id, postId],
          );
        }
        liked = true;
      }
      await client.query("COMMIT");
      if (liked) await sendPushForMember(pool, String(post.rows[0].member_id), "New like", `${member.display_name} liked your post`, { type: "like", post_id: String(postId) });
      const updatedPost = await client.query("SELECT like_count FROM posts WHERE id = $1", [postId]);
      json(response, 200, { ok: true, data: { liked, like_count: updatedPost.rows[0]?.like_count ?? 0 } });
    } catch (cause) {
      await client.query("ROLLBACK");
      throw cause;
    } finally {
      client.release();
    }
    return;
  }

  const postMatch = path.match(/^\/api\/posts\/(\d+)$/);
  if (postMatch && request.method === "GET") {
    const result = await pool.query(
      `SELECT p.*, m.display_name, m.avatar_key,
              EXISTS(SELECT 1 FROM likes l WHERE l.post_id = p.id AND l.member_id = $1) AS liked
         FROM posts p JOIN members m ON m.id = p.member_id
        WHERE p.id = $2 AND p.is_deleted = 0`,
      [member.id, Number(postMatch[1])],
    );
    if (!result.rows[0]) throw new HttpError("Post not found.", 404);
    const post = result.rows[0];
    json(response, 200, { ok: true, data: { ...post, id: Number(post.id), media_url: mediaUrl(post.media_key), avatar_url: mediaUrl(post.avatar_key) } });
    return;
  }

  if (postMatch && request.method === "DELETE") {
    const result = await pool.query(
      `UPDATE posts SET is_deleted = 1
        WHERE id = $1 AND (member_id = $2 OR $3 IN ('admin', 'moderator'))
        RETURNING id, member_id`,
      [Number(postMatch[1]), member.id, user.role],
    );
    if (!result.rowCount) throw new HttpError("Post not found or not permitted.", 404);
    await pool.query("UPDATE members SET post_count = GREATEST(post_count - 1, 0) WHERE id = $1", [result.rows[0].member_id]);
    json(response, 200, { ok: true, data: { message: "Post deleted." } });
    return;
  }

  const commentsMatch = path.match(/^\/api\/posts\/(\d+)\/comments$/);
  if (commentsMatch && request.method === "GET") {
    const cursor = Math.max(0, Number.parseInt(url.searchParams.get("cursor") ?? "0", 10) || 0);
    const result = await pool.query(
      `SELECT c.*, m.display_name, m.avatar_key
         FROM comments c JOIN members m ON m.id = c.member_id
        WHERE c.post_id = $1 AND c.is_deleted = 0 AND c.parent_id IS NULL
        ORDER BY c.id ASC LIMIT $2 OFFSET $3`,
      [Number(commentsMatch[1]), pageSize, cursor],
    );
    const comments = result.rows.map((comment) => ({ ...comment, id: Number(comment.id), avatar_url: mediaUrl(comment.avatar_key) }));
    json(response, 200, { ok: true, data: comments, next_cursor: comments.length === pageSize ? cursor + pageSize : null });
    return;
  }

  if (commentsMatch && request.method === "POST") {
    const text = stringValue(bodyOf(request).body);
    if (!text || text.length > 1000) throw new HttpError("Comment must be between 1 and 1000 characters.", 400);
    const parentId = Number(bodyOf(request).parent_id) || null;
    const result = await pool.query(
      `INSERT INTO comments (post_id, member_id, body)
       SELECT p.id, $2, $3 FROM posts p
        WHERE p.id = $1 AND p.is_deleted = 0
          AND ($4::bigint IS NULL OR EXISTS(
            SELECT 1 FROM comments parent WHERE parent.id = $4 AND parent.post_id = p.id AND parent.is_deleted = 0
          ))
       RETURNING *`,
      [Number(commentsMatch[1]), member.id, text, parentId],
    );
    if (!result.rowCount) throw new HttpError("Post not found.", 404);
    await pool.query("UPDATE posts SET comment_count = comment_count + 1 WHERE id = $1", [Number(commentsMatch[1])]);
    const owner = await pool.query("SELECT member_id FROM posts WHERE id = $1", [Number(commentsMatch[1])]);
    if (owner.rows[0] && String(owner.rows[0].member_id) !== String(member.id)) {
      await pool.query(
        "INSERT INTO notifications (recipient_id, actor_id, type, post_id, comment_id) VALUES ($1, $2, 'comment', $3, $4)",
        [owner.rows[0].member_id, member.id, Number(commentsMatch[1]), result.rows[0].id],
      );
      await sendPushForMember(pool, String(owner.rows[0].member_id), "New comment", `${member.display_name} commented on your post`, { type: "comment", post_id: String(commentsMatch[1]) });
    }
    json(response, 201, { ok: true, data: { ...result.rows[0], id: Number(result.rows[0].id), display_name: member.display_name, avatar_url: mediaUrl(member.avatar_key) } });
    return;
  }

  if (path === "/api/announcements" && request.method === "GET") {
    const result = await pool.query("SELECT * FROM announcements WHERE (starts_at IS NULL OR starts_at <= $1) AND (ends_at IS NULL OR ends_at >= $1) ORDER BY pinned DESC, created_at DESC LIMIT 100", [new Date().toISOString()]);
    json(response, 200, { ok: true, data: result.rows.map((item) => ({ ...item, id: Number(item.id), author_id: item.author_id ? Number(item.author_id) : null })) });
    return;
  }

  if (path === "/api/announcements" && request.method === "POST") {
    if (!["admin", "moderator"].includes(user.role)) throw new HttpError("Only administrators can publish announcements.", 403);
    const body = bodyOf(request);
    const title = stringValue(body.title).slice(0, 160);
    const text = stringValue(body.body).slice(0, 5000);
    if (!title || !text) throw new HttpError("Announcement title and body are required.", 400);
    const result = await pool.query("INSERT INTO announcements (author_id, title, body, audience, pinned) VALUES ($1,$2,$3,$4,$5) RETURNING *", [member.id, title, text, stringValue(body.audience) || "all", body.pinned ? 1 : 0]);
    json(response, 201, { ok: true, data: { ...result.rows[0], id: Number(result.rows[0].id) } });
    return;
  }

  if (path === "/api/sermons" && request.method === "GET") {
    const result = await pool.query("SELECT * FROM sermons ORDER BY preached_at DESC NULLS LAST, created_at DESC LIMIT 100");
    json(response, 200, { ok: true, data: result.rows.map((item) => ({ ...item, id: Number(item.id), media_url: mediaUrl(item.media_key), audio_url: mediaUrl(item.audio_key), thumbnail_url: mediaUrl(item.thumbnail_key) })) });
    return;
  }

  if (path === "/api/sermons" && request.method === "POST") {
    if (!["admin", "moderator"].includes(user.role)) throw new HttpError("Only administrators can publish sermons.", 403);
    const body = bodyOf(request);
    const title = stringValue(body.title).slice(0, 160);
    const audioKey = stringValue(body.audio_key);
    if (audioKey && !audioKey.startsWith(`media/${user.church_slug}/`)) throw new HttpError("Audio must belong to this church.", 400);
    if (!title) throw new HttpError("Sermon title is required.", 400);
    const result = await pool.query("INSERT INTO sermons (title,speaker,series,scripture,description,media_key,audio_key,thumbnail_key,preached_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *", [title, stringValue(body.speaker).slice(0, 160), stringValue(body.series).slice(0, 160), stringValue(body.scripture).slice(0, 160), stringValue(body.description).slice(0, 5000), stringValue(body.media_key), audioKey, stringValue(body.thumbnail_key), stringValue(body.preached_at) || null]);
    const sermon = result.rows[0];
    json(response, 201, { ok: true, data: { ...sermon, id: Number(sermon.id), media_url: mediaUrl(sermon.media_key), audio_url: mediaUrl(sermon.audio_key), thumbnail_url: mediaUrl(sermon.thumbnail_key) } });
    return;
  }

  if (path === "/api/bible/bookmarks" && request.method === "GET") {
    const result = await pool.query("SELECT * FROM bible_bookmarks WHERE member_id=$1 ORDER BY created_at DESC", [member.id]);
    json(response, 200, { ok: true, data: result.rows.map((item) => ({ ...item, id: Number(item.id) })) });
    return;
  }

  if (path === "/api/bible/bookmarks" && request.method === "POST") {
    const body = bodyOf(request);
    const reference = stringValue(body.reference).slice(0, 160);
    if (!reference) throw new HttpError("A Bible reference is required.", 400);
    const result = await pool.query("INSERT INTO bible_bookmarks (member_id,reference,translation,verse_text,note) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (member_id,reference,translation) DO UPDATE SET verse_text=EXCLUDED.verse_text,note=EXCLUDED.note RETURNING *", [member.id, reference, stringValue(body.translation).slice(0, 20) || "kjv", stringValue(body.verse_text).slice(0, 10000), stringValue(body.note).slice(0, 5000)]);
    json(response, 200, { ok: true, data: { ...result.rows[0], id: Number(result.rows[0].id) } });
    return;
  }

  if (path === "/api/bible/notes" && request.method === "GET") {
    const result = await pool.query("SELECT * FROM bible_notes WHERE member_id=$1 ORDER BY updated_at DESC", [member.id]);
    json(response, 200, { ok: true, data: result.rows.map((item) => ({ ...item, id: Number(item.id) })) });
    return;
  }

  if (path === "/api/bible/notes" && request.method === "POST") {
    const body = bodyOf(request);
    const reference = stringValue(body.reference).slice(0, 160);
    const note = stringValue(body.body).slice(0, 10000);
    if (!reference || !note) throw new HttpError("Reference and note text are required.", 400);
    const result = await pool.query("INSERT INTO bible_notes (member_id,reference,translation,body) VALUES ($1,$2,$3,$4) RETURNING *", [member.id, reference, stringValue(body.translation).slice(0, 20) || "kjv", note]);
    json(response, 201, { ok: true, data: { ...result.rows[0], id: Number(result.rows[0].id) } });
    return;
  }

  if (path === "/api/bible/plans" && request.method === "GET") {
    const result = await pool.query("SELECT * FROM bible_reading_plans WHERE member_id=$1 ORDER BY created_at DESC", [member.id]);
    json(response, 200, { ok: true, data: result.rows.map((item) => ({ ...item, id: Number(item.id) })) });
    return;
  }

  if (path === "/api/bible/plans" && request.method === "POST") {
    const body = bodyOf(request);
    const title = stringValue(body.title).slice(0, 160);
    const passages = Array.isArray(body.passages) ? body.passages.slice(0, 365).map((item: unknown) => stringValue(item)).filter(Boolean) : [];
    if (!title || !passages.length) throw new HttpError("Plan title and passages are required.", 400);
    const result = await pool.query("INSERT INTO bible_reading_plans (member_id,title,passages) VALUES ($1,$2,$3::jsonb) RETURNING *", [member.id, title, JSON.stringify(passages)]);
    json(response, 201, { ok: true, data: { ...result.rows[0], id: Number(result.rows[0].id) } });
    return;
  }

  if (path === "/api/reminders/preferences" && request.method === "GET") {
    const result = await pool.query("SELECT * FROM reminder_preferences WHERE member_id=$1", [member.id]);
    json(response, 200, { ok: true, data: result.rows[0] ? { enabled: Number(result.rows[0].enabled) === 1, reminder_time: result.rows[0].reminder_time, timezone: result.rows[0].timezone } : { enabled: false, reminder_time: "07:00", timezone: "UTC" } });
    return;
  }

  if (path === "/api/reminders/preferences" && request.method === "POST") {
    const body = bodyOf(request);
    const reminderTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(stringValue(body.reminder_time)) ? stringValue(body.reminder_time) : "07:00";
    const result = await pool.query("INSERT INTO reminder_preferences (member_id,enabled,reminder_time,timezone) VALUES ($1,$2,$3,$4) ON CONFLICT (member_id) DO UPDATE SET enabled=EXCLUDED.enabled,reminder_time=EXCLUDED.reminder_time,timezone=EXCLUDED.timezone,updated_at=(to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"')) RETURNING *", [member.id, body.enabled ? 1 : 0, reminderTime, stringValue(body.timezone).slice(0, 80) || "UTC"]);
    json(response, 200, { ok: true, data: { enabled: Number(result.rows[0].enabled) === 1, reminder_time: result.rows[0].reminder_time, timezone: result.rows[0].timezone } });
    return;
  }

  if (path === "/api/notifications" && request.method === "GET") {
    const result = await pool.query(
      `SELECT n.*, m.display_name AS actor_name, m.avatar_key AS actor_avatar
         FROM notifications n LEFT JOIN members m ON m.id = n.actor_id
        WHERE n.recipient_id = $1 ORDER BY n.id DESC LIMIT 30`,
      [member.id],
    );
    const notifications = result.rows.map((notification) => ({
      ...notification,
      actor_avatar_url: mediaUrl(notification.actor_avatar),
    }));
    json(response, 200, {
      ok: true,
      data: notifications,
      unread_count: notifications.filter((notification) => Number(notification.is_read) === 0).length,
    });
    return;
  }

  if (path === "/api/notifications/read" && request.method === "POST") {
    await pool.query("UPDATE notifications SET is_read = 1 WHERE recipient_id = $1", [member.id]);
    json(response, 200, { ok: true, data: { message: "Notifications marked as read." } });
    return;
  }

  if (path === "/api/give/payment" && request.method === "POST") {
    await consumeRateLimit(rateBucket(request, "giving"), 10, 60);
    const body = bodyOf(request);
    const amount = Number(body.amount);
    const category = stringValue(body.category) || "tithe";
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000) throw new HttpError("Enter a valid giving amount.", 400);
    if (!["tithe", "offering", "pledge", "special"].includes(category)) throw new HttpError("Invalid giving category.", 400);

    const reference = `REF-${randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase()}`;
    const appUrl = process.env.APP_URL;
    if (!appUrl && !process.env.MOOLRE_CALLBACK_URL) throw new HttpError("APP_URL or MOOLRE_CALLBACK_URL must be configured.", 500);
    const callback = new URL(process.env.MOOLRE_CALLBACK_URL ?? `${appUrl!.replace(/\/+$/, "")}/api/payments/moolre/webhook`);
    callback.searchParams.set("church", user.church_slug);
    const payment = await initiateMoolrePayment({
      amount,
      currency: "GHS",
      reference,
      callbackUrl: callback.toString(),
      payerEmail: user.email,
      payerName: user.username,
    });
    const checkoutUrl = typeof payment.checkoutUrl === "string" ? payment.checkoutUrl
      : typeof payment.authorizationUrl === "string" ? payment.authorizationUrl : "";
    const providerReference = typeof payment.reference === "string" ? payment.reference
      : typeof payment.transactionReference === "string" ? payment.transactionReference : reference;
    await pool.query(
      `INSERT INTO giving (member_id, amount, currency, category, reference, status, provider, provider_reference, checkout_url)
       VALUES ($1, $2, 'GHS', $3, $4, 'pending', 'moolre', $5, $6)`,
      [member.id, amount, category, reference, providerReference, checkoutUrl],
    );
    json(response, 201, { ok: true, data: { reference, provider_reference: providerReference, checkout_url: checkoutUrl, status: "pending" } });
    return;
  }

  if (path === "/api/give" && request.method === "POST") {
    await consumeRateLimit(rateBucket(request, "giving"), 10, 60);
    const body = bodyOf(request);
    const amount = Number(body.amount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000) throw new HttpError("Enter a valid giving amount.", 400);
    const category = stringValue(body.category) || "tithe";
    if (!["tithe", "offering", "pledge", "special"].includes(category)) throw new HttpError("Invalid giving category.", 400);
    const result = await pool.query(
      `INSERT INTO giving (member_id, amount, currency, category, reference)
       VALUES ($1, $2, 'GHS', $3, $4) RETURNING reference, status`,
      [member.id, amount, category, `REF-${randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase()}`],
    );
    json(response, 201, { ok: true, data: result.rows[0] });
    return;
  }

  if (path === "/api/profile" && request.method === "PUT") {
    const body = bodyOf(request);
    const displayName = stringValue(body.display_name).slice(0, 80);
    const bio = stringValue(body.bio).slice(0, 500);
    const avatarKey = stringValue(body.avatar_key);
    const updateAvatar = typeof body.avatar_key === "string";
    const website = stringValue(body.website).slice(0, 200);
    const updateWebsite = typeof body.website === "string";
    if (!displayName) throw new HttpError("Display name is required.", 400);
    if (updateAvatar && avatarKey && !avatarKey.startsWith(`media/${user.church_slug}/`)) throw new HttpError("Invalid avatar key.", 400);
    const result = await pool.query(
      `UPDATE members SET display_name = COALESCE(NULLIF($2, ''), display_name),
                          bio = $3, avatar_key = CASE WHEN $4 THEN $5 ELSE avatar_key END,
                          website = CASE WHEN $7 THEN $6 ELSE website END
        WHERE global_user_id = $1 RETURNING *`,
      [user.id, displayName, bio, updateAvatar, avatarKey, website, updateWebsite],
    );
    json(response, 200, { ok: true, data: result.rows[0] });
    return;
  }

  const profileMatch = path.match(/^\/api\/profile\/([a-zA-Z0-9._]{1,80})$/);
  if (profileMatch && request.method === "GET") {
    const account = await getCentralPool().query<{ id: string; username: string }>(
      "SELECT id, username FROM global_users WHERE LOWER(username) = LOWER($1) AND church_id = $2 AND is_active = TRUE",
      [profileMatch[1], user.church_id],
    );
    if (!account.rows[0]) throw new HttpError("Profile not found.", 404);
    const profile = await pool.query(
      `SELECT m.*, EXISTS(SELECT 1 FROM follows f WHERE f.follower_id = $1 AND f.followed_id = m.id) AS is_following
         FROM members m WHERE m.global_user_id = $2`,
      [member.id, account.rows[0].id],
    );
    if (!profile.rows[0]) throw new HttpError("Profile not found.", 404);
    const posts = await pool.query(
      "SELECT * FROM posts WHERE member_id = (SELECT id FROM members WHERE global_user_id = $1) AND is_deleted = 0 ORDER BY id DESC LIMIT 30",
      [account.rows[0].id],
    );
    json(response, 200, { ok: true, data: {
      ...profile.rows[0],
      username: account.rows[0].username,
      avatar_url: mediaUrl(profile.rows[0].avatar_key),
      is_own: String(account.rows[0].id) === String(user.id),
      posts: posts.rows.map((post) => ({ ...post, id: Number(post.id), media_url: mediaUrl(post.media_key) })),
    } });
    return;
  }

  const followMatch = path.match(/^\/api\/profile\/([a-zA-Z0-9._]{1,80})\/follow$/);
  if (followMatch && request.method === "POST") {
    const account = await getCentralPool().query<{ id: string }>(
      `SELECT id FROM global_users
        WHERE LOWER(username) = LOWER($1) AND church_id = $2 AND is_active = TRUE`,
      [followMatch[1], user.church_id],
    );
    const targetMember = account.rows[0]
      ? await pool.query<{ id: string }>("SELECT id FROM members WHERE global_user_id = $1", [account.rows[0].id])
      : { rows: [] as { id: string }[] };
    const targetId = targetMember.rows[0]?.id;
    if (!targetId || targetId === String(member.id)) throw new HttpError("Profile not found.", 404);
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT id FROM members WHERE id = ANY($1::bigint[]) ORDER BY id FOR UPDATE", [[member.id, targetId]]);
      const relation = await client.query("SELECT 1 FROM follows WHERE follower_id = $1 AND followed_id = $2 FOR UPDATE", [member.id, targetId]);
      let following: boolean;
      if (relation.rowCount) {
        await client.query("DELETE FROM follows WHERE follower_id = $1 AND followed_id = $2", [member.id, targetId]);
        await client.query("UPDATE members SET following_count = GREATEST(following_count - 1, 0) WHERE id = $1", [member.id]);
        await client.query("UPDATE members SET follower_count = GREATEST(follower_count - 1, 0) WHERE id = $1", [targetId]);
        following = false;
      } else {
        await client.query("INSERT INTO follows (follower_id, followed_id) VALUES ($1, $2)", [member.id, targetId]);
        await client.query("UPDATE members SET following_count = following_count + 1 WHERE id = $1", [member.id]);
        await client.query("UPDATE members SET follower_count = follower_count + 1 WHERE id = $1", [targetId]);
        await client.query(
          "INSERT INTO notifications (recipient_id, actor_id, type) VALUES ($1, $2, 'follow')",
          [targetId, member.id],
        );
        following = true;
      }
      await client.query("COMMIT");
      if (following) await sendPushForMember(pool, String(targetId), "New follower", `${member.display_name} started following you`, { type: "follow", follower_id: String(member.id) });
      json(response, 200, { ok: true, data: { following } });
    } catch (cause) {
      await client.query("ROLLBACK");
      throw cause;
    } finally {
      client.release();
    }
    return;
  }

  const rsvpMatch = path.match(/^\/api\/events\/(\d+)\/rsvp$/);
  if ((path === "/api/events" || rsvpMatch) && request.method === "POST") {
    const body = bodyOf(request);
    const eventId = rsvpMatch ? Number(rsvpMatch[1]) : Number(body.event_id);
    const status = stringValue(body.status) || "going";
    if (!Number.isSafeInteger(eventId) || !["going", "interested", "not_going"].includes(status)) throw new HttpError("Invalid RSVP.", 400);
    const result = await pool.query(
      `INSERT INTO event_rsvps (event_id, member_id, status)
       SELECT id, $2, $3 FROM events WHERE id = $1
       ON CONFLICT (event_id, member_id) DO UPDATE SET status = EXCLUDED.status
       RETURNING *`,
      [eventId, member.id, status],
    );
    if (!result.rowCount) throw new HttpError("Event not found.", 404);
    json(response, 200, { ok: true, data: result.rows[0] });
    return;
  }

  if (path === "/api/prayer-requests" && request.method === "GET") {
    const result = await pool.query(
      `SELECT p.*, m.display_name, m.avatar_key FROM prayer_requests p
       JOIN members m ON m.id = p.member_id
       WHERE (p.is_public = 1 OR p.member_id = $1)
       ORDER BY p.created_at DESC LIMIT 50`,
      [member.id],
    );
    json(response, 200, { ok: true, data: result.rows.map((item) => ({ ...item, id: Number(item.id), avatar_url: mediaUrl(item.avatar_key) })) });
    return;
  }

  if (path === "/api/prayer-requests" && request.method === "POST") {
    const body = bodyOf(request);
    const title = stringValue(body.title).slice(0, 100);
    if (!title) throw new HttpError("A title is required.", 400);
    const result = await pool.query(
      `INSERT INTO prayer_requests (member_id, title, body, is_public)
       VALUES ($1, $2, $3, $4) RETURNING *`,
      [member.id, title, stringValue(body.body).slice(0, 1000), body.is_public === false ? 0 : 1],
    );
    json(response, 201, { ok: true, data: { ...result.rows[0], id: Number(result.rows[0].id), display_name: member.display_name, avatar_url: mediaUrl(member.avatar_key) } });
    return;
  }

  if (path === "/api/messages" && request.method === "GET") {
    const contactUsername = stringValue(url.searchParams.get("with"));
    if (!contactUsername) {
      const conversations = await pool.query(
        `WITH contacts AS (
           SELECT DISTINCT CASE WHEN sender_id = $1 THEN recipient_id ELSE sender_id END AS member_id
             FROM messages
            WHERE group_id IS NULL AND recipient_id IS NOT NULL
              AND (sender_id = $1 OR recipient_id = $1)
         ), latest AS (
           SELECT DISTINCT ON (CASE WHEN sender_id = $1 THEN recipient_id ELSE sender_id END)
                  CASE WHEN sender_id = $1 THEN recipient_id ELSE sender_id END AS member_id,
                  body, created_at
             FROM messages
            WHERE group_id IS NULL AND recipient_id IS NOT NULL
              AND (sender_id = $1 OR recipient_id = $1)
            ORDER BY CASE WHEN sender_id = $1 THEN recipient_id ELSE sender_id END, id DESC
         )
         SELECT m.id AS member_id, u.username, m.display_name, m.avatar_key,
                latest.body AS last_message, latest.created_at AS last_message_at,
                (SELECT COUNT(*)::int FROM messages unread
                  WHERE unread.sender_id = m.id AND unread.recipient_id = $1 AND unread.is_read = 0) AS unread_count
           FROM contacts
           JOIN members m ON m.id = contacts.member_id
           JOIN global_users u ON u.id = m.global_user_id AND u.church_id = $2 AND u.is_active = TRUE
           JOIN latest ON latest.member_id = m.id
          ORDER BY latest.created_at DESC`,
        [member.id, user.church_id],
      );
      json(response, 200, { ok: true, data: conversations.rows.map((conversation) => ({
        ...conversation,
        member_id: Number(conversation.member_id),
        avatar_url: mediaUrl(conversation.avatar_key),
      })) });
      return;
    }

    const account = await getCentralPool().query<{ id: string; username: string }>(
      "SELECT id, username FROM global_users WHERE LOWER(username) = LOWER($1) AND church_id = $2 AND is_active = TRUE",
      [contactUsername, user.church_id],
    );
    if (!account.rows[0]) throw new HttpError("Member not found.", 404);
    const contactMember = await pool.query(
      `INSERT INTO members (global_user_id, display_name) VALUES ($1, $2)
       ON CONFLICT (global_user_id) DO UPDATE SET global_user_id = EXCLUDED.global_user_id
       RETURNING id, display_name, avatar_key`,
      [account.rows[0].id, account.rows[0].username],
    );
    const contact = {
      member_id: Number(contactMember.rows[0].id),
      username: account.rows[0].username,
      display_name: contactMember.rows[0].display_name,
      avatar_url: mediaUrl(contactMember.rows[0].avatar_key),
    };
    const messages = await pool.query(
      `SELECT id, sender_id, recipient_id, body, media_key, media_type, created_at
         FROM messages
        WHERE group_id IS NULL AND ((sender_id = $1 AND recipient_id = $2) OR (sender_id = $2 AND recipient_id = $1))
        ORDER BY id DESC LIMIT 100`,
      [member.id, contact.member_id],
    );
    await pool.query(
      "UPDATE messages SET is_read = 1 WHERE sender_id = $1 AND recipient_id = $2 AND is_read = 0",
      [contact.member_id, member.id],
    );
    json(response, 200, { ok: true, data: {
      contact,
      messages: messages.rows.reverse().map((message) => ({
        ...message,
        id: Number(message.id),
        sender_id: Number(message.sender_id),
        recipient_id: Number(message.recipient_id),
        media_url: mediaUrl(message.media_key),
      })),
    } });
    return;
  }

  if (path === "/api/messages" && request.method === "POST") {
    await consumeRateLimit(rateBucket(request, "messages"), 60, 60);
    const body = bodyOf(request);
    const recipientUsername = stringValue(body.recipient);
    const messageBody = stringValue(body.body);
    const mediaKey = stringValue(body.media_key);
    const mediaType = stringValue(body.media_type);
    if (mediaKey && !mediaKey.startsWith(`media/${user.church_slug}/`)) throw new HttpError("Invalid attachment key.", 400);
    if (!recipientUsername || (!messageBody && !mediaKey) || messageBody.length > 4000) {
      throw new HttpError("A recipient and message or attachment are required.", 400);
    }
    const account = await getCentralPool().query<{ id: string; username: string }>(
      "SELECT id, username FROM global_users WHERE LOWER(username) = LOWER($1) AND church_id = $2 AND is_active = TRUE",
      [recipientUsername, user.church_id],
    );
    if (!account.rows[0]) throw new HttpError("Member not found.", 404);
    if (String(account.rows[0].id) === String(user.id)) throw new HttpError("You cannot message yourself.", 400);
    const contactMember = await pool.query(
      `INSERT INTO members (global_user_id, display_name) VALUES ($1, $2)
       ON CONFLICT (global_user_id) DO UPDATE SET global_user_id = EXCLUDED.global_user_id
       RETURNING id, display_name, avatar_key`,
      [account.rows[0].id, account.rows[0].username],
    );
    const contactId = contactMember.rows[0].id as string;
    const client = await pool.connect();
    let inserted: QueryResultRow;
    try {
      await client.query("BEGIN");
      const message = await client.query(
        `INSERT INTO messages (sender_id, recipient_id, body, media_key, media_type)
         VALUES ($1, $2, $3, $4, $5) RETURNING id, sender_id, recipient_id, body, media_key, media_type, created_at`,
        [member.id, contactId, messageBody, mediaKey, mediaType],
      );
      await client.query(
        `INSERT INTO message_threads (member1_id, member2_id, last_message_at)
         VALUES (LEAST($1::bigint, $2::bigint), GREATEST($1::bigint, $2::bigint), $3)
         ON CONFLICT (member1_id, member2_id) DO UPDATE SET last_message_at = EXCLUDED.last_message_at`,
        [member.id, contactId, message.rows[0].created_at],
      );
      await client.query("COMMIT");
      inserted = message.rows[0];
      await sendPushForMember(pool, String(contactId), "New message", messageBody || "Sent an attachment", { type: "message", sender_id: String(member.id) });
    } catch (cause) {
      await client.query("ROLLBACK");
      throw cause;
    } finally {
      client.release();
    }
    json(response, 201, { ok: true, data: {
      contact: {
        member_id: Number(contactId),
        username: account.rows[0].username,
        display_name: contactMember.rows[0].display_name,
        avatar_url: mediaUrl(contactMember.rows[0].avatar_key),
      },
      message: { ...inserted, id: Number(inserted.id), sender_id: Number(inserted.sender_id), recipient_id: Number(inserted.recipient_id), media_url: mediaUrl(inserted.media_key) },
    } });
    return;
  }

  if (path === "/api/groups" && request.method === "GET") {
    const result = await pool.query(
      `SELECT g.*, EXISTS(SELECT 1 FROM group_members gm WHERE gm.group_id = g.id AND gm.member_id = $1) AS is_member
         FROM groups g
        WHERE g.is_public = 1 OR EXISTS(SELECT 1 FROM group_members gm WHERE gm.group_id = g.id AND gm.member_id = $1)
        ORDER BY g.created_at DESC LIMIT 100`,
      [member.id],
    );
    json(response, 200, { ok: true, data: result.rows.map((group) => ({ ...group, id: Number(group.id), avatar_url: mediaUrl(group.avatar_key) })) });
    return;
  }

  if (path === "/api/groups" && request.method === "POST") {
    const body = bodyOf(request);
    const name = stringValue(body.name).slice(0, 120);
    if (!name) throw new HttpError("A group name is required.", 400);
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const created = await client.query(
        `INSERT INTO groups (name, description, avatar_key, created_by, is_public)
         VALUES ($1, $2, $3, $4, $5) RETURNING *`,
        [name, stringValue(body.description).slice(0, 1000), stringValue(body.avatar_key).slice(0, 255), member.id, body.is_public === false ? 0 : 1],
      );
      await client.query(
        "INSERT INTO group_members (group_id, member_id, role) VALUES ($1, $2, 'admin')",
        [created.rows[0].id, member.id],
      );
      await client.query("COMMIT");
      json(response, 201, { ok: true, data: { ...created.rows[0], id: Number(created.rows[0].id), is_member: true } });
    } catch (cause) {
      await client.query("ROLLBACK");
      throw cause;
    } finally {
      client.release();
    }
    return;
  }

  const groupMatch = path.match(/^\/api\/groups\/([0-9]+)$/);
  if (groupMatch && request.method === "GET") {
    const groupId = Number(groupMatch[1]);
    const group = await pool.query("SELECT * FROM groups WHERE id = $1", [groupId]);
    if (!group.rows[0]) throw new HttpError("Group not found.", 404);
    const membership = await pool.query("SELECT role FROM group_members WHERE group_id = $1 AND member_id = $2", [groupId, member.id]);
    if (!group.rows[0].is_public && !membership.rowCount) throw new HttpError("Group access required.", 403);
    const members = await pool.query(
      `SELECT m.id, m.display_name, m.avatar_key, gm.role
         FROM group_members gm JOIN members m ON m.id = gm.member_id
        WHERE gm.group_id = $1 ORDER BY gm.joined_at ASC`,
      [groupId],
    );
    json(response, 200, { ok: true, data: { ...group.rows[0], id: groupId, avatar_url: mediaUrl(group.rows[0].avatar_key), members: members.rows.map((entry) => ({ ...entry, id: Number(entry.id), avatar_url: mediaUrl(entry.avatar_key) })) } });
    return;
  }

  const joinMatch = path.match(/^\/api\/groups\/([0-9]+)\/join$/);
  if (joinMatch && request.method === "POST") {
    const groupId = Number(joinMatch[1]);
    const group = await pool.query("SELECT id, is_public FROM groups WHERE id = $1", [groupId]);
    if (!group.rows[0]) throw new HttpError("Group not found.", 404);
    if (!group.rows[0].is_public) throw new HttpError("This group is invite-only.", 403);
    await pool.query("INSERT INTO group_members (group_id, member_id, role) VALUES ($1, $2, 'member') ON CONFLICT (group_id, member_id) DO NOTHING", [groupId, member.id]);
    json(response, 200, { ok: true, data: { joined: true } });
    return;
  }

  const groupMessagesMatch = path.match(/^\/api\/groups\/([0-9]+)\/messages$/);
  if (groupMessagesMatch && request.method === "GET") {
    const groupId = Number(groupMessagesMatch[1]);
    const membership = await pool.query("SELECT 1 FROM group_members WHERE group_id = $1 AND member_id = $2", [groupId, member.id]);
    if (!membership.rowCount) throw new HttpError("Group access required.", 403);
    const result = await pool.query(
      `SELECT msg.*, m.display_name, m.avatar_key
         FROM messages msg JOIN members m ON m.id = msg.sender_id
        WHERE msg.group_id = $1 ORDER BY msg.id DESC LIMIT 100`,
      [groupId],
    );
    json(response, 200, { ok: true, data: result.rows.reverse().map((message) => ({ ...message, id: Number(message.id), sender_id: Number(message.sender_id), media_url: mediaUrl(message.media_key), avatar_url: mediaUrl(message.avatar_key) })) });
    return;
  }

  if (groupMessagesMatch && request.method === "POST") {
    const groupId = Number(groupMessagesMatch[1]);
    const membership = await pool.query("SELECT 1 FROM group_members WHERE group_id = $1 AND member_id = $2", [groupId, member.id]);
    if (!membership.rowCount) throw new HttpError("Group access required.", 403);
    const body = bodyOf(request);
    const messageBody = stringValue(body.body);
    const mediaKey = stringValue(body.media_key);
    const mediaType = stringValue(body.media_type);
    if (mediaKey && !mediaKey.startsWith(`media/${user.church_slug}/`)) throw new HttpError("Invalid attachment key.", 400);
    if (!messageBody && !mediaKey) throw new HttpError("A message or attachment is required.", 400);
    const result = await pool.query(
      `INSERT INTO messages (sender_id, recipient_id, group_id, body, media_key, media_type)
       VALUES ($1, NULL, $2, $3, $4, $5) RETURNING *`,
      [member.id, groupId, messageBody, mediaKey, mediaType],
    );
    json(response, 201, { ok: true, data: { ...result.rows[0], id: Number(result.rows[0].id), media_url: mediaUrl(mediaKey), display_name: member.display_name } });
    return;
  }

  if (path === "/api/save-fcm-token" && request.method === "POST") {
    const body = bodyOf(request);
    const token = stringValue(body.token);
    const platform = ["android", "ios"].includes(stringValue(body.platform)) ? stringValue(body.platform) : "android";
    if (!token || token.length > 4096) throw new HttpError("FCM token is required.", 400);
    const result = await pool.query(
      `INSERT INTO device_tokens (member_id, fcm_token, platform)
       VALUES ($1, $2, $3)
       ON CONFLICT (member_id, fcm_token) DO UPDATE SET last_used = to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
       RETURNING id`,
      [member.id, token, platform],
    );
    json(response, 200, { ok: true, data: { saved: true, id: Number(result.rows[0].id) } });
    return;
  }

  const deviceTokenMatch = path.match(/^\/api\/device-tokens\/(\d+)$/);
  if (deviceTokenMatch && request.method === "DELETE") {
    const result = await pool.query(
      "DELETE FROM device_tokens WHERE id = $1 AND member_id = $2 RETURNING id",
      [Number(deviceTokenMatch[1]), member.id],
    );
    if (!result.rowCount) throw new HttpError("Token not found.", 404);
    json(response, 200, { ok: true, data: { deleted: true } });
    return;
  }

  if (path === "/api/device-tokens" && request.method === "DELETE") {
    await pool.query("DELETE FROM device_tokens WHERE member_id = $1", [member.id]);
    json(response, 200, { ok: true, data: { deleted: true } });
    return;
  }

  const reportMatch = path.match(/^\/api\/posts\/(\d+)\/report$/);
  if (reportMatch && request.method === "POST") {
    const postId = Number(reportMatch[1]);
    const post = await pool.query("SELECT id FROM posts WHERE id = $1 AND is_deleted = 0", [postId]);
    if (!post.rowCount) throw new HttpError("Post not found.", 404);
    await pool.query(
      `INSERT INTO notifications (recipient_id, actor_id, type, post_id)
       SELECT $1, $1, 'report', $2
        WHERE NOT EXISTS (
          SELECT 1 FROM notifications WHERE recipient_id = $1 AND actor_id = $1 AND type = 'report' AND post_id = $2
        )`,
      [member.id, postId],
    );
    json(response, 200, { ok: true, data: { reported: true } });
    return;
  }

  if (path === "/api/search" && request.method === "GET") {
    const query = stringValue(url.searchParams.get("q")).slice(0, 80);
    if (!query) {
      json(response, 200, { ok: true, data: [] });
      return;
    }
    const pattern = `%${query}%`;
    const matchingProfiles = await pool.query(
      "SELECT global_user_id, display_name, avatar_key, follower_count FROM members WHERE display_name ILIKE $1 LIMIT 15",
      [pattern],
    );
    const usernameMatches = await getCentralPool().query<{ id: string; username: string }>(
      `SELECT id, username FROM global_users
        WHERE church_id = $1 AND is_active = TRUE AND username ILIKE $2
        ORDER BY username LIMIT 15`,
      [user.church_id, pattern],
    );
    const matchedIds = new Set([
      ...matchingProfiles.rows.map((row) => String(row.global_user_id)),
      ...usernameMatches.rows.map((row) => row.id),
    ]);
    const accounts = matchedIds.size
      ? await getCentralPool().query<{ id: string; username: string }>(
        "SELECT id, username FROM global_users WHERE church_id = $1 AND is_active = TRUE AND id = ANY($2::bigint[])",
        [user.church_id, [...matchedIds]],
      )
      : { rows: [] as { id: string; username: string }[] };
    const accountById = new Map(accounts.rows.map((account) => [account.id, account]));
    const profileById = new Map(matchingProfiles.rows.map((profile) => [String(profile.global_user_id), profile]));
    const memberResults = [...matchedIds].flatMap((id) => {
      const account = accountById.get(id);
      if (!account) return [];
      const profile = profileById.get(id);
      return [{
        type: "member",
        username: account.username,
        display_name: profile?.display_name ?? account.username,
        avatar_url: mediaUrl(profile?.avatar_key),
        follower_count: profile?.follower_count ?? 0,
      }];
    });
    const [postResults, eventResults] = await Promise.all([
      pool.query(
        `SELECT p.id, p.caption, p.media_key, p.media_type, p.like_count, p.comment_count, m.display_name, m.avatar_key
           FROM posts p JOIN members m ON m.id = p.member_id
          WHERE p.is_deleted = 0 AND p.caption ILIKE $1 ORDER BY p.id DESC LIMIT 10`,
        [pattern],
      ),
      pool.query(
        `SELECT id, title, description, location, starts_at, banner_key FROM events
          WHERE title ILIKE $1 OR description ILIKE $1 ORDER BY starts_at ASC LIMIT 10`,
        [pattern],
      ),
    ]);
    const postItems = postResults.rows.map((post) => ({
      type: "post",
      id: Number(post.id),
      caption: stringValue(post.caption).slice(0, 100),
      media_url: mediaUrl(post.media_key),
      display_name: post.display_name,
      avatar_url: mediaUrl(post.avatar_key),
      like_count: post.like_count,
      comment_count: post.comment_count,
    }));
    const eventItems = eventResults.rows.map((event) => ({
      type: "event",
      id: Number(event.id),
      title: event.title,
      description: stringValue(event.description).slice(0, 100),
      location: event.location,
      starts_at: event.starts_at,
      banner_url: mediaUrl(event.banner_key),
    }));
    json(response, 200, { ok: true, data: [...memberResults, ...postItems, ...eventItems] });
    return;
  }

  if (path === "/api/admin" || path.startsWith("/api/admin/")) {
    if (user.role !== "admin" && user.role !== "moderator") throw new HttpError("Administrator access required.", 403);
  }

  if ((path === "/api/admin" || path === "/api/admin/") && request.method === "GET") {
    const [stats, recentPosts, users] = await Promise.all([
      pool.query(
        `SELECT (SELECT COUNT(*) FROM members)::int AS members,
                (SELECT COUNT(*) FROM posts WHERE is_deleted = 0)::int AS posts,
                (SELECT COUNT(*) FROM stories WHERE is_deleted = 0)::int AS stories,
                (SELECT COUNT(*) FROM comments WHERE is_deleted = 0)::int AS comments,
                (SELECT COALESCE(SUM(amount), 0) FROM giving WHERE status = 'confirmed') AS giving_total`,
      ),
      pool.query(
        `SELECT p.id, p.caption, p.like_count, p.comment_count, p.created_at, m.display_name
           FROM posts p JOIN members m ON m.id = p.member_id
          WHERE p.is_deleted = 0 ORDER BY p.id DESC LIMIT 10`,
      ),
      getCentralPool().query(
        "SELECT COUNT(*)::int AS global_users FROM global_users WHERE church_id = $1",
        [user.church_id],
      ),
    ]);
    json(response, 200, { ok: true, data: { ...stats.rows[0], global_users: users.rows[0].global_users, recent_posts: recentPosts.rows } });
    return;
  }

  if (path === "/api/admin/members" && request.method === "GET") {
    const users = await getCentralPool().query(
      `SELECT id, username, email, role, is_active, created_at
         FROM global_users WHERE church_id = $1 ORDER BY created_at DESC LIMIT 500`,
      [user.church_id],
    );
    const ids = users.rows.map((row) => String(row.id));
    const profiles = ids.length
      ? await pool.query("SELECT global_user_id, display_name, avatar_key FROM members WHERE global_user_id = ANY($1::bigint[])", [ids])
      : { rows: [] };
    const profileById = new Map(profiles.rows.map((profile) => [String(profile.global_user_id), profile]));
    json(response, 200, { ok: true, data: users.rows.map((account) => ({
      ...account,
      id: Number(account.id),
      ...(profileById.get(String(account.id)) ?? {}),
      avatar_url: mediaUrl(profileById.get(String(account.id))?.avatar_key),
    })) });
    return;
  }

  const memberAction = path.match(/^\/api\/admin\/members\/(\d+)\/(toggle|role)$/);
  if (memberAction && request.method === "POST") {
    const userId = Number(memberAction[1]);
    const action = memberAction[2];
    const central = getCentralPool();
    if (action === "toggle") {
      const target = await central.query<{ role: string; is_active: boolean; username: string }>(
        "SELECT role, is_active, username FROM global_users WHERE id = $1 AND church_id = $2",
        [userId, user.church_id],
      );
      if (!target.rows[0]) throw new HttpError("Member not found.", 404);
      if (target.rows[0].role === "admin") throw new HttpError("Cannot deactivate an admin account.", 400);
      const updated = await central.query(
        "UPDATE global_users SET is_active = NOT is_active WHERE id = $1 AND church_id = $2 RETURNING is_active",
        [userId, user.church_id],
      );
      await auditAdminAction(pool, user, "user_toggle", { user_id: userId, is_active: updated.rows[0].is_active });
      json(response, 200, { ok: true, data: { is_active: updated.rows[0].is_active } });
      return;
    }

    const role = stringValue(bodyOf(request).role);
    if (!["member", "moderator", "admin"].includes(role)) throw new HttpError("Invalid role.", 400);
    const updated = await central.query(
      "UPDATE global_users SET role = $1 WHERE id = $2 AND church_id = $3 RETURNING id, role",
      [role, userId, user.church_id],
    );
    if (!updated.rowCount) throw new HttpError("Member not found.", 404);
    await auditAdminAction(pool, user, "role_change", { user_id: userId, new_role: role });
    json(response, 200, { ok: true, data: updated.rows[0] });
    return;
  }

  if (path === "/api/admin/posts" && request.method === "GET") {
    const result = await pool.query(
      `SELECT p.*, m.display_name FROM posts p JOIN members m ON m.id = p.member_id
        ORDER BY p.id DESC LIMIT 100`,
    );
    json(response, 200, { ok: true, data: result.rows.map((post) => ({ ...post, id: Number(post.id), media_url: mediaUrl(post.media_key) })) });
    return;
  }

  const adminPostDelete = path.match(/^\/api\/admin\/posts\/(\d+)\/delete$/);
  if (adminPostDelete && request.method === "POST") {
    const postId = Number(adminPostDelete[1]);
    await pool.query("UPDATE posts SET is_deleted = 1 WHERE id = $1", [postId]);
    await auditAdminAction(pool, user, "post_delete", { post_id: postId });
    json(response, 200, { ok: true, data: { message: "Post removed." } });
    return;
  }

  if (path === "/api/admin/giving" && request.method === "GET") {
    const result = await pool.query(
      `SELECT g.*, m.display_name FROM giving g
       LEFT JOIN members m ON m.id = g.member_id ORDER BY g.id DESC LIMIT 100`,
    );
    json(response, 200, { ok: true, data: result.rows });
    return;
  }

  const confirmGiving = path.match(/^\/api\/admin\/giving\/(\d+)\/confirm$/);
  if (confirmGiving && request.method === "POST") {
    const recordId = Number(confirmGiving[1]);
    const result = await pool.query("UPDATE giving SET status = 'confirmed' WHERE id = $1 RETURNING id", [recordId]);
    if (!result.rowCount) throw new HttpError("Giving record not found.", 404);
    await auditAdminAction(pool, user, "giving_confirm", { record_id: recordId });
    json(response, 200, { ok: true, data: { message: "Giving record confirmed." } });
    return;
  }

  if (path === "/api/admin/events" && request.method === "GET") {
    const result = await pool.query("SELECT * FROM events ORDER BY starts_at DESC LIMIT 50");
    json(response, 200, { ok: true, data: result.rows.map((event) => ({ ...event, banner_url: mediaUrl(event.banner_key) })) });
    return;
  }

  if (path === "/api/admin/events/create" && request.method === "POST") {
    const body = bodyOf(request);
    const title = stringValue(body.title).slice(0, 160);
    const startsAt = stringValue(body.starts_at);
    if (!title || !startsAt || Number.isNaN(Date.parse(startsAt))) throw new HttpError("A valid title and start date are required.", 400);
    const result = await pool.query(
      `INSERT INTO events (title, description, location, starts_at, ends_at, created_by)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [title, stringValue(body.description).slice(0, 5000), stringValue(body.location).slice(0, 200), startsAt, stringValue(body.ends_at) || null, member.id],
    );
    await auditAdminAction(pool, user, "event_create", { event_id: result.rows[0].id, title });
    json(response, 201, { ok: true, data: result.rows[0] });
    return;
  }

  if (path === "/api/admin/checkin" && request.method === "GET") {
    const datePrefix = new Date().toISOString().slice(0, 10);
    const result = await pool.query(
      `SELECT c.id, c.checkin_time, c.checkout_time, c.security_key,
              ch.first_name || ' ' || ch.last_name AS child_name, p.display_name AS parent_name
         FROM checkins c JOIN children ch ON ch.id = c.child_id
         JOIN members p ON p.id = ch.parent_id
        WHERE c.checkin_time LIKE $1 ORDER BY c.checkin_time DESC`,
      [`${datePrefix}%`],
    );
    json(response, 200, { ok: true, data: result.rows });
    return;
  }

  if (path === "/api/admin/checkin" && request.method === "POST") {
    const body = bodyOf(request);
    const firstName = stringValue(body.first_name).slice(0, 80);
    const lastName = stringValue(body.last_name).slice(0, 80);
    const parentUserId = Number(body.parent_id);
    if (!firstName || !lastName || !Number.isSafeInteger(parentUserId)) throw new HttpError("All child and parent fields are required.", 400);
    const parent = await getCentralPool().query(
      "SELECT id FROM global_users WHERE id = $1 AND church_id = $2 AND is_active = TRUE",
      [parentUserId, user.church_id],
    );
    if (!parent.rowCount) throw new HttpError("Parent member not found.", 404);
    const parentMember = await pool.query("SELECT id FROM members WHERE global_user_id = $1", [parentUserId]);
    if (!parentMember.rowCount) throw new HttpError("Parent profile not found.", 404);
    const client = await pool.connect();
    const securityKey = (await import("node:crypto")).randomBytes(4).toString("hex").toUpperCase();
    try {
      await client.query("BEGIN");
      const child = await client.query(
        "INSERT INTO children (parent_id, first_name, last_name, date_of_birth) VALUES ($1, $2, $3, $4) RETURNING id",
        [parentMember.rows[0].id, firstName, lastName, stringValue(body.date_of_birth) || null],
      );
      const checkin = await client.query(
        "INSERT INTO checkins (child_id, checked_in_by, security_key) VALUES ($1, $2, $3) RETURNING *",
        [child.rows[0].id, member.id, securityKey],
      );
      await client.query("COMMIT");
      await auditAdminAction(pool, user, "child_checkin", { child_id: child.rows[0].id, parent_id: parentUserId });
      json(response, 201, { ok: true, data: { ...checkin.rows[0], security_key: securityKey } });
    } catch (cause) {
      await client.query("ROLLBACK");
      throw cause;
    } finally {
      client.release();
    }
    return;
  }

  const checkout = path.match(/^\/api\/admin\/checkin\/(\d+)\/checkout$/);
  if (checkout && request.method === "POST") {
    const checkinId = Number(checkout[1]);
    const result = await pool.query(
      "UPDATE checkins SET checkout_time = to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') WHERE id = $1 RETURNING id",
      [checkinId],
    );
    if (!result.rowCount) throw new HttpError("Check-in record not found.", 404);
    await auditAdminAction(pool, user, "child_checkout", { checkin_id: checkinId });
    json(response, 200, { ok: true, data: { message: "Child checked out." } });
    return;
  }

  if ((path === "/api/admin/ledger" || path === "/api/admin/giving") && request.method === "GET") {
    const [records, totals] = await Promise.all([
      pool.query(
        `SELECT g.*, m.display_name FROM giving g
         LEFT JOIN members m ON m.id = g.member_id ORDER BY g.id DESC LIMIT 100`,
      ),
      pool.query(
        `SELECT COALESCE(SUM(amount) FILTER (WHERE status = 'confirmed'), 0) AS total_giving,
                COALESCE(SUM(amount) FILTER (WHERE status = 'confirmed' AND created_at LIKE $1), 0) AS month_giving
           FROM giving`,
        [`${new Date().toISOString().slice(0, 7)}%`],
      ),
    ]);
    json(response, 200, { ok: true, data: { records: records.rows, ...totals.rows[0], record_count: records.rows.length } });
    return;
  }

  if (path === "/api/admin/ledger/download" && request.method === "GET") {
    json(response, 501, { ok: false, error: "PDF ledger export is not implemented in the existing application." });
    return;
  }

  throw new HttpError("Endpoint not found.", 404);
}

export default async function handler(request: VercelRequest, response: VercelResponse): Promise<void> {
  const path = new URL(request.url ?? "/", "http://localhost").pathname;
  try {
    await handleApi(request, response, path);
  } catch (cause) {
    if (response.headersSent) {
      console.error("API failed after response headers were sent", cause);
      response.end();
      return;
    }
    if (cause instanceof HttpError) {
      error(response, cause.message, cause.status);
      return;
    }
    if (cause instanceof NotFoundError) {
      error(response, cause.message, 404);
      return;
    }
    if (typeof cause === "object" && cause !== null && "code" in cause && cause.code === "23505") {
      error(response, "That username or email is already in use.", 409);
      return;
    }
    console.error("Unhandled API error", cause);
    error(response, "Internal server error.", 500);
  }
}
