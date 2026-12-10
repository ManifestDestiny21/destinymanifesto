import Link from "next/link";
import { notFound } from "next/navigation";
import { ApplicantActions } from "@/components/applicant-actions";
import { requireRole } from "@/lib/auth/guards";
import { getCompanyProfile } from "@/lib/employer/company-profile";
import { isUuid } from "@/lib/validation";

export const dynamic = "force-dynamic";

type Applicant = {
  id: string;
  status: string;
  note: string | null;
  applied_at: string | null;
  shared_name: string | null;
  shared_location: string | null;
  shared_about: string | null;
  shared_phone: string | null;
  shared_resume_path: string | null;
};

export default async function ApplicantsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();

  const { supabase, user } = await requireRole("employer");

  const { data: job } = await supabase
    .from("jobs")
    .select("id, title, location")
    .eq("id", id)
    .eq("employer_id", user.id)
    .maybeSingle();
  if (!job) notFound();

  const [{ data: applications, error }, { data: conversations }, company] = await Promise.all([
    // RLS: employers only see real applications (not bookmarks) to their own jobs.
    supabase
      .from("job_applications")
      .select(
        "id, status, note, applied_at, shared_name, shared_location, shared_about, shared_phone, shared_resume_path"
      )
      .eq("job_id", job.id)
      .neq("status", "saved")
      .order("applied_at", { ascending: false })
      .limit(200),
    supabase.from("conversations").select("id, application_id").eq("job_id", job.id),
    getCompanyProfile(supabase, user.id),
  ]);

  if (error) {
    console.error("[applicants] load:", error.message);
  }

  const conversationByApplication = new Map(
    (conversations ?? []).map((c) => [c.application_id as string, c.id as string])
  );
  const canMessage = company?.approval_status === "approved";
  const applicants = (applications ?? []) as Applicant[];

  return (
    <main className="mx-auto min-h-screen max-w-4xl px-6 py-10">
      <Link href="/employer/dashboard" className="text-sm text-slate-500 hover:text-slate-800">
        ← Dashboard
      </Link>
      <h1 className="mt-2 text-2xl font-bold">Applicants · {job.title}</h1>
      <p className="text-slate-600">{job.location}</p>

      <p className="mt-4 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
        Applicants choose what to share with you. Please keep conversations on Destiny Manifesto,
        and never ask applicants for fees, bank details or Social Security numbers before a
        formal offer.
      </p>

      {!canMessage ? (
        <p className="mt-3 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900">
          Messaging applicants opens once your company is approved.
        </p>
      ) : null}

      {error ? (
        <p className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          Couldn&apos;t load applicants right now. Please try again.
        </p>
      ) : null}

      <div className="mt-6 space-y-3">
        {applicants.length === 0 && !error ? (
          <p className="rounded-xl bg-white p-6 text-slate-600 shadow-sm">No applicants yet.</p>
        ) : (
          applicants.map((a) => (
            <article key={a.id} className="rounded-xl bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="font-semibold">{a.shared_name ?? "Applicant"}</h2>
                  <p className="text-xs text-slate-500">
                    {[a.shared_location, a.applied_at ? `Applied ${new Date(a.applied_at).toLocaleDateString()}` : null]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
                <ApplicantActions
                  applicationId={a.id}
                  status={a.status}
                  conversationId={conversationByApplication.get(a.id) ?? null}
                  canMessage={canMessage}
                />
              </div>

              {a.note ? (
                <p className="mt-3 whitespace-pre-wrap text-sm">
                  <span className="text-xs font-medium uppercase text-slate-400">Note · </span>
                  {a.note}
                </p>
              ) : null}
              {a.shared_about ? (
                <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">
                  <span className="text-xs font-medium uppercase text-slate-400">About · </span>
                  {a.shared_about}
                </p>
              ) : null}

              <div className="mt-3 flex flex-wrap gap-4 text-sm">
                {a.shared_phone ? (
                  <a href={`tel:${a.shared_phone.replace(/[^\d+]/g, "")}`} className="text-blue-700 underline">
                    {a.shared_phone}
                  </a>
                ) : (
                  <span className="text-slate-400">Phone not shared</span>
                )}
                {a.shared_resume_path ? (
                  <a
                    href={`/api/employer/applications/${a.id}/resume`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-blue-700 underline"
                  >
                    View resume
                  </a>
                ) : (
                  <span className="text-slate-400">Resume not shared</span>
                )}
              </div>
            </article>
          ))
        )}
      </div>
    </main>
  );
}
