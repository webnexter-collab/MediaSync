import "server-only";
import { and, eq, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { bookingOrders, documents, salespeople } from "@/db/schema";
import { isSalesperson, type SessionUser } from "@/lib/session";
import { audit } from "@/lib/audit";

const COMPANY_ID = 1;

/**
 * Resolve the salesperson record for a login by matching email (per the
 * agreed "match by email" scoping). Returns null when there's no match.
 */
export async function salespersonIdForEmail(email: string | undefined, companyId = 1): Promise<number | null> {
  if (!email) return null;
  try {
    const [row] = await db
      .select({ id: salespeople.id })
      .from(salespeople)
      .where(and(eq(salespeople.companyId, companyId), sql`lower(${salespeople.email}) = ${email.toLowerCase()}`))
      .limit(1);
    return row?.id ?? null;
  } catch {
    return null;
  }
}

/**
 * Row filter for booking orders a Sales login may see: assigned to their salesperson
 * record or created by them. Undefined for every other role (no restriction).
 */
export async function bookingOrderScope(session: SessionUser | null): Promise<SQL | undefined> {
  if (!session || !isSalesperson(session.role)) return undefined;
  const own = await salespersonIdForEmail(session.email);
  return or(eq(bookingOrders.salespersonId, own ?? -1), eq(bookingOrders.createdBy, session.userId));
}

/** Row filter for proformas a Sales login may see: created by them, or raised from one of their booking orders. */
export async function proformaScope(session: SessionUser | null): Promise<SQL | undefined> {
  if (!session || !isSalesperson(session.role)) return undefined;
  const own = await salespersonIdForEmail(session.email);
  return or(
    eq(documents.createdBy, session.userId),
    sql`exists (select 1 from ${bookingOrders} bo where bo.company_id = ${COMPANY_ID} and bo.number = ${documents.reference}
      and (bo.salesperson_id = ${own ?? -1} or bo.created_by = ${session.userId}))`,
  );
}

/** May this login open / change this booking order? Logs a denial. */
export async function canAccessBookingOrder(session: SessionUser | null, boId: number): Promise<boolean> {
  if (!session) return false;
  const scope = await bookingOrderScope(session);
  if (!scope) return true;
  const [row] = await db
    .select({ id: bookingOrders.id })
    .from(bookingOrders)
    .where(and(eq(bookingOrders.id, boId), eq(bookingOrders.companyId, COMPANY_ID), scope))
    .limit(1);
  if (!row) await audit({ action: "access.denied", userId: session.userId, email: session.email, entity: "booking_order", entityId: boId, detail: "not own record" });
  return !!row;
}

/** May this login open / change this proforma? Logs a denial. */
export async function canAccessProforma(session: SessionUser | null, docId: number): Promise<boolean> {
  if (!session) return false;
  const scope = await proformaScope(session);
  if (!scope) return true;
  const [row] = await db
    .select({ id: documents.id })
    .from(documents)
    .where(and(eq(documents.id, docId), eq(documents.companyId, COMPANY_ID), scope))
    .limit(1);
  if (!row) await audit({ action: "access.denied", userId: session.userId, email: session.email, entity: "proforma", entityId: docId, detail: "not own record" });
  return !!row;
}
