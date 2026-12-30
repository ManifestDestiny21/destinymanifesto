import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";

export default function SubscriptionPage() {
  return (
    <div>
      <PageHeader
        title="Subscription"
        subtitle="Launch offer and plans after your free period."
      />
      <div className="mb-6 rounded-2xl border border-[#b8860b]/40 bg-[#b8860b]/15 px-4 py-3 text-center">
        <p className="text-sm font-bold text-[#964219]">
          Launch offer: Free access for the first 3 months.
        </p>
      </div>
      <Card>
        <h2 className="font-semibold">After your free period</h2>
        <p className="mt-2 text-sm text-[#7a7974]">
          Continue with full access to jobs, career tools, and resources.
        </p>
        <p className="mt-4 text-3xl font-bold text-[#28251d]">
          $9.99<span className="text-base font-normal text-[#7a7974]">/month</span>
        </p>
        <ul className="mt-4 space-y-2 text-sm text-[#7a7974]">
          <li>• Unlimited job matches & saved applications</li>
          <li>• Resume, cover letter, and interview tools</li>
          <li>• Local resources & weekly planner</li>
          <li>• Messages with employers you applied to</li>
        </ul>
        <p className="mt-3 text-xs text-[#7a7974]">
          Paid plans aren&apos;t available yet, so there&apos;s nothing to sign up for or cancel.
        </p>
      </Card>
    </div>
  );
}
