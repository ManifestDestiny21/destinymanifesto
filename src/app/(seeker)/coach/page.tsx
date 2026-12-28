import { PageHeader } from "@/components/page-header";
import { TemplateTool } from "@/components/template-tool";

export default function WeeklyPlanPage() {
  return (
    <div>
      <PageHeader title="Weekly plan" subtitle="Pick one goal and break the week into small steps." />
      <TemplateTool
        kind="weekly-plan"
        title="What is your main goal this week?"
        description="Keep it to one goal you can finish by Friday."
        placeholder="Apply to three warehouse jobs"
        buttonLabel="Make my plan"
        tip="This is a starting point. Change the steps to fit your week."
      />
    </div>
  );
}
