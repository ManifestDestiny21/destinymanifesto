import { PageHeader } from "@/components/page-header";
import { TemplateTool } from "@/components/template-tool";

export default function CoverLettersPage() {
  return (
    <div>
      <PageHeader
        title="Cover letter template"
        subtitle="Put your own words into a simple, respectful letter."
      />
      <TemplateTool
        kind="cover-letter"
        title="Why are you a good fit for this job?"
        description="Write 2–4 sentences about your experience and why you want the job."
        placeholder="I have two years of kitchen experience and I'm looking for steady work close to home."
        buttonLabel="Put it in a letter"
        tip="Replace everything in [brackets] before you send it."
      />
    </div>
  );
}
