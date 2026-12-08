import { revokeSession, refreshCookie, clearSessionCookies } from "@/server/auth";
import { route, json } from "@/server/api";

export const POST = route(async (req) => {
  const token = refreshCookie(req);
  // an expired or invalid token has nothing left to revoke
  if (token) await revokeSession(token).catch((e) => {
    if (e?.status !== 401) throw e;
  });
  const res = json({ ok: true });
  clearSessionCookies(res);
  return res;
});
