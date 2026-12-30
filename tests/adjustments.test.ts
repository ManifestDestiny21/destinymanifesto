import { beforeEach, describe, expect, it, vi } from "vitest";

const { createClient } = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => null }));

import { GET as authCallback } from "@/app/auth/callback/route";
import { loadThread } from "@/lib/messaging/load";
import { readPendingSignup, savePendingSignup } from "@/lib/pending-signup";
import { resumeFileProblem } from "@/lib/resume-upload";
import { buildDatabaseProfileUpdate, buildOnboardingPayload, fillBlankProfileFields, normalizeOnboardingProfile, withSignupDetails } from "@/lib/user-profile";
import { userProfilePatchSchema } from "@/lib/validation";
import { fillTemplate } from "@/lib/writing-templates";

describe("auth callback", () => {
  const visit = async (query: string, user: unknown = null) => {
    createClient.mockResolvedValue({
      auth: { exchangeCodeForSession: async () => ({ data: { user } }) },
    });
    const res = await authCallback(new Request(`https://app.test/auth/callback?${query}`));
    return res.headers.get("location");
  };
  const seeker = { app_metadata: { role: "job_seeker" } };

  it("continues to the requested page when the link works", async () => {
    expect(await visit("code=ok&next=%2Freset-password", seeker)).toBe("/reset-password");
    expect(await visit("code=ok&next=%2Fonboarding", seeker)).toBe("/onboarding");
  });
  it("offers a new reset link when the link is expired", async () => {
    expect(await visit("error=access_denied&next=%2Freset-password")).toBe("/forgot-password?expired=1");
  });
  it("sends a failed confirmation to the right sign-in page", async () => {
    expect(await visit("code=bad&next=%2Fonboarding")).toBe("/login?role=job-seeker&notice=link");
    expect(await visit("code=bad&next=%2Fprofile")).toBe("/login?notice=link");
  });
  it("never redirects to another site", async () => {
    expect(await visit("code=ok&next=%2F%2Fevil.test", seeker)).toBe("/dashboard");
  });
});

describe("signup details waiting for confirmation", () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
        removeItem: (k: string) => store.delete(k),
      },
    });
  });

  it("are only readable for the same user, for one day", () => {
    savePendingSignup("a", { first_name: "Sam" }, 0);
    expect(readPendingSignup("b", 1)).toBeNull();
    expect(readPendingSignup("a", 1)).toEqual({ first_name: "Sam" });
    expect(readPendingSignup("a", 25 * 60 * 60 * 1000)).toBeNull();
    expect(readPendingSignup("a", 1)).toBeNull();
  });
});

describe("profile updates", () => {
  const row = { city: "Austin", state: "TX", preferred_name: "Sam", onboarding_data: { city: "Austin" }, onboarding_completed: true };
  const save = (body: unknown) =>
    normalizeOnboardingProfile({ ...row, ...buildDatabaseProfileUpdate(row, userProfilePatchSchema.parse(body) as never) });

  it("changes a city that was set at signup", () => {
    expect(save({ city: "Dallas" }).city).toBe("Dallas");
  });
  it("clears a field when asked, and leaves the others alone", () => {
    const saved = save({ city: "" });
    expect(saved.city).toBeNull();
    expect(saved.state).toBe("TX");
  });
  it("saving a resume changes nothing else", () => {
    expect(save({ resume_url: "u/resume.pdf" })).toMatchObject({ city: "Austin", state: "TX", preferred_name: "Sam", resume_url: "u/resume.pdf", onboarding_completed: true });
  });
});

describe("signup details that arrive after onboarding has started", () => {
  const details = {
    first_name: "Sam", city: "Austin", state: null, resume_url: null, contact_consent: true, phone_visible_to_employers: false,
  };

  it("fill in a new profile", () => {
    const blank = { first_name: null, city: null, contact_consent: false, onboarding_data: { onboarding_step: 0 } };
    expect(fillBlankProfileFields(blank, details)).toEqual({ first_name: "Sam", city: "Austin", contact_consent: true });
  });
  it("never replace or blank out what was entered since", () => {
    const started = {
      first_name: null, city: null, state: "TX", resume_url: "u/resume.pdf", onboarding_data: { onboarding_step: 6, city: "Dallas" },
    };
    expect(fillBlankProfileFields(started, details)).toEqual({ first_name: "Sam", contact_consent: true });
  });
  it("aren't erased by onboarding when the save finished after a timeout", () => {
    // What the page loaded, before the slow save landed in the database.
    const loaded = normalizeOnboardingProfile({ user_id: "u", first_name: null, city: null, onboarding_data: {} });
    const shown = withSignupDetails(loaded, details);
    const payload = buildOnboardingPayload({
      step: 1, preferredName: shown.first_name ?? "", city: shown.city ?? "", state: "", zip: "", radius: "", stepValues: {},
    });
    const saved = { user_id: "u", first_name: "Sam", city: "Austin", onboarding_data: {} };
    expect(buildDatabaseProfileUpdate(saved, payload)).toMatchObject({ city: "Austin" });
  });
});

it("accepts only PDF and Word resumes under 5 MB", () => {
  expect(resumeFileProblem({ name: "cv.PDF", size: 10 })).toBeNull();
  expect(resumeFileProblem({ name: "cv.exe", size: 10 })).toMatch(/PDF or Word/);
  expect(resumeFileProblem({ name: "cv.pdf", size: 6 * 1024 * 1024 })).toMatch(/5 MB/);
});

describe("writing templates", () => {
  it("turns notes into bullets without adding anything", () => {
    expect(fillTemplate("resume", "- sorted packages\ntrained new hires.\n\nshipped 2.5 tons a day")).toBe(
      "• Sorted packages\n• Trained new hires\n• Shipped 2.5 tons a day"
    );
  });
  it("puts the person's words in the letter and plan", () => {
    expect(fillTemplate("cover-letter", "I cook.")).toContain("\nI cook.\n");
    expect(fillTemplate("weekly-plan", "Apply to 3 jobs")).toContain("My goal this week: Apply to 3 jobs");
    expect(fillTemplate("resume", "  ")).toBe("");
  });
});

it("keeps the newest messages of a very long conversation, in order", async () => {
  const all = Array.from({ length: 600 }, (_, i) => ({ id: `m${i}`, created_at: new Date(i * 1000).toISOString() }));
  const supabase = {
    from(table: string) {
      let rows: unknown[] = table === "messages" ? all : [];
      const q: Record<string, unknown> = {
        select: () => q, eq: () => q, in: () => q,
        order: (_: string, { ascending }: { ascending: boolean }) => { if (!ascending) rows = [...rows].reverse(); return q; },
        limit: (n: number) => { rows = rows.slice(0, n); return q; },
        maybeSingle: async () => ({ data: { id: "c", employer_id: "e", seeker_id: "s", job_id: "j", application_id: "a" } }),
        then: (resolve: (v: unknown) => void) => resolve({ data: rows, error: null }),
      };
      return q;
    },
  };
  const thread = await loadThread(supabase as never, "s", "c");
  expect(thread?.messages).toHaveLength(500);
  expect(thread?.messages[0].id).toBe("m100");
  expect(thread?.messages.at(-1)?.id).toBe("m599");
});
