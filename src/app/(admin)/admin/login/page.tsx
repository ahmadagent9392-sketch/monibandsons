import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getCurrentStaff } from "@/lib/auth/staff";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Staff sign in" };

export default function LoginPage({ searchParams }: PageProps<"/admin/login">) {
  return (
    <div className="admin-theme flex flex-1 flex-col bg-background text-foreground">
      <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-4 py-16">
        <div className="mb-6 flex flex-col items-center gap-3 text-center">
          <span
            aria-hidden="true"
            className="grid size-12 place-items-center rounded-2xl bg-primary text-xl font-bold text-primary-foreground shadow-md"
          >
            M
          </span>
          <p className="text-sm text-muted-foreground">Munzir and Sons · Staff</p>
        </div>
        <Card className="shadow-sm">
          <CardHeader>
            <CardTitle>Staff sign in</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Reads the session and query string, so it streams in a boundary. */}
            <Suspense fallback={null}>
              <LoginNotice searchParams={searchParams} />
            </Suspense>
            <LoginForm />
          </CardContent>
        </Card>
      </main>
    </div>
  );
}

async function LoginNotice({
  searchParams,
}: {
  searchParams: PageProps<"/admin/login">["searchParams"];
}) {
  // Already signed in as active staff: nothing to do here.
  if (await getCurrentStaff()) redirect("/admin");

  const { reason } = await searchParams;
  if (reason !== "no-access") return null;
  return (
    <p role="alert" className="rounded-md bg-amber-50 p-3 text-sm text-amber-900">
      This account has no active staff access. Sign in with a different account
      or ask the owner.
    </p>
  );
}
