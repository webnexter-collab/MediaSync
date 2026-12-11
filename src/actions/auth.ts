"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { verifyPassword, burnPasswordCheck, getSession } from "@/lib/auth";
import { audit, clientIp, loginLocked, LOGIN_WINDOW_MIN } from "@/lib/audit";
import { signSession, SESSION_COOKIE, cookieOptions, safeNextPath, type Role } from "@/lib/session";
import type { FormState } from "@/lib/validators";

const COMPANY_ID = 1;

export async function login(_prev: FormState, formData: FormData): Promise<FormState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const next = String(formData.get("next") ?? "/") || "/";

  if (!email || !password) return { ok: false, message: "Enter your email and password." };
  if (email.length > 160 || password.length > 200) return { ok: false, message: "Invalid email or password." };

  // Throttle guessing: too many recent failures for this email or address → temporary lock.
  const ip = await clientIp();
  if (await loginLocked(email, ip)) {
    await audit({ action: "login.locked", email });
    return { ok: false, message: `Too many failed attempts. Please wait ${LOGIN_WINDOW_MIN} minutes and try again.`, values: { email } };
  }

  const [user] = await db
    .select()
    .from(users)
    .where(and(eq(users.companyId, COMPANY_ID), eq(users.email, email)))
    .limit(1);

  const genericError: FormState = { ok: false, message: "Invalid email or password.", values: { email } };
  if (!user || !user.passwordHash || !user.isActive) {
    await burnPasswordCheck(password); // same response time as a real check
    await audit({ action: "login.failed", email, detail: !user ? "unknown email" : "inactive account" });
    return genericError;
  }

  const ok = await verifyPassword(password, user.passwordHash);
  if (!ok) {
    await audit({ action: "login.failed", userId: user.id, email, detail: "wrong password" });
    return genericError;
  }

  const token = await signSession({
    userId: user.id,
    name: user.name,
    email: user.email,
    role: user.role as Role,
    sv: user.sessionVersion,
  });
  const store = await cookies();
  store.set(SESSION_COOKIE, token, cookieOptions);
  await audit({ action: "login.success", userId: user.id, email });

  redirect(safeNextPath(next));
}

export async function logout() {
  const session = await getSession();
  if (session) await audit({ action: "logout", userId: session.userId, email: session.email });
  const store = await cookies();
  store.delete(SESSION_COOKIE);
  redirect("/login");
}
