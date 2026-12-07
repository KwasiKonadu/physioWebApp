import { z } from "zod";
import { login, clientIp } from "@/server/auth";
import { route, json, parseBody } from "@/server/api";

const schema = z.object({
  email: z.string().min(1, "Email is required").max(200),
  password: z.string().min(1, "Password is required").max(200),
});

export const POST = route(async (req) => {
  const { email, password } = await parseBody(req, schema);
  return json(await login(email, password, clientIp(req)));
});
