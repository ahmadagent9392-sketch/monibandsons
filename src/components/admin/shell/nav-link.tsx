"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Boxes,
  ChartColumn,
  ClipboardList,
  Globe,
  LayoutDashboard,
  Mail,
  Package,
  ReceiptText,
  Store,
  Tags,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { SectionKey } from "@/lib/auth/permissions";
import { cn } from "@/lib/utils";
import { isActivePath } from "./nav-items";

const ICONS: Record<SectionKey, LucideIcon> = {
  dashboard: LayoutDashboard,
  pos: ReceiptText,
  orders: ClipboardList,
  stock: Boxes,
  reports: ChartColumn,
  products: Package,
  categories: Tags,
  branches: Store,
  staff: Users,
  inquiries: Mail,
  site: Globe,
};

// One sidebar / drawer link. The only client part of the menu: it needs the
// current path to mark the active section. `badge` is the new-orders count text
// and `ariaLabel` the accessible name that says it in words (012 P6).
export function NavLink({
  sectionKey,
  href,
  label,
  badge,
  ariaLabel,
}: {
  sectionKey: SectionKey;
  href: string;
  label: string;
  badge?: string | null;
  ariaLabel?: string;
}) {
  const active = isActivePath(usePathname(), href);
  const Icon = ICONS[sectionKey];

  return (
    <Link
      href={href}
      aria-label={ariaLabel}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
        active
          ? "bg-sidebar-primary text-sidebar-primary-foreground"
          : "text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
      )}
    >
      <Icon aria-hidden="true" className="size-4 shrink-0" />
      <span className="flex-1 truncate">{label}</span>
      {badge && (
        <span
          aria-hidden="true"
          data-testid="orders-badge"
          className="min-w-5 rounded-full bg-red-600 px-1.5 text-center text-xs font-medium text-white tabular-nums"
        >
          {badge}
        </span>
      )}
    </Link>
  );
}
