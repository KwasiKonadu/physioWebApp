import { rotateRefreshToken, refreshCookie, setSessionCookies } from "@/server/auth";
import { route, json, ApiError } from "@/server/api";

export const POST = route(async (req) => {
  const token = refreshCookie(req);
  if (!token) throw new ApiError(401, "Not authenticated");
  const tokens = await rotateRefreshToken(token);
  const res = json({ ok: true });
  setSessionCookies(res, tokens);
  return res;
});
