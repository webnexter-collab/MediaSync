"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard, FileText, ReceiptText, Truck, HandCoins, ShoppingCart,
  Banknote, Users, Building2, Package, Landmark, TrendingUp, TrendingDown,
  FileUser, FileBox, ShieldCheck, LogOut, Settings, X, Megaphone, Coins,
  Percent, ClipboardList, Tags, Contact, UserRound, Ruler,
  Globe, Factory, Network, Target, Table2, BarChart3, SlidersHorizontal, PieChart, Wallet, IdCard, ScrollText, type LucideIcon,
} from "lucide-react";
import { logout } from "@/actions/auth";
import { ThemeToggle } from "@/components/theme-toggle";
import type { Role } from "@/lib/session";

type Item = { href: string; label: string; icon: LucideIcon; financeOnly?: boolean };
type Group = { title: string; items: Item[]; adminOnly?: boolean };

// Minimal menu for the restricted Sales (salesperson) group (own data only).
const salespersonGroups: Group[] = [
  { title: "Overview", items: [{ href: "/", label: "Dashboard", icon: LayoutDashboard }] },
  { title: "Sales", items: [
    { href: "/booking-orders", label: "Booking Orders", icon: ClipboardList },
    { href: "/proforma-invoices", label: "Proforma Invoices", icon: FileText },
    { href: "/sales-targets", label: "My Targets", icon: Target },
  ]},
  { title: "Reports", items: [
    { href: "/reports/revenue-sales", label: "Target vs Sales", icon: BarChart3 },
  ]},
];

const groups: Group[] = [
  { title: "Overview", items: [
    { href: "/", label: "Dashboard", icon: LayoutDashboard },
    { href: "/tracker", label: "Tracker", icon: Table2 },
  ]},
  { title: "Bookings", items: [
    { href: "/booking-orders", label: "Booking Orders", icon: ClipboardList },
    { href: "/rate-cards", label: "Rate Cards", icon: Tags },
  ]},
  { title: "Sales", items: [
    { href: "/quotations", label: "Quotations", icon: FileText },
    { href: "/proforma-invoices", label: "Proforma Invoices", icon: FileText },
    { href: "/invoices", label: "Invoices", icon: ReceiptText },
    { href: "/delivery-notes", label: "Delivery Notes", icon: Truck },
    { href: "/receipts", label: "Receipts", icon: HandCoins },
    { href: "/salespeople", label: "Salespeople", icon: UserRound },
    { href: "/sales-targets", label: "Sales Targets", icon: Target },
  ]},
  { title: "Purchasing", items: [
    { href: "/purchase-orders", label: "Purchase Orders", icon: ShoppingCart },
    { href: "/payments", label: "Payments", icon: Banknote, financeOnly: true },
  ]},
  { title: "Finance", items: [
    { href: "/revenue-share", label: "Revenue Share", icon: PieChart, financeOnly: true },
    { href: "/expenses", label: "Expenses", icon: Wallet, financeOnly: true },
    { href: "/employees", label: "Payroll & Staff", icon: IdCard, financeOnly: true },
  ]},
  { title: "CRM", items: [
    { href: "/customers", label: "Accounts", icon: Users },
    { href: "/customers?type=advertiser", label: "Advertisers", icon: Contact },
    { href: "/customers?type=direct_client", label: "Clients", icon: UserRound },
    { href: "/suppliers", label: "Publishers", icon: Building2 },
    { href: "/agency-groups", label: "Agency Groups", icon: Network },
    { href: "/media-channels", label: "Assets", icon: Megaphone },
    { href: "/items", label: "Items", icon: Package },
    { href: "/bank-accounts", label: "Bank & Cash", icon: Landmark, financeOnly: true },
  ]},
  { title: "Reports", items: [
    { href: "/reports/revenue-monthly", label: "Revenue Reports", icon: BarChart3 },
    { href: "/reports/revenue-sales", label: "Sales vs Target", icon: Target },
    { href: "/reports/custom", label: "Custom Report", icon: SlidersHorizontal },
    { href: "/reports/aged-receivables", label: "Aged Receivables", icon: TrendingUp },
    { href: "/reports/aged-payables", label: "Aged Payables", icon: TrendingDown },
    { href: "/reports/customer-statement", label: "Customer Statement", icon: FileUser },
    { href: "/reports/supplier-statement", label: "Supplier Statement", icon: FileBox },
  ]},
  { title: "Administration", adminOnly: true, items: [
    { href: "/business-units", label: "Business Units", icon: Globe },
    { href: "/industries", label: "Industries", icon: Factory },
    { href: "/currencies", label: "Currencies & FX", icon: Coins },
    { href: "/tax-rules", label: "Tax Rules", icon: Percent },
    { href: "/uoms", label: "Units (UOM)", icon: Ruler },
    { href: "/admin/users", label: "Users", icon: ShieldCheck },
    { href: "/admin/audit-log", label: "Security Log", icon: ScrollText },
  ]},
];

const ROLE_LABEL: Record<string, string> = {
  admin: "Administrator", user: "User", demo: "Demo user",
  accountant: "Accounts", sales: "Sales", salesperson: "Sales", viewer: "Viewer",
};

export function Nav({
  role,
  userName,
  userEmail,
  onNavigate,
}: {
  role: Role;
  userName: string;
  userEmail: string;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const canFinance = role === "admin" || role === "accountant";
  const restrictedSales = role === "sales" || role === "salesperson";
  const source = restrictedSales ? salespersonGroups : groups;
  const visible = source
    .filter((g) => !g.adminOnly || role === "admin")
    .map((g) => ({ ...g, items: g.items.filter((it) => !it.financeOnly || canFinance) }))
    .filter((g) => g.items.length > 0);
  return (
    <aside className="relative flex h-screen w-68 shrink-0 flex-col overflow-hidden bg-[#0b0b0c] text-white">
      {/* soft gold glow behind the logo */}
      <div className="pointer-events-none absolute -left-24 -top-24 h-64 w-64 rounded-full bg-[radial-gradient(circle,rgba(184,149,92,0.28),transparent_65%)] blur-2xl" />
      <div className="relative flex items-start gap-2 px-6 pb-5 pt-7">
        <Link href="/" onClick={onNavigate} className="flex-1">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/mindset-logo-white.png" alt="Mindset Media" className="h-9 w-auto" />
          <div className="mt-2 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.28em] text-[#d6b77d]">
            <span className="h-px w-5 bg-[#d6b77d]/60" /> MediaSync
          </div>
        </Link>
        {onNavigate && (
          <button onClick={onNavigate} aria-label="Close menu" className="rounded-md p-1 text-white/60 hover:bg-white/10 hover:text-white lg:hidden">
            <X size={18} />
          </button>
        )}
      </div>
      <nav className="relative flex-1 space-y-6 overflow-y-auto px-3 pb-4 pt-2 [scrollbar-color:rgba(255,255,255,0.15)_transparent]">
        {visible.map((g) => (
          <div key={g.title}>
            <div className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-white/35">{g.title}</div>
            <ul className="space-y-0.5">
              {g.items.map((it) => {
                const active = it.href === "/" ? pathname === "/" : !it.href.includes("?") && pathname.startsWith(it.href);
                const Icon = it.icon;
                return (
                  <li key={it.href}>
                    <Link href={it.href} onClick={onNavigate}
                      className={`group relative flex items-center gap-3 rounded-lg px-3 py-2 text-[13.5px] transition-all ${active ? "bg-white/[0.08] font-semibold text-white" : "text-white/65 hover:bg-white/[0.05] hover:text-white"}`}>
                      {active && <span className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-gradient-to-b from-[#e2c48e] to-[#9a7741]" />}
                      <Icon size={16} className={active ? "text-[#d6b77d]" : "text-white/40 transition-colors group-hover:text-white/80"} />
                      <span>{it.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
      <div className="relative border-t border-white/10 px-4 py-4">
        <div className="mb-3 flex items-center gap-3 px-1">
          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#e2c48e] to-[#9a7741] text-sm font-semibold text-[#0b0b0c]">
            {(userName || userEmail).slice(0, 1).toUpperCase()}
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-medium text-white">{userName || userEmail}</div>
            <div className="truncate text-[11px] text-white/45">{ROLE_LABEL[role] ?? role}</div>
          </div>
        </div>
        <div className="grid grid-cols-3 gap-1">
          <Link href="/account" onClick={onNavigate} title="My account" className="flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs text-white/65 transition-colors hover:bg-white/[0.07] hover:text-white">
            <Settings size={14} /> Account
          </Link>
          <ThemeToggle className="flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs text-white/65 transition-colors hover:bg-white/[0.07] hover:text-white" showLabel={false} />
          <form action={logout}>
            <button title="Sign out" className="flex w-full items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs text-white/65 transition-colors hover:bg-white/[0.07] hover:text-white">
              <LogOut size={14} /> Exit
            </button>
          </form>
        </div>
      </div>
    </aside>
  );
}
