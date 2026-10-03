import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { UserRole } from "@prisma/client";

/**
 * Admin authentication regression tests.
 *
 * DIAGNOSIS CONTEXT
 *
 * A release-blocking 401 ("Invalid credentials.") prompted this file. The admin
 * login path had NO direct test coverage at all — a grep for `authenticateAdmin`
 * and `/api/auth/admin/login` across `tests/` returned nothing — so the Batch 6
 * role allowlist shipped with zero assertions behind it.
 *
 * The route deliberately collapses "no such user", "inactive user" and "wrong
 * password" into one identical 401 so it cannot be used as a user-existence
 * oracle. That is correct and is preserved here. The cost is that a genuine
 * regression and a wrong password are indistinguishable from the outside, so
 * these tests assert the distinction from the INSIDE, where it is observable.
 *
 * Mock-based only. No database connection, no credentials.
 */

const VALID_PASSWORD = "correct-horse-battery-staple";

function makeUser(overrides: Record<string, unknown> = {}) {
  return {
    id: "user-1",
    username: "admin",
    email: "admin@example.test",
    name: "Test Admin",
    // A real bcrypt hash of a throwaway value. Never a real credential.
    passwordHash: "$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy",
    role: "ADMIN" as UserRole,
    isActive: true,
    ...overrides,
  };
}

const mockUser = { findFirst: vi.fn() };
const cookieStore = {
  get: vi.fn(),
  set: vi.fn(),
  delete: vi.fn(),
};

/**
 * Password verification is the one thing a real bcrypt round-trip would make
 * slow and non-deterministic, so it is stubbed explicitly in every test rather
 * than relying on a fixture hash. This keeps the assertions about AUTHORIZATION
 * (which is what regressed) independent of hashing.
 */
function mockPasswordCheck(result: boolean) {
  vi.doMock("@/lib/auth/hash", () => ({
    comparePassword: vi.fn(async () => result),
    comparePin: vi.fn(async () => result),
    hashPassword: vi.fn(async () => "hashed"),
    hashPin: vi.fn(async () => "hashed"),
    validatePinFormat: vi.fn(() => true),
    validateRollNumberFormat: vi.fn(() => true),
  }));
}

/** Import the service with `prisma.user.findFirst` under our control. */
async function loadService() {
  vi.resetModules();
  vi.doMock("@/lib/prisma", () => ({ default: { user: mockUser } }));
  vi.doMock("next/headers", () => ({ cookies: vi.fn(async () => cookieStore) }));
  const mod = await import("@/lib/auth/service");
  return mod;
}

/** Import the login route handler. */
async function loadRoute() {
  vi.resetModules();
  vi.doMock("@/lib/prisma", () => ({ default: { user: mockUser } }));
  vi.doMock("next/headers", () => ({ cookies: vi.fn(async () => cookieStore) }));
  const mod = await import("@/app/api/auth/admin/login/route");
  return mod;
}

function loginRequest(identifier: unknown, password: unknown) {
  return new Request("https://unit.test/api/auth/admin/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ identifier, password }),
  }) as never;
}

beforeEach(() => {
  vi.clearAllMocks();
  cookieStore.get.mockReturnValue(undefined);
});

describe("authenticateAdmin — accepted roles", () => {
  it("1. an ADMIN user with the correct password authenticates", async () => {
    /*
     * THE REGRESSION THIS FILE EXISTS TO PIN.
     *
     * The Batch 6 allowlist (`role: { in: ["ADMIN", "TEACHER"] }`) is the only
     * functional change on this path. If it were ever narrowed to exclude ADMIN,
     * every administrator would silently receive 401 "Invalid credentials." while
     * the suite stayed green. This test fails if ADMIN is ever excluded.
     */
    mockPasswordCheck(true);
    mockUser.findFirst.mockResolvedValue(makeUser());

    const { authenticateAdmin } = await loadService();
    const res = await authenticateAdmin("admin", VALID_PASSWORD);

    expect(res.success).toBe(true);
    expect(res.data?.role).toBe("ADMIN");

    // The allowlist must actually include ADMIN, not merely return a row.
    const where = mockUser.findFirst.mock.calls[0][0].where;
    expect(where.role.in).toContain("ADMIN");
  });

  it("2. a TEACHER is accepted — the page is 'Admin & Faculty Login'", async () => {
    // Documented contract: getAdminSession() accepts ADMIN *or* TEACHER, so a
    // teacher legitimately signs in here and must NOT be rejected by the
    // allowlist. The role must survive into the session, not be promoted to ADMIN.
    mockPasswordCheck(true);
    mockUser.findFirst.mockResolvedValue(makeUser({ role: "TEACHER" as UserRole }));

    const { authenticateAdmin } = await loadService();
    const res = await authenticateAdmin("admin", VALID_PASSWORD);

    expect(res.success).toBe(true);
    expect(res.data?.role).toBe("TEACHER");
  });

  it("3. a STUDENT User row is rejected", async () => {
    // Defence in depth: without the allowlist this row would authenticate and be
    // mapped to TEACHER, which getAdminSession accepts.
    mockUser.findFirst.mockResolvedValue(null);
    const { authenticateAdmin } = await loadService();
    const res = await authenticateAdmin("admin", VALID_PASSWORD);

    expect(res.success).toBe(false);
    // The rejection happens AT THE QUERY, so no row is ever loaded.
    const where = mockUser.findFirst.mock.calls[0][0].where;
    expect(where.role).toEqual({ in: ["ADMIN", "TEACHER"] });
    expect(where.role.in).not.toContain("STUDENT");
  });

  it("4. a PARENT User row is rejected", async () => {
    mockUser.findFirst.mockResolvedValue(null);
    const { authenticateAdmin } = await loadService();
    const res = await authenticateAdmin("admin", VALID_PASSWORD);

    expect(res.success).toBe(false);
    const where = mockUser.findFirst.mock.calls[0][0].where;
    expect(where.role.in).toEqual(["ADMIN", "TEACHER"]);
    expect(where.role.in).not.toContain("PARENT");
  });
});

describe("authenticateAdmin — rejections", () => {
  it("5. an INACTIVE admin is rejected even with the right password", async () => {
    // `isActive: true` is part of the lookup. A deactivated account must fail.
    mockUser.findFirst.mockResolvedValue(null);
    const { authenticateAdmin } = await loadService();
    const res = await authenticateAdmin("admin", VALID_PASSWORD);

    expect(res.success).toBe(false);
    const where = mockUser.findFirst.mock.calls[0][0].where;
    expect(where.isActive).toBe(true);
  });

  it("6. an unknown identifier is rejected", async () => {
    mockUser.findFirst.mockResolvedValue(null);
    const { authenticateAdmin } = await loadService();
    const res = await authenticateAdmin("does-not-exist", VALID_PASSWORD);

    expect(res.success).toBe(false);
    // The error must not reveal that the identifier is unknown.
    expect(res.error).toBe("Invalid credentials.");
  });

  it("7. a wrong password is rejected", async () => {
    mockPasswordCheck(false);
    mockUser.findFirst.mockResolvedValue(makeUser());

    const { authenticateAdmin } = await loadService();
    const res = await authenticateAdmin("admin", "wrong-password");

    expect(res.success).toBe(false);
    expect(res.error).toBe("Invalid credentials.");
    // Identical message to 'no such user' — no existence oracle.
    expect(res.error).toBe("Invalid credentials.");
  });

  it("the identifier is lowercased before lookup, matching the seed", async () => {
    mockUser.findFirst.mockResolvedValue(null);
    const { authenticateAdmin } = await loadService();
    await authenticateAdmin("  ADMIN  ", VALID_PASSWORD);

    const where = mockUser.findFirst.mock.calls[0][0].where;
    expect(where.OR).toEqual([{ username: "admin" }, { email: "admin" }]);
  });
});

describe("session payload and cookie", () => {
  it("8. the session payload preserves role ADMIN (never collapsed)", async () => {
    mockPasswordCheck(true);
    mockUser.findFirst.mockResolvedValue(makeUser({ role: "ADMIN" as UserRole }));

    const { authenticateAdmin } = await loadService();
    const res = await authenticateAdmin("admin", VALID_PASSWORD);

    expect(res.data).toMatchObject({
      type: "admin",
      userId: "user-1",
      role: "ADMIN",
      username: "admin",
    });
  });

  it("9. getAdminSession accepts a token minted from an ADMIN login", async () => {
    mockPasswordCheck(true);
    mockUser.findFirst.mockResolvedValue(makeUser({ role: "ADMIN" as UserRole }));

    const { authenticateAdmin } = await loadService();
    const { createAdminToken } = await import("@/lib/auth/jwt");
    const { getAdminSession } = await import("@/lib/auth/session");

    const res = await authenticateAdmin("admin", VALID_PASSWORD);
    expect(res.success).toBe(true);
    const token = await createAdminToken(res.data!);

    cookieStore.get.mockReturnValue({ value: token });
    const session = await getAdminSession();

    expect(session).not.toBeNull();
    expect(session?.role).toBe("ADMIN");
  });

  it("the route sets an httpOnly admin cookie on success", async () => {
    mockPasswordCheck(true);
    mockUser.findFirst.mockResolvedValue(makeUser());

    const { POST } = await loadRoute();
    const res = await POST(loginRequest("admin", VALID_PASSWORD));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(cookieStore.set).toHaveBeenCalled();
    const [name, , options] = cookieStore.set.mock.calls[0];
    expect(name).toBe("ml_admin_session");
    expect(options.httpOnly).toBe(true);
  });
});

describe("failure modes are distinguishable to operators, not to attackers", () => {
  it("10. a DATABASE FAILURE returns 500 — it must not collapse into a 401", async () => {
    /*
     * THE DIAGNOSTIC GAP THAT CAUSED THE OUTAGE:
     *
     * A dropped DB connection and a wrong password both used to be able to
     * surface as the same client-visible outcome, so "is the database reachable
     * and does the admin row exist?" could not be answered from the outside.
     * A thrown error must stay a 500 so infrastructure faults remain visible in
     * logs and metrics, while genuine auth failures stay an opaque 401.
     */
    mockUser.findFirst.mockRejectedValue(new Error("connection terminated unexpectedly"));

    const { POST } = await loadRoute();
    const res = await POST(loginRequest("admin", VALID_PASSWORD));
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.success).toBe(false);
    // The generic message must not leak the driver/connection detail.
    expect(body.error).toBe("An unexpected error occurred during login.");
    expect(JSON.stringify(body)).not.toContain("connection terminated");
  });

  it("a 401 never leaks whether the user exists", async () => {
    mockPasswordCheck(false);
    mockUser.findFirst.mockResolvedValue(makeUser());

    const { POST } = await loadRoute();
    const wrongPassword = await (await POST(loginRequest("admin", "nope"))).json();

    mockUser.findFirst.mockResolvedValue(null);
    const unknownUser = await (await POST(loginRequest("ghost", "nope"))).json();

    expect(wrongPassword).toEqual(unknownUser);
  });

  it("a malformed request is a 400, distinct from a 401", async () => {
    const { POST } = await loadRoute();
    const res = await POST(loginRequest("", ""));
    expect(res.status).toBe(400);
  });
});

describe("non-regression: the allowlist is still narrow", () => {
  it("the allowlist is exactly ADMIN and TEACHER", async () => {
    mockUser.findFirst.mockResolvedValue(null);
    const { authenticateAdmin } = await loadService();
    await authenticateAdmin("admin", VALID_PASSWORD);

    const where = mockUser.findFirst.mock.calls[0][0].where;
    // Guard against a future edit widening this back to all roles.
    expect(where.role).toEqual({ in: ["ADMIN", "TEACHER"] });
  });
});