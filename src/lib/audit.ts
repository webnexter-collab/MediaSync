import "server-only";
import { headers } from "next/headers";
import { and, eq, gt, sql } from "drizzle-orm";
import { db } from "@/db";
import { auditLogs } from "@/db/schema";

/** Best-effort client IP (Vercel / proxies set x-forwarded-for; first hop is the client). */
export async function clientIp(): Promise<string | null> {
  try {
    const h = await headers();
    const fwd = h.get("x-forwarded-for");
    const ip = (fwd ? fwd.split(",")[0] : h.get("x-real-ip"))?.trim();
    return ip ? ip.slice(0, 64) : null;
  } catch {
    return null;
  }
}

export type AuditEvent = {
  action: string;
  userId?: number | null;
  email?: string | null;
  entity?: string | null;
  entityId?: string | number | null;
  detail?: string | null;
};

/** Record a security / business event. Never throws: logging must not break the action it records. */
export async function audit(ev: AuditEvent): Promise<void> {
  try {
    await db.insert(auditLogs).values({
      action: ev.action.slice(0, 60),
      userId: ev.userId ?? null,
      email: ev.email ? ev.email.toLowerCase().slice(0, 160) : null,
      entity: ev.entity ?? null,
      entityId: ev.entityId != null ? String(ev.entityId).slice(0, 60) : null,
      detail: ev.detail ? ev.detail.slice(0, 2000) : null,
      ip: await clientIp(),
    });
  } catch (e) {
    console.error("audit log write failed", e instanceof Error ? e.message : e);
  }
}

/* ---------------- Login throttling ---------------- */

export const LOGIN_WINDOW_MIN = 15;
const MAX_FAILS_PER_EMAIL = 5;
const MAX_FAILS_PER_IP = 20;

/** True when this email or IP has too many failed logins in the last window. */
export async function loginLocked(email: string, ip: string | null): Promise<boolean> {
  const since = sql`now() - (${LOGIN_WINDOW_MIN} || ' minutes')::interval`;
  const [byEmail] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(auditLogs)
    .where(and(eq(auditLogs.action, "login.failed"), eq(auditLogs.email, email), gt(auditLogs.createdAt, since)));
  if ((byEmail?.n ?? 0) >= MAX_FAILS_PER_EMAIL) return true;
  if (!ip) return false;
  const [byIp] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(auditLogs)
    .where(and(eq(auditLogs.action, "login.failed"), eq(auditLogs.ip, ip), gt(auditLogs.createdAt, since)));
  return (byIp?.n ?? 0) >= MAX_FAILS_PER_IP;
}
