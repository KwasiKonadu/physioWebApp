import { z } from "zod";
import { login, clientIp, setSessionCookies } from "@/server/auth";
import { route, json, parseBody } from "@/server/api";

const schema = z.object({
  email: z.string().min(1, "Email is required").max(200),
  password: z.string().min(1, "Password is required").max(200),
});

export const POST = route(async (req) => {
  const { email, password } = await parseBody(req, schema);
  const { user, ...tokens } = await login(email, password, clientIp(req));
  const res = json({ user });
  setSessionCookies(res, tokens);
  return res;
});
