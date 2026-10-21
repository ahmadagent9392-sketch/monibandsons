import Link from "next/link";
import { Suspense } from "react";
import { Button } from "@/components/ui/button";
import { canAccess, sectionsFor } from "@/lib/auth/permissions";
import { requireStaff } from "@/lib/auth/staff";
import { formatBadge } from "@/lib/orders/board";
import { countPendingOrders, ordersNavLabel } from "@/lib/orders/new-orders";
import { createClient } from "@/lib/supabase/server";
import { signOut } from "../login/actions";

// Guarded staff shell. The login page lives outside this route group.
// The guard here covers the first render; every page also calls requireStaff().
export default function StaffLayout({ children }: LayoutProps<"/admin">) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-zinc-500">Loading…</p>}>
      <StaffShell>{children}</StaffShell>
    </Suspense>
  );
}

async function StaffShell({ children }: { children: React.ReactNode }) {
  const staff = await requireStaff();
  // New-order badge (012 D2, P6): Pending orders this person can see, counted
  // with their own session. Only for roles that have the orders section.
  const pending = canAccess(staff.role, "orders") ? await countPendingOrders(await createClient()) : null;

  return (
    <div className="admin-theme flex min-h-full flex-1 flex-col bg-background text-foreground">
      <header className="flex items-center justify-between border-b px-4 py-3 print:hidden">
        <span className="font-semibold">Munzir and Sons · Staff</span>
        <div className="flex items-center gap-3 text-sm">
          <span>
            {staff.fullName}{" "}
            <span className="text-zinc-500">({staff.role.replace("_", " ")})</span>
          </span>
          <form action={signOut}>
            <Button type="submit" variant="outline" size="sm">
              Sign out
            </Button>
          </form>
        </div>
      </header>
      <nav
        aria-label="Staff sections"
        className="flex gap-4 border-b px-4 py-2 text-sm print:hidden"
      >
        {sectionsFor(staff.role).map((section) => (
          <Link
            key={section.key}
            href={section.href}
            aria-label={section.key === "orders" ? ordersNavLabel(section.label, pending) : undefined}
            className="hover:underline"
          >
            {section.label}
            {section.key === "orders" && pending !== null && formatBadge(pending) && (
              <span
                aria-hidden="true"
                data-testid="orders-badge"
                className="ml-1.5 inline-block min-w-5 rounded-full bg-red-600 px-1.5 text-center text-xs font-medium text-white tabular-nums"
              >
                {formatBadge(pending)}
              </span>
            )}
          </Link>
        ))}
      </nav>
      {children}
    </div>
  );
}
