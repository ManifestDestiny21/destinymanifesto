import { HelpLinks } from "@/components/help-links";
import { PageHeader } from "@/components/page-header";
import { requireRole } from "@/lib/auth/guards";
import { housingHelpForSeeker } from "@/lib/local-content";
import { getJobSeekerProfile } from "@/lib/user-profile-server";
import { normalizeOnboardingProfile, resolveSeekerLocation } from "@/lib/user-profile";

export default async function HousingPage() {
  const { supabase, user } = await requireRole("job_seeker");
  const profileRow = await getJobSeekerProfile(supabase, user.id);
  const profile = profileRow ? normalizeOnboardingProfile(profileRow) : null;
  const seekerLocation = resolveSeekerLocation(profile);

  return (
    <div>
      <PageHeader
        title="Housing resources"
        subtitle={`Official places to find housing help near ${seekerLocation.label}.`}
      />
      <HelpLinks links={housingHelpForSeeker(seekerLocation)} />
    </div>
  );
}
