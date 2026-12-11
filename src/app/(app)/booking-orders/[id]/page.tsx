import Link from "next/link";
import { canAccessBookingOrder } from "@/lib/scope";
import { isSalesperson } from "@/lib/session";
import { notFound } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { bookingOrders, bookingOrderLines, businessUnits, salespeople, industries, industryCategories } from "@/db/schema";
import { parseSchedule, scheduleSummary, specLabels } from "@/lib/schedule";
import { PageHeader, Card, Badge, LinkButton } from "@/components/ui";
import { formatFils } from "@/lib/money";
import {
  setBookingOrderStatus, convertBookingOrderToInvoice, convertBookingOrderToProforma,
  submitBookingOrderForApproval, approveBookingOrder, rejectBookingOrder,
} from "@/actions/booking-orders";
import { getSession } from "@/lib/auth";
import { canApprove } from "@/lib/session";

export const dynamic = "force-dynamic";

const COMPANY_ID = 1;
const MEDIA_LABEL: Record<string, string> = { print: "Print", digital: "Digital", radio: "Radio", tv: "TV", website: "Website", outdoor: "Outdoor" };
const STATUS_TONE: Record<string, "good" | "neutral" | "muted"> = {
  draft: "muted", pending_approval: "neutral", approved: "good", sent: "neutral", confirmed: "good", invoiced: "good", cancelled: "muted",
};
const STATUS_LABEL: Record<string, string> = {
  draft: "Draft", pending_approval: "Pending approval", approved: "Approved", sent: "Sent", confirmed: "Confirmed", invoiced: "Invoiced", cancelled: "Cancelled",
};

export default async function BookingOrderView({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const boId = Number(id);
  if (!Number.isInteger(boId)) notFound();
  if (!(await canAccessBookingOrder(await getSession(), boId))) notFound();

  const [bo] = await db.select().from(bookingOrders).where(and(eq(bookingOrders.id, boId), eq(bookingOrders.companyId, COMPANY_ID))).limit(1);
  if (!bo) notFound();
  const lines = await db.select().from(bookingOrderLines).where(eq(bookingOrderLines.bookingOrderId, boId)).orderBy(asc(bookingOrderLines.lineNo));
  const session = await getSession();
  const mayApprove = canApprove(session?.role);

  const [catRow] = bo.categoryId
    ? await db.select({ name: industryCategories.name }).from(industryCategories).where(eq(industryCategories.id, bo.categoryId)).limit(1)
    : [];
  const [buRow, spRow, indRow] = await Promise.all([
    bo.businessUnitId ? db.select({ name: businessUnits.name }).from(businessUnits).where(eq(businessUnits.id, bo.businessUnitId)).limit(1) : Promise.resolve([]),
    bo.salespersonId ? db.select({ name: salespeople.name }).from(salespeople).where(eq(salespeople.id, bo.salespersonId)).limit(1) : Promise.resolve([]),
    bo.industryId ? db.select({ name: industries.name }).from(industries).where(eq(industries.id, bo.industryId)).limit(1) : Promise.resolve([]),
  ]);
  const buName = buRow[0]?.name ?? null;
  const spName = spRow[0]?.name ?? null;
  const indName = indRow[0]?.name ?? null;

  const cur = (f: number) => `${bo.currency} ${formatFils(f, { withSymbol: false })}`;
  const period = bo.startDate || bo.endDate ? [bo.startDate, bo.endDate].filter(Boolean).join(" → ") : bo.periodNote;
  const parties: [string, string | null][] = [
    ["Business Unit", buName], ["Asset", bo.toName], ["Media", bo.medium],
    ["Agency", bo.agency], ["Client", bo.client], ["Salesperson", spName],
    ["Industry", indName], ["Category", catRow?.name ?? null], ["Campaign", bo.campaign],
    ["Client BO #", bo.clientBoRef], ["Revenue month", (bo.revenueMonth ?? "").slice(0, 7) || null], ["BO period", period ?? null],
    ["Region", bo.region], ["Sales Office", bo.salesOffice], ["Date BO received", bo.receiptDate],
  ];

  return (
    <div>
      <PageHeader
        title={bo.number}
        subtitle={`Media Booking Order · ${bo.issueDate}`}
        action={
          <div className="flex items-center gap-2">
            <a href={`/booking-orders/${bo.id}/pdf`} target="_blank" rel="noopener" className="inline-flex h-10 items-center rounded-lg border border-line-2 bg-surface px-4 text-sm font-medium text-fg hover:bg-bg">PDF</a>
            {bo.status === "draft" && <LinkButton href={`/booking-orders/${bo.id}/edit`}>Edit</LinkButton>}
          </div>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Badge tone={STATUS_TONE[bo.status] ?? "muted"}>{STATUS_LABEL[bo.status] ?? bo.status}</Badge>

        {bo.status === "draft" && (
          <form action={submitBookingOrderForApproval.bind(null, bo.id)}><button className="rounded-lg bg-ink px-3 py-1.5 text-xs font-medium text-white hover:bg-ink-2">Submit for approval</button></form>
        )}
        {bo.status === "pending_approval" && mayApprove && (
          <>
            <form action={approveBookingOrder.bind(null, bo.id)}><button className="rounded-lg bg-teal px-3 py-1.5 text-xs font-medium text-white hover:opacity-90">Approve</button></form>
            <form action={rejectBookingOrder.bind(null, bo.id)}><button className="rounded-lg border border-line-2 bg-surface px-3 py-1.5 text-xs font-medium text-danger hover:bg-danger/5">Reject</button></form>
          </>
        )}
        {bo.status === "pending_approval" && !mayApprove && (
          <span className="text-xs text-muted">Awaiting Account Group Manager approval.</span>
        )}
        {bo.status === "approved" && (
          <form action={setBookingOrderStatus.bind(null, bo.id, "sent")}><button className="rounded-lg border border-line-2 bg-surface px-3 py-1.5 text-xs font-medium hover:bg-bg">Mark sent</button></form>
        )}
        {(bo.status === "approved" || bo.status === "sent") && (
          <form action={setBookingOrderStatus.bind(null, bo.id, "confirmed")}><button className="rounded-lg bg-ink px-3 py-1.5 text-xs font-medium text-white hover:bg-ink-2">Confirm</button></form>
        )}
        {(bo.status === "approved" || bo.status === "sent" || bo.status === "confirmed") && (
          <form action={convertBookingOrderToProforma.bind(null, bo.id)}><button className="rounded-lg border border-teal/40 bg-surface px-3 py-1.5 text-xs font-medium text-teal-ink hover:bg-teal/5">Create Proforma</button></form>
        )}
        {(bo.status === "approved" || bo.status === "sent" || bo.status === "confirmed") && !isSalesperson(session?.role) && (
          <form action={convertBookingOrderToInvoice.bind(null, bo.id)}><button className="rounded-lg bg-teal px-3 py-1.5 text-xs font-medium text-white hover:opacity-90">Create Invoice</button></form>
        )}
        {bo.status !== "cancelled" && bo.status !== "invoiced" && (
          <form action={setBookingOrderStatus.bind(null, bo.id, "cancelled")}><button className="rounded-lg border border-line-2 bg-surface px-3 py-1.5 text-xs font-medium text-danger hover:bg-danger/5">Cancel</button></form>
        )}
        {bo.status === "invoiced" && (
          <Link href="/invoices" className="rounded-lg border border-line-2 bg-surface px-3 py-1.5 text-xs font-medium text-teal-ink hover:bg-bg">View invoices →</Link>
        )}
      </div>

      <Card>
        <div className="grid grid-cols-2 gap-x-6 gap-y-4 p-6 sm:grid-cols-3">
          {parties.map(([k, v]) => (
            <div key={k}><div className="text-[10px] uppercase tracking-wide text-muted">{k}</div><div className="mt-0.5 text-sm text-heading">{v || "—"}</div></div>
          ))}
          <div><div className="text-[10px] uppercase tracking-wide text-muted">Currency</div><div className="mt-0.5 text-sm text-heading">{bo.currency}</div></div>
          <div><div className="text-[10px] uppercase tracking-wide text-muted">Payment Terms</div><div className="mt-0.5 text-sm text-heading">{bo.paymentTerms || "—"}</div></div>
        </div>
      </Card>

      <div className="mt-4">
        <Card>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
                <th className="px-4 py-3 font-medium">#</th>
                <th className="px-4 py-3 font-medium">Platform</th>
                <th className="px-4 py-3 font-medium">Particulars / Branding</th>
                <th className="px-4 py-3 text-right font-medium">Qty</th>
                <th className="px-4 py-3 font-medium">UOM</th>
                <th className="px-4 py-3 text-right font-medium">Unit Gross</th>
                <th className="px-4 py-3 text-right font-medium">Disc%</th>
                <th className="px-4 py-3 text-right font-medium">Total Net</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l, i) => (
                <tr key={l.id} className="border-b border-line align-top last:border-0">
                  <td className="px-4 py-3 tnum text-muted">{String(i + 1).padStart(2, "0")}</td>
                  <td className="px-4 py-3"><div className="font-medium text-heading">{l.platform || "—"}</div><Badge tone="neutral">{MEDIA_LABEL[l.mediaType] ?? l.mediaType}</Badge></td>
                  <td className="px-4 py-3"><div className="font-medium text-heading">{l.particulars || "—"}</div>{l.brandingDetails && <div className="mt-1 max-w-md text-xs text-muted">{l.brandingDetails}</div>}{l.period && <div className="mt-1 text-xs text-muted">{l.period}</div>}{(() => {
                    const sch = parseSchedule(l.annexure, l.mediaType);
                    const lab = specLabels(l.mediaType);
                    const spec = [sch.segment && `${lab.segment}: ${sch.segment}`, sch.position && `${lab.position}: ${sch.position}`, sch.duration && `${lab.duration}: ${sch.duration}`].filter(Boolean).join(" · ");
                    const sum = scheduleSummary(sch);
                    return sum || spec ? <div className="mt-1 text-xs text-muted">Schedule — {[sum, spec].filter(Boolean).join(" · ")}</div> : null;
                  })()}</td>
                  <td className="px-4 py-3 text-right tnum">{Number(l.quantity)}</td>
                  <td className="px-4 py-3">{l.uom || "—"}</td>
                  <td className="px-4 py-3 text-right tnum">{formatFils(l.unitGrossFils, { withSymbol: false })}</td>
                  <td className="px-4 py-3 text-right tnum">{Number(l.discountPct) || "—"}</td>
                  <td className="px-4 py-3 text-right tnum">{formatFils(l.lineNetFils, { withSymbol: false })}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>

      <div className="mt-4 flex justify-end">
        <div className="w-full max-w-xs rounded-xl border border-line bg-surface p-5">
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between"><dt className="text-muted">Total Gross</dt><dd className="tnum">{cur(bo.totalGrossFils)}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Discount</dt><dd className="tnum">{bo.lineDiscountFils ? `− ${formatFils(bo.lineDiscountFils, { withSymbol: false })}` : "—"}</dd></div>
            {bo.agencyDiscountFils > 0 && <div className="flex justify-between"><dt className="text-muted">Agency discount</dt><dd className="tnum">− {formatFils(bo.agencyDiscountFils, { withSymbol: false })}</dd></div>}
            <div className="flex justify-between border-t border-line pt-2"><dt className="text-muted">Total Net</dt><dd className="tnum">{cur(bo.totalNetFils)}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">VAT ({Number(bo.vatRatePct)}%)</dt><dd className="tnum">{formatFils(bo.vatFils, { withSymbol: false })}</dd></div>
            <div className="mt-1 flex items-center justify-between rounded-lg bg-ink px-4 py-3 text-white"><dt className="text-xs uppercase tracking-wide text-white/70">Net (incl. VAT)</dt><dd className="font-display text-base font-semibold tnum">{cur(bo.grandTotalFils)}</dd></div>
            {(bo.totalCostFils > 0 || bo.marginFils !== bo.totalNetFils) && (
              <div className="mt-3 rounded-lg border border-dashed border-line-2 bg-bg/40 p-3">
                <div className="mb-1 text-[10px] uppercase tracking-wide text-muted">Internal — profitability</div>
                <div className="flex justify-between text-sm"><dt className="text-muted">Media cost</dt><dd className="tnum">{cur(bo.totalCostFils)}</dd></div>
                <div className="flex justify-between text-sm"><dt className="text-muted">Margin</dt><dd className={`tnum font-medium ${bo.marginFils < 0 ? "text-danger" : "text-teal-ink"}`}>{cur(bo.marginFils)}{bo.totalNetFils > 0 ? ` (${Math.round((bo.marginFils / bo.totalNetFils) * 100)}%)` : ""}</dd></div>
              </div>
            )}
          </dl>
        </div>
      </div>

      {bo.notes && <div className="mt-4 rounded-xl border border-line bg-surface p-5 text-sm"><div className="text-[10px] uppercase tracking-wide text-muted">Notes</div><p className="mt-1 text-heading">{bo.notes}</p></div>}
    </div>
  );
}
