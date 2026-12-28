import Link from "next/link";
import { ForgotPasswordForm } from "@/components/forgot-password-form";

type Props = { searchParams: Promise<{ expired?: string }> };

export default async function ForgotPasswordPage({ searchParams }: Props) {
  const { expired } = await searchParams;
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col px-6 py-10">
      <Link href="/" className="mb-6 text-sm text-slate-600 hover:text-slate-900">
        ← Back to welcome
      </Link>
      {expired ? (
        <p role="alert" className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          That link didn&apos;t work. It may have expired, already been used, or been opened in a
          different browser. Request a new one below.
        </p>
      ) : null}
      <ForgotPasswordForm />
    </main>
  );
}
