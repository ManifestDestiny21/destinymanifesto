import type { User } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildSharedFields } from "@/lib/applications/share";
import { detectScamSignals } from "@/lib/messaging/scam-signals";

// ---------------------------------------------------------------------------
// Scam detection
// ---------------------------------------------------------------------------

describe("detectScamSignals", () => {
  const scams: [string, string][] = [
    ["You need to pay a $50 training fee before your first shift", "asks_for_money"],
    ["There is a background check fee of $35", "asks_for_money"],
    ["You must send $40 before orientation", "asks_for_money"],
    ["Please buy three Apple cards and send me the codes", "gift_cards"],
    ["Send the gift card numbers to complete onboarding", "gift_cards"],
    ["Pay the deposit via Western Union", "payment_apps"],
    ["Send me $40 on Cash App for your uniform", "payment_apps"],
    ["We'll mail you a check, deposit it and send the rest back", "check_scam"],
    ["Reply with your Social Security number to start payroll", "personal_info"],
    ["What's your bank login so we can set up direct deposit?", "personal_info"],
    ["Give me the verification code we just texted you", "personal_info"],
    ["Let's continue this on Telegram", "off_platform"],
    ["Add me on WhatsApp for the interview", "off_platform"],
  ];
  for (const [text, signal] of scams) {
    it(`flags ${signal}: ${text}`, () => {
      expect(detectScamSignals(text)).toContain(signal);
    });
  }

  const ordinary = [
    "Can you come in for an interview Tuesday at 10am?",
    "The shift starts at 7. Wear closed-toe shoes.",
    "Pay is $17/hour, paid weekly by direct deposit.",
    "We provide uniforms and safety equipment at no cost.",
    "Bring a photo ID to your first day.",
    "Thanks for applying! We'd like to learn more about your forklift experience.",
    "You'll get paid every Friday. Starting pay is $16.50.",
    "Please send your availability for next week.",
  ];
  for (const text of ordinary) {
    it(`does not flag: ${text}`, () => {
      expect(detectScamSignals(text)).toEqual([]);
    });
  }
});

// ---------------------------------------------------------------------------
// What an employer sees
// ---------------------------------------------------------------------------

describe("buildSharedFields", () => {
  const profile = {
    user_id: "11111111-2222-4333-8444-555555555555",
    first_name: "Ana",
    last_name: "Ruiz",
    preferred_name: "Ana",
    city: "Nashville",
    state: "TN",
    about: "Forklift certified.",
    phone: "615-555-0100",
    resume_url: "11111111-2222-4333-8444-555555555555/resume.pdf",
  };

  it("always shares name and city, nothing else by default", () => {
    expect(buildSharedFields(profile, { resume: false, phone: false, about: false })).toEqual({
      shared_name: "Ana Ruiz",
      shared_location: "Nashville, TN",
      shared_about: null,
      shared_phone: null,
      shared_resume_path: null,
    });
  });

  it("shares only the ticked extras", () => {
    const shared = buildSharedFields(profile, { resume: true, phone: false, about: true });
    expect(shared.shared_resume_path).toBe(profile.resume_url);
    expect(shared.shared_about).toBe("Forklift certified.");
    expect(shared.shared_phone).toBeNull();
  });

  it("never shares a resume outside the seeker's own folder", () => {
    const shared = buildSharedFields(
      { ...profile, resume_url: "99999999-2222-4333-8444-555555555555/resume.pdf" },
      { resume: true, phone: true, about: true }
    );
    expect(shared.shared_resume_path).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// API rules
// ---------------------------------------------------------------------------

const { createClient, createAdminClient } = vi.hoisted(() => ({
  createClient: vi.fn(),
  createAdminClient: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient }));

import { POST as startConversation } from "@/app/api/conversations/route";
import { POST as sendMessage } from "@/app/api/conversations/[id]/messages/route";

const EMPLOYER = "aaaaaaaa-2222-4333-8444-555555555555";
const SEEKER = "bbbbbbbb-2222-4333-8444-555555555555";
const STRANGER = "cccccccc-2222-4333-8444-555555555555";
const APP_ID = "dddddddd-2222-4333-8444-555555555555";
const JOB_ID = "eeeeeeee-2222-4333-8444-555555555555";
const CONV_ID = "ffffffff-2222-4333-8444-555555555555";

type Rows = Record<string, unknown>;

/** Minimal chainable fake: every query on `table` resolves to `tables[table]`. */
function fakeDb(tables: Rows) {
  const inserts: { table: string; row: unknown }[] = [];
  const updates: { table: string; row: unknown }[] = [];
  const from = (table: string) => {
    const result = { data: tables[table] ?? null, error: null };
    const builder: Record<string, unknown> = {};
    for (const method of ["select", "eq", "neq", "in", "order", "limit", "is"]) {
      builder[method] = () => builder;
    }
    builder.insert = (row: unknown) => {
      inserts.push({ table, row });
      return builder;
    };
    builder.update = (row: unknown) => {
      updates.push({ table, row });
      return builder;
    };
    builder.maybeSingle = async () => result;
    builder.single = async () => result;
    builder.then = (resolve: (v: unknown) => unknown) => Promise.resolve(result).then(resolve);
    return builder;
  };
  return { from, inserts, updates };
}

function userClient(user: Partial<User> | null, tables: Rows = {}) {
  const db = fakeDb(tables);
  return {
    ...db,
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user } }) },
    rpc: vi.fn().mockResolvedValue({ data: true, error: null }),
  };
}

const asUser = (id: string, role: string) => ({ id, app_metadata: { role }, user_metadata: {} });

const jsonRequest = (body: unknown) =>
  new Request("http://localhost/api", { method: "POST", body: JSON.stringify(body) });

const params = (id: string) => ({ params: Promise.resolve({ id }) });

describe("POST /api/conversations", () => {
  beforeEach(() => vi.clearAllMocks());

  it("job seekers can't start conversations", async () => {
    createClient.mockResolvedValue(userClient(asUser(SEEKER, "job_seeker")));
    const res = await startConversation(jsonRequest({ application_id: APP_ID }));
    expect(res.status).toBe(403);
  });

  it("unapproved employers can't message applicants", async () => {
    createClient.mockResolvedValue(
      userClient(asUser(EMPLOYER, "employer"), {
        company_profiles: { user_id: EMPLOYER, company_name: "Acme", approval_status: "pending" },
      })
    );
    const admin = fakeDb({});
    createAdminClient.mockReturnValue(admin);
    const res = await startConversation(jsonRequest({ application_id: APP_ID }));
    expect(res.status).toBe(403);
    expect(admin.inserts).toHaveLength(0);
  });

  it("can't start a conversation from a saved bookmark", async () => {
    createClient.mockResolvedValue(
      userClient(asUser(EMPLOYER, "employer"), {
        company_profiles: { approval_status: "approved" },
        job_applications: { id: APP_ID, user_id: SEEKER, job_id: JOB_ID, status: "saved" },
      })
    );
    createAdminClient.mockReturnValue(fakeDb({}));
    const res = await startConversation(jsonRequest({ application_id: APP_ID }));
    expect(res.status).toBe(404);
  });

  it("can't start a conversation about a hidden listing", async () => {
    createClient.mockResolvedValue(
      userClient(asUser(EMPLOYER, "employer"), {
        company_profiles: { approval_status: "approved" },
        job_applications: { id: APP_ID, user_id: SEEKER, job_id: JOB_ID, status: "applied" },
        jobs: { hidden: true },
      })
    );
    const admin = fakeDb({});
    createAdminClient.mockReturnValue(admin);
    const res = await startConversation(jsonRequest({ application_id: APP_ID }));
    expect(res.status).toBe(403);
    expect(admin.inserts).toHaveLength(0);
  });

  it("approved employer starts a conversation with an applicant", async () => {
    createClient.mockResolvedValue(
      userClient(asUser(EMPLOYER, "employer"), {
        company_profiles: { approval_status: "approved" },
        job_applications: { id: APP_ID, user_id: SEEKER, job_id: JOB_ID, status: "applied" },
        jobs: { hidden: false },
      })
    );
    const admin = fakeDb({});
    // No existing conversation, then the insert returns the new id.
    let call = 0;
    const originalFrom = admin.from;
    admin.from = (table: string) => {
      const builder = originalFrom(table) as Record<string, unknown>;
      if (table === "conversations") {
        builder.maybeSingle = async () => ({ data: null, error: null });
        builder.single = async () => ({ data: { id: CONV_ID }, error: null, call: call++ });
      }
      return builder;
    };
    createAdminClient.mockReturnValue(admin);

    const res = await startConversation(jsonRequest({ application_id: APP_ID }));
    expect(res.status).toBe(201);
    expect(admin.inserts[0]).toEqual({
      table: "conversations",
      row: { application_id: APP_ID, job_id: JOB_ID, employer_id: EMPLOYER, seeker_id: SEEKER },
    });
  });
});

describe("POST /api/conversations/[id]/messages", () => {
  beforeEach(() => vi.clearAllMocks());

  const conversation = (overrides: Rows = {}) => ({
    id: CONV_ID,
    application_id: APP_ID,
    job_id: JOB_ID,
    employer_id: EMPLOYER,
    seeker_id: SEEKER,
    blocked_by_seeker: false,
    ...overrides,
  });

  it("non-participants get 404", async () => {
    createClient.mockResolvedValue(
      userClient(asUser(STRANGER, "job_seeker"), { conversations: conversation() })
    );
    const res = await sendMessage(jsonRequest({ body: "hi" }), params(CONV_ID));
    expect(res.status).toBe(404);
  });

  it("employer can't message a seeker who blocked them", async () => {
    createClient.mockResolvedValue(
      userClient(asUser(EMPLOYER, "employer"), {
        conversations: conversation({ blocked_by_seeker: true }),
        company_profiles: { approval_status: "approved" },
      })
    );
    const admin = fakeDb({});
    createAdminClient.mockReturnValue(admin);
    const res = await sendMessage(jsonRequest({ body: "hello?" }), params(CONV_ID));
    expect(res.status).toBe(403);
    expect(admin.inserts).toHaveLength(0);
  });

  it("employer whose approval was revoked can't send", async () => {
    createClient.mockResolvedValue(
      userClient(asUser(EMPLOYER, "employer"), {
        conversations: conversation(),
        company_profiles: { approval_status: "rejected" },
      })
    );
    const admin = fakeDb({});
    createAdminClient.mockReturnValue(admin);
    const res = await sendMessage(jsonRequest({ body: "hi" }), params(CONV_ID));
    expect(res.status).toBe(403);
    expect(admin.inserts).toHaveLength(0);
  });

  it("employer can't keep messaging about a hidden (reported) listing", async () => {
    createClient.mockResolvedValue(
      userClient(asUser(EMPLOYER, "employer"), {
        conversations: conversation(),
        company_profiles: { approval_status: "approved" },
        jobs: { hidden: true },
      })
    );
    const admin = fakeDb({});
    createAdminClient.mockReturnValue(admin);
    const res = await sendMessage(jsonRequest({ body: "Still interested?" }), params(CONV_ID));
    expect(res.status).toBe(403);
    expect(admin.inserts).toHaveLength(0);
  });

  it("delivers scam-looking messages but flags them", async () => {
    createClient.mockResolvedValue(
      userClient(asUser(EMPLOYER, "employer"), {
        conversations: conversation(),
        company_profiles: { approval_status: "approved" },
        jobs: { hidden: false },
      })
    );
    const admin = fakeDb({ messages: { id: "m1", flagged: true } });
    createAdminClient.mockReturnValue(admin);

    const res = await sendMessage(
      jsonRequest({ body: "Pay the $60 training fee with gift cards" }),
      params(CONV_ID)
    );
    expect(res.status).toBe(201);
    const inserted = admin.inserts.find((i) => i.table === "messages")?.row as {
      flagged: boolean;
      flag_reasons: string[];
      sender_id: string;
    };
    expect(inserted.flagged).toBe(true);
    expect(inserted.flag_reasons).toEqual(expect.arrayContaining(["asks_for_money", "gift_cards"]));
    expect(inserted.sender_id).toBe(EMPLOYER);
  });

  it("seeker can reply in an employer-started conversation", async () => {
    createClient.mockResolvedValue(
      userClient(asUser(SEEKER, "job_seeker"), { conversations: conversation() })
    );
    const admin = fakeDb({ messages: { id: "m2", flagged: false } });
    createAdminClient.mockReturnValue(admin);
    const res = await sendMessage(jsonRequest({ body: "Tuesday works, thank you!" }), params(CONV_ID));
    expect(res.status).toBe(201);
    expect((admin.inserts[0].row as { flagged: boolean }).flagged).toBe(false);
  });
});
