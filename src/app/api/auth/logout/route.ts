import { revokeSession } from "@/server/auth";
import { route, json } from "@/server/api";

export const POST = route(async (req) => {
  const { refreshToken } = await req.json().catch(() => ({}));
  // an expired or invalid token has nothing left to revoke
  if (typeof refreshToken === "string") await revokeSession(refreshToken).catch((e) => {
    if (e?.status !== 401) throw e;
  });
  return json({ ok: true });
});
