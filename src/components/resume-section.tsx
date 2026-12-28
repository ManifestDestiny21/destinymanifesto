"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Card } from "@/components/ui/card";
import { uploadResume } from "@/lib/resume-upload";
import { createClient } from "@/lib/supabase/client";

export function ResumeSection({ userId, hasResume }: { userId: string; hasResume: boolean }) {
  const router = useRouter();
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleFile(event: React.ChangeEvent<HTMLInputElement>) {
    const input = event.target;
    const file = input.files?.[0];
    if (!file) return;
    setUploading(true);
    setMessage(null);
    setError(null);
    try {
      const path = await uploadResume(createClient(), userId, file);
      const res = await fetch("/api/user-profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resume_url: path }),
      });
      if (!res.ok) throw new Error("Your resume couldn't be saved. Please try again.");
      setMessage("Resume saved.");
      router.refresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Your resume couldn't be saved.");
    } finally {
      setUploading(false);
      input.value = "";
    }
  }

  return (
    <Card className="mb-4">
      <h2 className="font-semibold">Resume</h2>
      <p className="mt-2 text-sm text-[#7a7974]">
        {hasResume
          ? "You have a resume on file. Uploading a new one replaces it."
          : "Add a resume so you can include it when you apply."}{" "}
        It&apos;s private: an employer only sees it if you choose to share it with an application.
      </p>
      <label className="mt-3 block text-sm font-medium">
        {uploading ? "Uploading..." : "PDF or Word, up to 5 MB"}
        <input
          type="file"
          accept=".pdf,.doc,.docx"
          disabled={uploading}
          onChange={handleFile}
          className="mt-1 block w-full text-sm"
        />
      </label>
      {message ? <p role="status" className="mt-2 text-sm text-[#437a22]">{message}</p> : null}
      {error ? <p role="alert" className="mt-2 text-sm text-red-600">{error}</p> : null}
    </Card>
  );
}
