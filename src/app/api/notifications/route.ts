import { requireAuth } from "@/server/auth";
import { route, json, parseBody, db } from "@/server/api-exports";
import { z } from "zod";

// notifications addressed to this user, or to their role
function audienceFor(auth: ReturnType<typeof requireAuth>) {
  return {
    clinicId: auth.clinicId,
    OR: [
      { userId: auth.userId },
      { userId: null, audienceRole: { in: ["ALL", auth.role.toUpperCase().replace(" ", "_")] } },
    ],
  };
}

export const GET = route(async (req) => {
  const auth = requireAuth(req);
  const audience = audienceFor(auth);
  // only the fields the bell uses; the unread badge comes from a COUNT so it stays right beyond the 20 listed rows
  const [rows, unreadCount] = await Promise.all([
    db.notification.findMany({
      where: audience,
      orderBy: { createdAt: "desc" },
      take: 20,
      select: {
        id: true, title: true, message: true, type: true, read: true, createdAt: true,
        reads: { where: { userId: auth.userId }, select: { userId: true } },
      },
    }),
    db.notification.count({ where: { ...audience, read: false, reads: { none: { userId: auth.userId } } } }),
  ]);
  const items = rows.map(({ reads, ...n }) => ({ ...n, read: n.read || reads.length > 0 }));
  return json({ items, unreadCount });
});

export const PATCH = route(async (req) => {
  const auth = requireAuth(req);
  const body = await parseBody(req, z.object({ id: z.string().optional(), all: z.boolean().optional() }));
  if (body.all || body.id) {
    const unread = await db.notification.findMany({
      where: {
        ...audienceFor(auth),
        ...(body.all ? {} : { id: body.id }),
        read: false,
        reads: { none: { userId: auth.userId } },
      },
      select: { id: true },
    });
    await db.notificationRead.createMany({
      data: unread.map((n) => ({ notificationId: n.id, userId: auth.userId })),
      skipDuplicates: true, // two tabs can mark the same one at once
    });
  }
  return json({ ok: true });
});
