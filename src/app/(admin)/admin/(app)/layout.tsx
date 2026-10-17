import { Suspense } from "react";
import { Button } from "@/components/ui/button";
import { requireStaff } from "@/lib/auth/staff";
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

  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="flex items-center justify-between border-b px-4 py-3">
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
      {children}
    </div>
  );
}
