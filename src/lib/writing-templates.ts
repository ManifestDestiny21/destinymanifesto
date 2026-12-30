/**
 * Fill-in templates that only ever use the person's own words. They must never
 * add experience, numbers or skills the person didn't write: a made-up claim on
 * a resume can cost someone the job.
 */
export type TemplateKind = "resume" | "cover-letter" | "weekly-plan";

const sentence = (text: string) => {
  const trimmed = text.trim().replace(/[.;,\s]+$/, "");
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
};

/** One bullet per line or sentence the person wrote. */
function resumeBullets(input: string): string {
  return input
    .split(/\n|;|[.!?]\s+/)
    .map((line) => sentence(line.replace(/^\s*[•*-]\s*/, "")))
    .filter(Boolean)
    .map((line) => `• ${line}`)
    .join("\n");
}

function coverLetter(input: string): string {
  return `Dear Hiring Manager,

I am applying for the [job title] position at [company name].

${input.trim()}

I would welcome the chance to talk about how I can help your team. You can reach me at [phone or email].

Thank you for your time,
[Your name]`;
}

function weeklyPlan(input: string): string {
  return `My goal this week: ${input.trim()}

[ ] Monday: Write down the first small step toward this goal and do it
[ ] Tuesday: Find one job that fits and read the full listing
[ ] Wednesday: Apply, or finish what's missing from the application
[ ] Thursday: Practice two interview questions out loud
[ ] Friday: Check what got done and pick next week's goal`;
}

export function fillTemplate(kind: TemplateKind, input: string): string {
  if (!input.trim()) return "";
  if (kind === "resume") return resumeBullets(input);
  if (kind === "cover-letter") return coverLetter(input);
  return weeklyPlan(input);
}
