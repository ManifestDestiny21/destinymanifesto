import { PageHeader } from "@/components/page-header";
import { TemplateTool } from "@/components/template-tool";
import { Card } from "@/components/ui/card";

export default function ResumePage() {
  return (
    <div>
      <PageHeader
        title="Resume bullets"
        subtitle="Turn your own notes into a clean bullet list."
      />
      <TemplateTool
        kind="resume"
        title="What did you do in this job or program?"
        description="Write one thing per line. We only tidy up what you write and never add anything."
        placeholder={"sorted and loaded packages\nchecked orders before they shipped\ntrained new hires"}
        buttonLabel="Make bullets"
        tip="Where it's true, add a number, such as how many people, orders or hours."
      />
      <Card className="mt-4">
        <h2 className="font-semibold">Writing strong bullets</h2>
        <ul className="mt-2 list-inside list-disc space-y-1 text-sm text-[#7a7974]">
          <li>Start with an action word: loaded, cooked, repaired, cleaned, trained.</li>
          <li>Work you did inside, in a program, or as a volunteer counts.</li>
          <li>Only include what you could explain in an interview.</li>
        </ul>
      </Card>
    </div>
  );
}
