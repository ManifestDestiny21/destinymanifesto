import { NextResponse } from "next/server";
import { serverError } from "@/lib/api-errors";
import { requireApiRole } from "@/lib/auth/api";
import { createAdminClient } from "@/lib/supabase/admin";
import { isUuid } from "@/lib/validation";

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * Open an applicant's resume, only if they chose to share it with this
 * application. Redirects to a signed link that expires in 60 seconds, so the
 * file is never publicly reachable and links can't be passed around.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) {
    return NextResponse.json({ error: "Not found" }, { status: 404, headers: NO_STORE });
  }

  const auth = await requireApiRole("employer");
  if ("error" in auth) return auth.error;
  const { supabase } = auth;

  // RLS: only applications to this employer's own jobs are visible.
  const { data: application, error } = await supabase
    .from("job_applications")
    .select("user_id, shared_resume_path")
    .eq("id", id)
    .maybeSingle();

  if (error) {
    return serverError("load applicant resume", error, "Could not open the resume.");
  }

  const path = application?.shared_resume_path;
  if (!application || !path || !new RegExp(`^${application.user_id}/resume\\.(pdf|docx?)$`).test(path)) {
    return NextResponse.json({ error: "Resume not shared" }, { status: 404, headers: NO_STORE });
  }

  const admin = createAdminClient();
  if (!admin) {
    return serverError("load applicant resume", "service role missing", "Could not open the resume.", 503);
  }

  const { data: signed, error: signError } = await admin.storage
    .from("resumes")
    .createSignedUrl(path, 60);

  if (signError || !signed?.signedUrl) {
    return serverError("sign resume url", signError, "Could not open the resume.", 404);
  }

  return NextResponse.redirect(signed.signedUrl, { status: 302, headers: NO_STORE });
}
