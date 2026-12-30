import type { SupabaseClient } from "@supabase/supabase-js";

const MAX_RESUME_BYTES = 5 * 1024 * 1024;
const RESUME_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

/** Why this file can't be used as a resume, or null if it's fine. */
export function resumeFileProblem(file: { name: string; size: number }): string | null {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (!RESUME_TYPES[ext]) return "Please choose a PDF or Word file.";
  if (file.size > MAX_RESUME_BYTES) return "Your resume must be smaller than 5 MB.";
  return null;
}

/**
 * Upload to the user's own folder in the private bucket and return the storage
 * path (not a public URL); read access goes through short-lived signed URLs.
 */
export async function uploadResume(supabase: SupabaseClient, userId: string, file: File): Promise<string> {
  const problem = resumeFileProblem(file);
  if (problem) throw new Error(problem);

  const ext = file.name.split(".").pop()!.toLowerCase();
  const path = `${userId}/resume.${ext}`;
  const { error } = await supabase.storage
    .from("resumes")
    .upload(path, file, { upsert: true, contentType: RESUME_TYPES[ext] });
  if (error) {
    console.warn("Resume upload failed:", error.message);
    throw new Error("Your resume couldn't be uploaded. Please try again.");
  }
  return path;
}
