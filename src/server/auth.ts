// ============ Server: Auth (JWT-style HMAC tokens, scrypt password hashing) ============
import { createHmac, randomBytes, randomUUID, scryptSync, timingSafeEqual } from "crypto";
import type { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { ApiError, audit } from "./api";
import { PERMS } from "@/lib/constants";

// Read lazily so `next build` doesn't need the secret; in production a missing secret is a hard error
// (a well-known fallback would let anyone forge tokens). The fallback only exists for local development.
function getSecret(): string {
  const s = process.env.AUTH_SECRET;
  if (s) return s;
  if (process.env.NODE_ENV === "production") throw new Error("AUTH_SECRET is not set");
  return "gmrs-dev-secret-change-in-production";
}
const ACCESS_TTL = 60 * 60 * 12; // 12h — demo friendly
const REFRESH_TTL = 60 * 60 * 24 * 7; // 7d

export interface TokenPayload {
  sub: string; // user id
  clinicId: string;
  email: string;
  name: string;
  role: string;
  permissions: string[];
  type: "access" | "refresh";
  sid: string; // session id = RefreshToken row; revoking it ends both tokens
  exp: number;
}

function b64url(input: Buffer | string): string {
  return Buffer.from(input).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function fromB64url(input: string): Buffer {
  return Buffer.from(input.replace(/-/g, "+").replace(/_/g, "/"), "base64");
}

export function signToken(payload: Omit<TokenPayload, "exp">, ttlSec: number): string {
  const body = { ...payload, jti: randomUUID(), exp: Math.floor(Date.now() / 1000) + ttlSec };
  const head = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const bodyStr = b64url(JSON.stringify(body));
  const sig = b64url(createHmac("sha256", getSecret()).update(`${head}.${bodyStr}`).digest());
  return `${head}.${bodyStr}.${sig}`;
}

export function verifyToken(token: string): TokenPayload {
  const parts = token.split(".");
  if (parts.length !== 3) throw new ApiError(401, "Invalid token");
  const [head, bodyStr, sig] = parts;
  const expected = b64url(createHmac("sha256", getSecret()).update(`${head}.${bodyStr}`).digest());
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) throw new ApiError(401, "Invalid token signature");
  const payload = JSON.parse(fromB64url(bodyStr).toString()) as TokenPayload;
  if (payload.exp * 1000 < Date.now()) throw new ApiError(401, "Token expired");
  return payload;
}

// ---- Passwords (scrypt) ----
export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const candidate = scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, "hex");
  return candidate.length === expected.length && timingSafeEqual(candidate, expected);
}

// ---- Auth context ----
export interface AuthUser {
  userId: string;
  clinicId: string;
  email: string;
  name: string;
  role: string;
  permissions: string[];
}

// ---- Session cookies: HttpOnly, so page scripts never see a token ----
const ACCESS_COOKIE = "gmrs_access";
const REFRESH_COOKIE = "gmrs_refresh";

function readCookie(req: Request, name: string): string | null {
  for (const part of (req.headers.get("cookie") || "").split(";")) {
    const [key, ...value] = part.trim().split("=");
    if (key === name) return value.join("=") || null;
  }
  return null;
}

const cookieOptions = (path: string, maxAge: number) => ({
  httpOnly: true,
  sameSite: "strict" as const,
  secure: process.env.NODE_ENV === "production",
  path,
  maxAge,
});

export function setSessionCookies(res: NextResponse, tokens: { accessToken: string; refreshToken: string }) {
  res.cookies.set(ACCESS_COOKIE, tokens.accessToken, cookieOptions("/api", ACCESS_TTL));
  // only the auth routes ever need the refresh token
  res.cookies.set(REFRESH_COOKIE, tokens.refreshToken, cookieOptions("/api/auth", REFRESH_TTL));
}

export function clearSessionCookies(res: NextResponse) {
  res.cookies.set(ACCESS_COOKIE, "", cookieOptions("/api", 0));
  res.cookies.set(REFRESH_COOKIE, "", cookieOptions("/api/auth", 0));
}

export const refreshCookie = (req: Request) => readCookie(req, REFRESH_COOKIE);

// Filled by loadSession() before each handler runs, so the auth helpers below can stay synchronous.
const sessions = new WeakMap<Request, AuthUser>();

/** Check the caller's session, account and role in the database, so revocations and role changes apply at once. */
export async function loadSession(req: Request): Promise<void> {
  const token = readCookie(req, ACCESS_COOKIE);
  if (!token) return;
  let payload: TokenPayload;
  try {
    payload = verifyToken(token);
  } catch {
    return; // getAuth() reports the reason on routes that need a user
  }
  if (payload.type !== "access" || !payload.sid) return;
  const session = await db.refreshToken.findFirst({
    relationLoadStrategy: "join",
    where: { id: payload.sid, userId: payload.sub, revoked: false, expiresAt: { gt: new Date() } },
    include: { user: { include: { role: true } } },
  });
  const user = session?.user;
  if (!user?.active) return;
  sessions.set(req, {
    userId: user.id,
    clinicId: user.clinicId,
    email: user.email,
    name: user.name,
    role: user.role.name,
    permissions: JSON.parse(user.role.permissions || "[]") as string[],
  });
}

export function getAuth(req: Request): AuthUser {
  const token = readCookie(req, ACCESS_COOKIE);
  if (!token) throw new ApiError(401, "Not authenticated");
  if (verifyToken(token).type !== "access") throw new ApiError(401, "Invalid token type");
  const user = sessions.get(req);
  if (!user) throw new ApiError(401, "Session ended, please sign in again");
  return user;
}

export function requireAuth(req: Request): AuthUser {
  return getAuth(req);
}

export function requirePermission(req: Request, permission: string): AuthUser {
  const user = getAuth(req);
  if (!user.permissions.includes(permission)) {
    throw new ApiError(403, `Missing permission: ${permission}`);
  }
  return user;
}

export function can(user: AuthUser | null | undefined, permission: string): boolean {
  return !!user && user.permissions.includes(permission);
}

// ---- Login throttling ----
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const MAX_PER_EMAIL_AND_IP = 5;
const MAX_PER_EMAIL = 20; // backstop for guesses spread over many addresses
const MAX_PER_IP = 30; // backstop for one address trying many accounts

/** Client address as reported by the proxy in front of the app; "" when there is none. */
export function clientIp(req: Request): string {
  return req.headers.get("x-real-ip") || req.headers.get("x-forwarded-for")?.split(",").pop()?.trim() || "";
}

// The attempt is recorded before counting, so parallel guesses cannot all slip under the limit.
async function reserveLoginAttempt(email: string, ip: string) {
  const attempt = await db.loginAttempt.create({ data: { email, ip } });
  const createdAt = { gt: new Date(Date.now() - LOGIN_WINDOW_MS) };
  const [pair, byEmail, byIp] = await Promise.all([
    db.loginAttempt.count({ where: { email, ip, createdAt } }),
    db.loginAttempt.count({ where: { email, createdAt } }),
    ip ? db.loginAttempt.count({ where: { ip, createdAt } }) : 0,
  ]);
  if (pair > MAX_PER_EMAIL_AND_IP || byEmail > MAX_PER_EMAIL || byIp > MAX_PER_IP) {
    await db.loginAttempt.delete({ where: { id: attempt.id } }); // blocked tries don't extend the lockout
    throw new ApiError(429, "Too many sign-in attempts. Try again in 15 minutes.");
  }
}

// ---- Login / refresh ----
function issueTokens(
  user: { id: string; clinicId: string; email: string; name: string; role: { name: string; permissions: string } },
  sid: string,
) {
  const permissions = JSON.parse(user.role.permissions || "[]") as string[];
  const base = {
    sub: user.id, sid, clinicId: user.clinicId, email: user.email, name: user.name,
    role: user.role.name, permissions,
  };
  return {
    permissions,
    accessToken: signToken({ ...base, type: "access" }, ACCESS_TTL),
    refreshToken: signToken({ ...base, type: "refresh" }, REFRESH_TTL),
  };
}

export async function login(email: string, password: string, ip: string) {
  const normalized = email.toLowerCase().trim();
  await reserveLoginAttempt(normalized, ip);
  const user = await db.user.findUnique({ where: { email: normalized }, include: { role: true } });
  if (!user || !user.active) throw new ApiError(401, "Invalid email or password");
  if (!verifyPassword(password, user.passwordHash)) {
    await audit({
      clinicId: user.clinicId, userId: user.id, userName: user.name,
      action: "LOGIN_FAILED", entityType: "User", entityId: user.id, newValues: { ip },
    });
    throw new ApiError(401, "Invalid email or password");
  }
  // a good sign-in clears this caller's failures; also drop anything too old to count
  await db.loginAttempt.deleteMany({
    where: { OR: [{ email: normalized, ip }, { createdAt: { lt: new Date(Date.now() - LOGIN_WINDOW_MS) } }] },
  });
  const sid = randomUUID();
  const { accessToken, refreshToken, permissions } = issueTokens(user, sid);
  await db.refreshToken.create({
    data: { id: sid, userId: user.id, token: refreshToken, expiresAt: new Date(Date.now() + REFRESH_TTL * 1000) },
  });
  return { accessToken, refreshToken, user: { id: user.id, email: user.email, name: user.name, role: user.role.name, permissions, clinicId: user.clinicId } };
}

export async function rotateRefreshToken(token: string) {
  const payload = verifyToken(token);
  if (payload.type !== "refresh" || !payload.sid) throw new ApiError(401, "Invalid refresh token");
  const user = await db.user.findUnique({ where: { id: payload.sub }, include: { role: true } });
  if (!user || !user.active) throw new ApiError(401, "User inactive");
  const { accessToken, refreshToken } = issueTokens(user, payload.sid);
  // swaps the token only if this one is still current, so each refresh token works once
  const { count } = await db.refreshToken.updateMany({
    where: { id: payload.sid, userId: user.id, token, revoked: false },
    data: { token: refreshToken, expiresAt: new Date(Date.now() + REFRESH_TTL * 1000) },
  });
  if (count === 0) throw new ApiError(401, "Refresh token revoked");
  return { accessToken, refreshToken };
}

/** End the session a refresh token belongs to (sign out). */
export async function revokeSession(token: string) {
  const payload = verifyToken(token);
  if (payload.type !== "refresh" || !payload.sid) return;
  await db.refreshToken.updateMany({ where: { id: payload.sid, userId: payload.sub }, data: { revoked: true } });
}

export async function revokeAllTokens(userId: string) {
  await db.refreshToken.updateMany({ where: { userId, revoked: false }, data: { revoked: true } });
}
