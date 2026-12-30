import Link from "next/link";
import { OnboardingFlow } from "@/components/onboarding-flow";
import { PendingSignup } from "@/components/pending-signup";
import { requireRole } from "@/lib/auth/guards";
import { bootstrapJobSeekerProfile } from "@/lib/user-profile-server";
import { normalizeOnboardingProfile } from "@/lib/user-profile";

function OnboardingSetupError() {
  return (
    <main className="mx-auto max-w-lg px-6 py-12">
      <h1 className="text-2xl font-semibold text-[#28251d]">Could not start onboarding</h1>
      <p className="mt-3 text-sm text-[#7a7974]">
        You&apos;re signed in, but we couldn&apos;t set up your profile just now. Nothing
        you&apos;ve entered has been lost. Please wait a minute and try again.
      </p>
      <div className="mt-6 flex gap-3">
        <Link
          href="/onboarding"
          className="rounded-xl bg-[#01696f] px-4 py-2 text-sm font-semibold text-white"
        >
          Try again
        </Link>
        <Link href="/dashboard" className="rounded-xl border px-4 py-2 text-sm font-medium">
          Back to dashboard
        </Link>
      </div>
    </main>
  );
}

export default async function OnboardingPage() {
  const { supabase, user } = await requireRole("job_seeker");

  const { profile } = await bootstrapJobSeekerProfile(supabase, user.id);

  if (!profile) {
    return <OnboardingSetupError />;
  }

  const normalized = normalizeOnboardingProfile(profile);
  // No name yet means the signup details may still be waiting on this device.
  return profile.first_name ? (
    <OnboardingFlow profile={normalized} />
  ) : (
    <PendingSignup profile={normalized} />
  );
}
