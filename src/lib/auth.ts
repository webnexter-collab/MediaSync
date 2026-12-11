import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { db } from "@/db";
import { users } from "@/db/schema";
import { audit } from "@/lib/audit";
import {
  SESSION_COOKIE,
  verifySessionToken,
  canWrite,
  canApprove,
  canSeeFinance,
  isAdmin,
  isDemo,
  isSalesperson,
  type Role,
  type SessionUser,
} from "@/lib/session";

/** Where a revoked or stale session is sent: clears the cookie, then shows the login page. */
export const SESSION_EXPIRED_PATH = "/session-expired";

/**
 * The signed cookie, re-checked against the database once per request:
 * the user must still exist, be active, have the same role, and the same session version
 * (bumped on password change / deactivation). Anything else = signed out.
 */
export const getSession = cache(async (): Promise<SessionUser | null> => {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const claims = await verifySessionToken(token);
  if (!claims) return null;
  try {
    const [u] = await db
      .select({ id: users.id, name: users.name, email: users.email, role: users.role, isActive: users.isActive, sv: users.sessionVersion })
      .from(users)
      .where(eq(users.id, claims.userId))
      .limit(1);
    if (!u || !u.isActive || u.role !== claims.role || u.sv !== (claims.sv ?? 0)) return null;
    return { userId: u.id, name: u.name, email: u.email, role: u.role as Role, sv: u.sv };
  } catch {
    // Database unreachable: fail closed.
    return null;
  }
});

/** Returns the session or ends it (clears a stale cookie) and sends the user to sign in. */
export async function requireSession(): Promise<SessionUser> {
  const session = await getSession();
  if (!session) redirect(SESSION_EXPIRED_PATH);
  return session;
}

/** Admin-only pages. */
export async function requireAdmin(): Promise<SessionUser> {
  const session = await requireSession();
  if (!isAdmin(session.role)) redirect("/");
  return session;
}

async function deny(session: SessionUser | null, what: string, message: string): Promise<never> {
  await audit({ action: "access.denied", userId: session?.userId, email: session?.email, detail: `${what} (role: ${session?.role ?? "none"})` });
  throw new Error(message);
}

/** Throw for any account that may not write (demo / viewer / no session). Use at the top of mutating actions. */
export async function assertCanWrite(): Promise<SessionUser> {
  const session = await getSession();
  if (!session) throw new Error("Your session has ended. Please sign in again.");
  if (isDemo(session.role) || !canWrite(session.role)) {
    return deny(session, "write", "Demo accounts are read-only — saving is disabled.");
  }
  return session;
}

/** Writers other than the restricted Sales role (documents, CRM, purchasing…). */
export async function assertStaffWrite(what = "staff action"): Promise<SessionUser> {
  const session = await assertCanWrite();
  if (isSalesperson(session.role)) return deny(session, what, "Your role cannot make this change.");
  return session;
}

/** Company configuration and masters — Administrator only. */
export async function assertAdmin(what = "admin action"): Promise<SessionUser> {
  const session = await assertCanWrite();
  if (!isAdmin(session.role)) return deny(session, what, "Only an Administrator can make this change.");
  return session;
}

/** Bank, cash, payments, revenue share, payroll — Administrator or Accounts. */
export async function assertFinanceWrite(what = "finance action"): Promise<SessionUser> {
  const session = await assertCanWrite();
  if (!canSeeFinance(session.role)) return deny(session, what, "Only Admin or Accounts can make this change.");
  return session;
}

/** Throw unless the account may approve booking orders (Account Group Manager role). */
export async function assertCanApprove(): Promise<SessionUser> {
  const session = await getSession();
  if (!session) throw new Error("Your session has ended. Please sign in again.");
  if (!canApprove(session.role)) {
    return deny(session, "approve booking order", "Only an Account Group Manager can approve booking orders.");
  }
  return session;
}

/** New passwords must be at least this long. */
export const MIN_PASSWORD_LENGTH = 10;

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 12);
}
export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

/** Spend the same bcrypt time for unknown emails, so response time doesn't reveal which accounts exist. */
let dummyHash: Promise<string> | null = null;
export async function burnPasswordCheck(plain: string): Promise<void> {
  dummyHash ??= bcrypt.hash("not-a-real-password", 12);
  await bcrypt.compare(plain, await dummyHash);
}
