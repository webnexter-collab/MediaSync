"use server";

import { and, eq, ne, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { users } from "@/db/schema";
import { assertAdmin, hashPassword, MIN_PASSWORD_LENGTH } from "@/lib/auth";
import { audit } from "@/lib/audit";
import type { FormState } from "@/lib/validators";
import type { Role } from "@/lib/session";

const COMPANY_ID = 1;
const ALLOWED_ROLES: Role[] = ["admin", "accountant", "sales", "user", "demo"];

export async function createUser(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await assertAdmin("create user");

  const name = String(formData.get("name") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const role = String(formData.get("role") ?? "user") as Role;

  if (!name) return { ok: false, message: "Name is required." };
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { ok: false, message: "Enter a valid email." };
  if (password.length < MIN_PASSWORD_LENGTH) return { ok: false, message: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.` };
  if (!ALLOWED_ROLES.includes(role)) return { ok: false, message: "Invalid role." };

  const [existing] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.companyId, COMPANY_ID), eq(users.email, email)))
    .limit(1);
  if (existing) return { ok: false, message: "A user with that email already exists." };

  try {
    await db.insert(users).values({
      companyId: COMPANY_ID,
      email,
      name,
      passwordHash: await hashPassword(password),
      role,
      isActive: true,
    });
  } catch (e) {
    return { ok: false, message: `Could not create user: ${e instanceof Error ? e.message : "error"}` };
  }
  await audit({ action: "user.created", userId: admin.userId, email: admin.email, entity: "user", entityId: email, detail: `role ${role}` });
  revalidatePath("/admin/users");
  return { ok: true, message: `User ${email} created.` };
}

export async function updateUser(id: number, formData: FormData): Promise<void> {
  const admin = await assertAdmin("update user");

  const name = String(formData.get("name") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const role = String(formData.get("role") ?? "") as Role;
  const isActive = formData.get("isActive") === "on";
  const password = String(formData.get("password") ?? "");

  if (!name) return;
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return;
  if (!ALLOWED_ROLES.includes(role)) return;

  // Email must stay unique within the company (excluding this user).
  const [dup] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.companyId, COMPANY_ID), eq(users.email, email), ne(users.id, id)))
    .limit(1);
  if (dup) return;

  const [current] = await db.select({ role: users.role, isActive: users.isActive, email: users.email }).from(users).where(eq(users.id, id)).limit(1);

  // Never demote or deactivate the last active administrator.
  if (current?.role === "admin" && (role !== "admin" || !isActive)) {
    const [{ n }] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(users)
      .where(and(eq(users.companyId, COMPANY_ID), eq(users.role, "admin"), eq(users.isActive, true), ne(users.id, id)));
    if ((n ?? 0) === 0) return;
  }
  // Admins can't lock themselves out of their own account.
  if (id === admin.userId && (role !== "admin" || !isActive)) return;

  if (password && password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
  }
  const values: Partial<typeof users.$inferInsert> = { name, email, role, isActive };
  const passwordChanged = password.length >= MIN_PASSWORD_LENGTH;
  if (passwordChanged) values.passwordHash = await hashPassword(password);

  // A new password or a deactivation ends that user's existing sessions (role changes already do).
  const revoke = passwordChanged || (current?.isActive && !isActive);
  await db
    .update(users)
    .set(revoke ? { ...values, sessionVersion: sql`${users.sessionVersion} + 1` } : values)
    .where(and(eq(users.id, id), eq(users.companyId, COMPANY_ID)));

  const changes = [
    current && current.role !== role ? `role ${current.role} → ${role}` : null,
    current && current.isActive !== isActive ? (isActive ? "activated" : "deactivated") : null,
    current && current.email !== email ? `email ${current.email} → ${email}` : null,
    passwordChanged ? "password reset" : null,
  ].filter(Boolean).join(", ");
  await audit({ action: "user.updated", userId: admin.userId, email: admin.email, entity: "user", entityId: id, detail: changes || "details edited" });
  revalidatePath("/admin/users");
}

export async function deleteUser(id: number) {
  const admin = await assertAdmin("delete user");
  if (id === admin.userId) return; // never delete yourself

  // Don't remove the last active administrator.
  const [row] = await db.select({ role: users.role }).from(users).where(eq(users.id, id)).limit(1);
  if (row?.role === "admin") {
    const [{ n }] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(users)
      .where(and(eq(users.companyId, COMPANY_ID), eq(users.role, "admin"), eq(users.isActive, true), ne(users.id, id)));
    if ((n ?? 0) === 0) return; // would leave no admin
  }

  await db.delete(users).where(and(eq(users.id, id), eq(users.companyId, COMPANY_ID)));
  await audit({ action: "user.deleted", userId: admin.userId, email: admin.email, entity: "user", entityId: id });
  revalidatePath("/admin/users");
}
