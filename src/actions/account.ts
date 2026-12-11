"use server";

import { eq, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { db } from "@/db";
import { users } from "@/db/schema";
import { getSession, hashPassword, verifyPassword, MIN_PASSWORD_LENGTH } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { isDemo, signSession, SESSION_COOKIE, cookieOptions } from "@/lib/session";
import type { FormState } from "@/lib/validators";

export async function changePassword(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await getSession();
  if (!session) return { ok: false, message: "You must be signed in." };
  if (isDemo(session.role)) return { ok: false, message: "Demo accounts cannot change the password." };

  const current = String(formData.get("currentPassword") ?? "");
  const next = String(formData.get("newPassword") ?? "");
  const confirm = String(formData.get("confirmPassword") ?? "");

  if (next.length < MIN_PASSWORD_LENGTH) return { ok: false, message: `New password must be at least ${MIN_PASSWORD_LENGTH} characters.` };
  if (next !== confirm) return { ok: false, message: "New password and confirmation do not match." };

  const [user] = await db.select().from(users).where(eq(users.id, session.userId)).limit(1);
  if (!user || !user.passwordHash) return { ok: false, message: "Account not found." };

  const ok = await verifyPassword(current, user.passwordHash);
  if (!ok) {
    await audit({ action: "password.change_failed", userId: session.userId, email: session.email });
    return { ok: false, message: "Your current password is incorrect." };
  }

  // New password ends every other session for this account; this browser gets a fresh one.
  const [u] = await db
    .update(users)
    .set({ passwordHash: await hashPassword(next), sessionVersion: sql`${users.sessionVersion} + 1` })
    .where(eq(users.id, session.userId))
    .returning({ sv: users.sessionVersion });
  const token = await signSession({ userId: session.userId, name: session.name, email: session.email, role: session.role, sv: u.sv });
  (await cookies()).set(SESSION_COOKIE, token, cookieOptions);
  await audit({ action: "password.changed", userId: session.userId, email: session.email });
  return { ok: true, message: "Password updated. Other devices have been signed out." };
}
