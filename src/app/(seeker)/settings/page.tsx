import { PageHeader } from "@/components/page-header";
import { DeleteAccountSection } from "@/components/delete-account-section";
import { ResumeSection } from "@/components/resume-section";
import { SettingsForm } from "@/components/settings-form";
import { requireRole } from "@/lib/auth/guards";
import { bootstrapJobSeekerProfile } from "@/lib/user-profile-server";
import { normalizeOnboardingProfile } from "@/lib/user-profile";
import Link from "next/link";

export default async function SettingsPage() {
  const { supabase, user } = await requireRole("job_seeker");

  const { profile } = await bootstrapJobSeekerProfile(supabase, user.id);

  if (!profile) {
    return (
      <div>
        <PageHeader title="Settings" subtitle="You control what you share." />
        <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          We couldn&apos;t load your profile right now. Please wait a minute and{" "}
          <Link href="/settings" className="font-medium underline">
            try again
          </Link>
          .
        </p>
      </div>
    );
  }

  return (
    <div>
      <PageHeader title="Settings" subtitle="You control what you share." />
      <ResumeSection userId={user.id} hasResume={Boolean(profile.resume_url)} />
      <SettingsForm profile={normalizeOnboardingProfile(profile)} />
      <DeleteAccountSection role="job_seeker" />
    </div>
  );
}
