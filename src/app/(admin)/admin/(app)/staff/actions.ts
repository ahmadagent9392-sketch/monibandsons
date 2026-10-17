"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireRole } from "@/lib/auth/staff";
import {
  createStaffSchema,
  setStaffActiveSchema,
  staffFormToObject,
  updateStaffSchema,
  type StaffFormState,
} from "@/lib/staff/schema";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const LIST_PATH = "/admin/staff";
const BAN_FOREVER = "876000h"; // ~100 years; "none" lifts the ban

// Every action re-checks the role itself: the UI hiding a button is not enough.
// The admin client (secret key, bypasses RLS) is used ONLY for Auth operations,
// and only after requireRole("owner") has passed. Profile and branch-link writes
// go through the session client, so RLS stays in force.

/** profile + branch links in one transaction (see the save_staff_rpc migration) */
async function saveStaff(args: {
  userId: string;
  fullName: string;
  role: string;
  branchIds: string[];
}) {
  const supabase = await createClient();
  return supabase.rpc("save_staff", {
    p_user_id: args.userId,
    p_full_name: args.fullName,
    p_role: args.role,
    p_branch_ids: args.branchIds,
  });
}

export async function createStaff(
  _prev: StaffFormState,
  formData: FormData,
): Promise<StaffFormState> {
  await requireRole("owner");

  const parsed = createStaffSchema.safeParse(staffFormToObject(formData));
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors };
  const { email, fullName, password, role, branchIds } = parsed.data;

  // D1: the owner sets the initial password; no invite email in this feature.
  const admin = createAdminClient();
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (createError || !created?.user) {
    if (createError?.code === "email_exists" || createError?.code === "user_already_exists") {
      return { fieldErrors: { email: ["A user with this email already exists."] } };
    }
    return { error: "Could not create the account. Please try again." };
  }
  const userId = created.user.id;

  const { error: saveError } = await saveStaff({ userId, fullName, role, branchIds });
  if (saveError) {
    // Roll back the login so a failed save never leaves a half-made account.
    // (Deleting the auth user cascades to any profile/branch rows.)
    const { error: rollbackError } = await admin.auth.admin.deleteUser(userId);
    return {
      error: rollbackError
        ? `Saving failed and the new login for ${email} could not be removed automatically. Remove it in the Supabase dashboard before retrying.`
        : "Could not save the staff member. Nothing was created.",
    };
  }

  revalidatePath(LIST_PATH);
  redirect(LIST_PATH);
}

export async function updateStaff(
  _prev: StaffFormState,
  formData: FormData,
): Promise<StaffFormState> {
  const me = await requireRole("owner");

  const parsed = updateStaffSchema.safeParse(staffFormToObject(formData));
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors };
  const { userId, fullName, role, branchIds } = parsed.data;

  // Technical safeguard (not a business rule): the system must never lose its
  // last owner, so an owner cannot demote themselves.
  if (userId === me.userId && role !== me.role) {
    return { fieldErrors: { role: ["You cannot change your own role."] } };
  }

  // The RPC upserts, so make sure we are editing an existing staff member.
  const supabase = await createClient();
  const { data: existing } = await supabase
    .from("staff_profiles")
    .select("user_id")
    .eq("user_id", userId)
    .maybeSingle();
  if (!existing) return { error: "Staff member not found." };

  const { error } = await saveStaff({ userId, fullName, role, branchIds });
  if (error) return { error: "Could not save the staff member. Please try again." };

  revalidatePath(LIST_PATH);
  redirect(LIST_PATH);
}

export async function setStaffActive(formData: FormData): Promise<void> {
  const me = await requireRole("owner");

  const parsed = setStaffActiveSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) throw new Error("Invalid request.");
  const { userId, active } = parsed.data;

  if (userId === me.userId && !active) throw new Error("You cannot deactivate yourself.");

  const admin = createAdminClient();
  const supabase = await createClient();

  // D5: deactivation = profile flag (RLS denies access immediately) + Auth ban
  // (stops new sign-ins and token refreshes). Each order below fails safe:
  // if the second step fails, the person is still locked out.
  const setFlag = async () => {
    const { data, error } = await supabase
      .from("staff_profiles")
      .update({ is_active: active })
      .eq("user_id", userId)
      .select("user_id");
    if (error || !data || data.length === 0) {
      throw new Error("Could not update the staff member.");
    }
  };
  const setBan = async () => {
    const { error } = await admin.auth.admin.updateUserById(userId, {
      ban_duration: active ? "none" : BAN_FOREVER,
    });
    if (error) throw new Error("Could not update the login.");
  };

  if (active) {
    await setBan();
    await setFlag();
  } else {
    await setFlag();
    await setBan();
  }

  revalidatePath(LIST_PATH);
}
