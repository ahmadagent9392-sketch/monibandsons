import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { StaffRole } from "@/lib/auth/permissions";
import { formatBadge } from "@/lib/orders/board";
import { ordersNavLabel } from "@/lib/orders/new-orders";
import { signOut } from "@/app/(admin)/admin/login/actions";
import { navGroupsFor } from "./nav-items";
import { NavLink } from "./nav-link";

export function BrandMark() {
  return (
    <div className="flex items-center gap-2.5">
      <span
        aria-hidden="true"
        className="grid size-8 place-items-center rounded-lg bg-sidebar-primary text-sm font-bold text-sidebar-primary-foreground"
      >
        M
      </span>
      <span className="leading-tight">
        <span className="block text-sm font-semibold">Munzir and Sons</span>
        <span className="block text-xs opacity-60">Staff</span>
      </span>
    </div>
  );
}

// The menu body: grouped sections, then the signed-in person and Sign out. Rendered
// once in the desktop sidebar and once inside the phone drawer. Which sections show
// comes only from sectionsFor() through navGroupsFor().
export function SidebarContent({
  fullName,
  role,
  pending,
}: {
  fullName: string;
  role: StaffRole;
  /** Pending orders this person can see, or null when they have no orders section. */
  pending: number | null;
}) {
  const badge = pending === null ? null : formatBadge(pending);

  return (
    <>
      <nav aria-label="Staff sections" className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {navGroupsFor(role).map((group) => (
          <div key={group.label}>
            <p className="mb-1 px-3 text-[0.7rem] font-semibold tracking-wider text-sidebar-foreground/50 uppercase">
              {group.label}
            </p>
            <div className="space-y-0.5">
              {group.items.map((item) => (
                <NavLink
                  key={item.key}
                  sectionKey={item.key}
                  href={item.href}
                  label={item.label}
                  badge={item.key === "orders" ? badge : null}
                  ariaLabel={item.key === "orders" ? ordersNavLabel(item.label, pending) : undefined}
                />
              ))}
            </div>
          </div>
        ))}
      </nav>
      <div className="border-t border-sidebar-border p-3">
        <p className="truncate px-2 text-sm font-medium">{fullName}</p>
        <p className="mb-2 px-2 text-xs capitalize opacity-60">{role.replace("_", " ")}</p>
        <form action={signOut}>
          <Button
            type="submit"
            variant="ghost"
            size="sm"
            className="w-full justify-start text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
          >
            <LogOut aria-hidden="true" />
            Sign out
          </Button>
        </form>
      </div>
    </>
  );
}
