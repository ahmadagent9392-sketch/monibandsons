"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  BRANCH_RULE_HINT,
  ROLE_LABELS,
  STAFF_ROLES,
  type StaffFormState,
  type StaffRoleValue,
} from "@/lib/staff/schema";

type BranchOption = { id: string; name: string; kind: string; is_active: boolean };

type Props = {
  action: (prev: StaffFormState, formData: FormData) => Promise<StaffFormState>;
  submitLabel: string;
  branches: BranchOption[];
  // Present when editing. Email is shown but cannot be changed here.
  staff?: {
    userId: string;
    fullName: string;
    email: string;
    role: StaffRoleValue;
    branchIds: string[];
  };
  // Editing yourself: your own role is locked so the system keeps an owner.
  isSelf?: boolean;
};

export function StaffForm({ action, submitLabel, branches, staff, isSelf }: Props) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const [role, setRole] = useState<StaffRoleValue>(staff?.role ?? "cashier");
  const fieldError = (name: string) => state?.fieldErrors?.[name]?.[0];
  const editing = Boolean(staff);

  return (
    <form action={formAction} className="max-w-md space-y-4">
      {staff && <input type="hidden" name="userId" value={staff.userId} />}

      {editing ? (
        <div className="space-y-2">
          <Label>Email</Label>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">{staff?.email}</p>
        </div>
      ) : (
        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <Input id="email" name="email" type="email" autoComplete="off" required />
          {fieldError("email") && <p className="text-sm text-red-600">{fieldError("email")}</p>}
        </div>
      )}

      <div className="space-y-2">
        <Label htmlFor="fullName">Full name</Label>
        <Input id="fullName" name="fullName" defaultValue={staff?.fullName} required maxLength={100} />
        {fieldError("fullName") && <p className="text-sm text-red-600">{fieldError("fullName")}</p>}
      </div>

      {!editing && (
        <div className="space-y-2">
          <Label htmlFor="password">Initial password</Label>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            maxLength={72}
          />
          <p className="text-xs text-zinc-500">
            At least 8 characters. Share it with the staff member yourself.
          </p>
          {fieldError("password") && <p className="text-sm text-red-600">{fieldError("password")}</p>}
        </div>
      )}

      <div className="space-y-2">
        <Label htmlFor="role">Role</Label>
        {isSelf && <input type="hidden" name="role" value={staff?.role} />}
        <select
          id="role"
          name={isSelf ? undefined : "role"}
          value={role}
          onChange={(e) => setRole(e.target.value as StaffRoleValue)}
          disabled={isSelf}
          className="h-9 w-full rounded-md border bg-transparent px-3 text-sm"
        >
          {STAFF_ROLES.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABELS[r]}
            </option>
          ))}
        </select>
        {isSelf && <p className="text-xs text-zinc-500">You cannot change your own role.</p>}
        {fieldError("role") && <p className="text-sm text-red-600">{fieldError("role")}</p>}
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Branches</legend>
        <p className="text-xs text-zinc-500">{BRANCH_RULE_HINT[role]}</p>
        {branches.length === 0 && <p className="text-sm text-zinc-500">No branches yet.</p>}
        {branches.map((b) => (
          <label key={b.id} className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              name="branchIds"
              value={b.id}
              defaultChecked={staff?.branchIds.includes(b.id)}
            />
            <span>
              {b.name} <span className="text-zinc-500">({b.kind})</span>
              {!b.is_active && <span className="text-zinc-500"> · deactivated</span>}
            </span>
          </label>
        ))}
        {fieldError("branchIds") && <p className="text-sm text-red-600">{fieldError("branchIds")}</p>}
      </fieldset>

      {state?.error && (
        <p role="alert" className="text-sm text-red-600">
          {state.error}
        </p>
      )}

      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : submitLabel}
        </Button>
        <Link href="/admin/staff" className={buttonVariants({ variant: "outline" })}>
          Cancel
        </Link>
      </div>
    </form>
  );
}
