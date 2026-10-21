import { Suspense } from "react";
import { MobileNav } from "@/components/admin/shell/mobile-nav";
import { BrandMark, SidebarContent } from "@/components/admin/shell/sidebar";
import { canAccess } from "@/lib/auth/permissions";
import { requireStaff } from "@/lib/auth/staff";
import { countPendingOrders } from "@/lib/orders/new-orders";
import { createClient } from "@/lib/supabase/server";

// Guarded staff shell. The login page lives outside this route group.
// The guard here covers the first render; every page also calls requireStaff().
export default function StaffLayout({ children }: LayoutProps<"/admin">) {
  return (
    <Suspense fallback={<ShellSkeleton />}>
      <StaffShell>{children}</StaffShell>
    </Suspense>
  );
}

// Desktop (lg and up): fixed sidebar on the left. Phone and tablet: a top bar whose
// button opens the same menu as a drawer (UI-01 P2). Nothing of the shell prints.
async function StaffShell({ children }: { children: React.ReactNode }) {
  const staff = await requireStaff();
  // New-order badge (012 D2, P6): Pending orders this person can see, counted
  // with their own session. Only for roles that have the orders section.
  const pending = canAccess(staff.role, "orders") ? await countPendingOrders(await createClient()) : null;

  const menu = <SidebarContent fullName={staff.fullName} role={staff.role} pending={pending} />;

  return (
    <div className="admin-theme min-h-full flex-1 bg-background text-foreground lg:grid lg:grid-cols-[16rem_minmax(0,1fr)] print:block">
      <aside className="hidden lg:block print:hidden">
        <div className="sticky top-0 flex h-dvh flex-col bg-sidebar text-sidebar-foreground">
          <div className="border-b border-sidebar-border px-5 py-4">
            <BrandMark />
          </div>
          {menu}
        </div>
      </aside>

      <div className="flex min-w-0 flex-col *:min-w-0">
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b bg-background/95 px-4 py-3 backdrop-blur lg:hidden print:hidden">
          <MobileNav>
            <div className="border-b border-sidebar-border px-5 py-4">
              <BrandMark />
            </div>
            {menu}
          </MobileNav>
          <span className="text-sm font-semibold">Munzir and Sons · Staff</span>
        </header>
        {children}
      </div>
    </div>
  );
}

function ShellSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading"
      className="admin-theme min-h-full flex-1 bg-background lg:grid lg:grid-cols-[16rem_minmax(0,1fr)]"
    >
      <div className="hidden bg-sidebar lg:block" />
      <div className="space-y-4 p-4 lg:p-8">
        <div className="h-8 w-48 animate-pulse rounded-lg bg-muted" />
        <div className="h-4 w-72 animate-pulse rounded bg-muted" />
        <div className="h-40 animate-pulse rounded-xl bg-muted" />
      </div>
    </div>
  );
}
