import { NextResponse } from "next/server";
import { z } from "zod";
import { serverError } from "@/lib/api-errors";
import { enforceRateLimit } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { parseJsonBody } from "@/lib/validation";

const deleteSchema = z.object({ confirm: z.literal("DELETE") });

/**
 * Permanently delete the caller's account and everything tied to it.
 *
 * Deleting the auth user cascades (ON DELETE CASCADE) to user_profiles,
 * company_profiles, jobs, job_applications and job_reports. Resume files live
 * in Storage, which doesn't cascade, so they're removed first.
 */
export async function DELETE(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const limited = await enforceRateLimit(supabase, "account:delete");
  if (limited) return limited;

  const parsed = await parseJsonBody(request, deleteSchema);
  if ("error" in parsed) {
    return NextResponse.json({ error: 'Type DELETE to confirm.' }, { status: 400 });
  }

  const admin = createAdminClient();
  if (!admin) {
    return serverError(
      "delete account",
      "SUPABASE_SERVICE_ROLE_KEY missing",
      "Account deletion is temporarily unavailable. Please try again later.",
      503
    );
  }

  const { data: files, error: listError } = await admin.storage
    .from("resumes")
    .list(user.id, { limit: 100 });
  if (listError) {
    return serverError("delete account: list resumes", listError, "Could not delete your account. Please try again.", 500);
  }
  if (files?.length) {
    const { error: removeError } = await admin.storage
      .from("resumes")
      .remove(files.map((file) => `${user.id}/${file.name}`));
    if (removeError) {
      return serverError("delete account: remove resumes", removeError, "Could not delete your account. Please try again.", 500);
    }
  }

  const { error: deleteError } = await admin.auth.admin.deleteUser(user.id);
  if (deleteError) {
    return serverError("delete account: delete user", deleteError, "Could not delete your account. Please try again.", 500);
  }

  // Clear the session cookies; the user no longer exists, so ignore errors.
  await supabase.auth.signOut().catch(() => {});

  return NextResponse.json({ success: true });
}
