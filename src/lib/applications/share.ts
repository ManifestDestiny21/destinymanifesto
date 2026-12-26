import type { UserProfile } from "@/lib/types";

export type ShareChoices = { resume: boolean; phone: boolean; about: boolean };

export type SharedApplicantFields = {
  shared_name: string | null;
  shared_location: string | null;
  shared_about: string | null;
  shared_phone: string | null;
  shared_resume_path: string | null;
};

/**
 * Build the snapshot an employer will see for this application. Name and city
 * are always included; resume, phone and "about me" only if the seeker ticked
 * them AND they exist on the profile. Nothing else from the profile is copied.
 */
export function buildSharedFields(
  profile: Pick<
    UserProfile,
    "user_id" | "first_name" | "last_name" | "preferred_name" | "city" | "state" | "about" | "phone" | "resume_url"
  > | null,
  choices: ShareChoices
): SharedApplicantFields {
  if (!profile) {
    return {
      shared_name: null,
      shared_location: null,
      shared_about: null,
      shared_phone: null,
      shared_resume_path: null,
    };
  }

  const fullName = [profile.first_name, profile.last_name].filter(Boolean).join(" ").trim();
  const name = fullName || profile.preferred_name?.trim() || null;
  const location = [profile.city, profile.state].filter(Boolean).join(", ") || null;

  // Only a resume stored in the seeker's own private folder can be shared.
  const resumePath =
    profile.resume_url && new RegExp(`^${profile.user_id}/resume\\.(pdf|docx?)$`).test(profile.resume_url)
      ? profile.resume_url
      : null;

  return {
    shared_name: name,
    shared_location: location,
    shared_about: choices.about ? profile.about?.trim() || null : null,
    shared_phone: choices.phone ? profile.phone?.trim() || null : null,
    shared_resume_path: choices.resume ? resumePath : null,
  };
}
