// Body-part normalisation shared by client and server.
//   "head", "Head", "hEaD" -> "Head"   (sentence case)
//   "HEAD"                 -> "HEAD"   (all caps looks intentional, e.g. ACL, TMJ)
// Standard names always keep their official spelling ("wrist/hand" -> "Wrist/Hand").
import { BODY_PARTS, FUNCTIONAL_ACTIVITIES } from "@/lib/constants";

export function formatBodyPart(raw: string): string {
  const t = raw.trim().replace(/\s+/g, " ");
  if (!t) return "";
  const allCaps = /[A-Z]/.test(t) && t === t.toUpperCase();
  return allCaps ? t : t.charAt(0).toUpperCase() + t.slice(1).toLowerCase();
}

export function canonicalBodyPart(raw: string): string {
  const t = raw.trim().replace(/\s+/g, " ");
  if (!t) return "";
  const std = (BODY_PARTS as readonly string[]).find((k) => k.toLowerCase() === t.toLowerCase());
  return std ?? formatBodyPart(t);
}

/** Same rules for functional-assessment activities. */
export function canonicalActivity(raw: string): string {
  const t = raw.trim().replace(/\s+/g, " ");
  const std = (FUNCTIONAL_ACTIVITIES as readonly string[]).find((k) => k.toLowerCase() === t.toLowerCase());
  return std ?? formatBodyPart(t);
}
