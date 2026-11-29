import { beforeEach, describe, expect, it, vi } from "vitest";

const { createClient, createAdminClient } = vi.hoisted(() => ({
  createClient: vi.fn(),
  createAdminClient: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({ createClient }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient }));

import { DELETE } from "@/app/api/account/route";

const USER_ID = "11111111-2222-4333-8444-555555555555";

function userClient(user: { id: string } | null) {
  return {
    auth: {
      getUser: vi.fn().mockResolvedValue({ data: { user } }),
      signOut: vi.fn().mockResolvedValue({ error: null }),
    },
    rpc: vi.fn().mockResolvedValue({ data: true, error: null }),
  };
}

function adminClient(files: { name: string }[] = [{ name: "resume.pdf" }]) {
  const bucket = {
    list: vi.fn().mockResolvedValue({ data: files, error: null }),
    remove: vi.fn().mockResolvedValue({ data: [], error: null }),
  };
  return {
    bucket,
    storage: { from: vi.fn(() => bucket) },
    auth: { admin: { deleteUser: vi.fn().mockResolvedValue({ error: null }) } },
  };
}

const request = (body: unknown) =>
  new Request("http://localhost/api/account", { method: "DELETE", body: JSON.stringify(body) });

describe("DELETE /api/account", () => {
  beforeEach(() => vi.clearAllMocks());

  it("requires a signed-in user", async () => {
    createClient.mockResolvedValue(userClient(null));
    const res = await DELETE(request({ confirm: "DELETE" }));
    expect(res.status).toBe(401);
  });

  it("requires typing DELETE and deletes nothing otherwise", async () => {
    createClient.mockResolvedValue(userClient({ id: USER_ID }));
    const admin = adminClient();
    createAdminClient.mockReturnValue(admin);

    const res = await DELETE(request({ confirm: "delete" }));
    expect(res.status).toBe(400);
    expect(admin.auth.admin.deleteUser).not.toHaveBeenCalled();
  });

  it("removes the user's own resume files, then the user", async () => {
    createClient.mockResolvedValue(userClient({ id: USER_ID }));
    const admin = adminClient();
    createAdminClient.mockReturnValue(admin);

    const res = await DELETE(request({ confirm: "DELETE" }));
    expect(res.status).toBe(200);
    expect(admin.bucket.list).toHaveBeenCalledWith(USER_ID, expect.anything());
    expect(admin.bucket.remove).toHaveBeenCalledWith([`${USER_ID}/resume.pdf`]);
    expect(admin.auth.admin.deleteUser).toHaveBeenCalledWith(USER_ID);
  });

  it("doesn't delete the user if resume cleanup fails", async () => {
    createClient.mockResolvedValue(userClient({ id: USER_ID }));
    const admin = adminClient();
    admin.bucket.remove.mockResolvedValue({ data: null, error: { message: "boom" } });
    createAdminClient.mockReturnValue(admin);

    const res = await DELETE(request({ confirm: "DELETE" }));
    expect(res.status).toBe(500);
    expect(admin.auth.admin.deleteUser).not.toHaveBeenCalled();
  });
});
