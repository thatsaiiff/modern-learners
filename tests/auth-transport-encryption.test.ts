import crypto from "node:crypto";
import { describe, it, expect, vi, beforeEach } from "vitest";
import type { UserRole } from "@prisma/client";

const mockUser = { findFirst: vi.fn() };
const mockStudentEnrollment = { findFirst: vi.fn() };
const cookieStore = {
  get: vi.fn(),
  set: vi.fn(),
  delete: vi.fn(),
};

function makeAdminUser() {
  return {
    id: "admin-user-1",
    username: "admin",
    email: "admin@example.test",
    name: "Test Admin",
    passwordHash: "$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy",
    role: "ADMIN" as UserRole,
    isActive: true,
  };
}

function makeStudentEnrollment() {
  return {
    rollNumber: "08-2627-001",
    status: "ACTIVE",
    student: {
      id: "stu-1",
      studentCode: "STU-000001",
      name: "Test Student",
      pinHash: "$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy",
      status: "ACTIVE",
    },
    class: {
      id: "cls-8",
      classNumber: 8,
    },
    academicSession: {
      id: "sess-1",
      isActive: true,
    },
  };
}

function mockHashCompare(result: boolean) {
  vi.doMock("@/lib/auth/hash", () => ({
    comparePassword: vi.fn(async () => result),
    comparePin: vi.fn(async () => result),
    hashPassword: vi.fn(async () => "hashed"),
    hashPin: vi.fn(async () => "hashed"),
    validatePinFormat: vi.fn(() => true),
    validateRollNumberFormat: vi.fn(() => true),
  }));
}

beforeEach(() => {
  vi.clearAllMocks();
  cookieStore.get.mockReturnValue(undefined);
});

describe("RSA-OAEP-256 auth transport encryption", () => {
  it("encrypts and decrypts admin and student credential payloads", async () => {
    vi.resetModules();
    const cryptoMod = await import("@/lib/auth/transport-crypto");

    const { publicKey, algorithm } = cryptoMod.getTransportPublicKey();
    expect(algorithm).toBe("RSA-OAEP-256");
    expect(publicKey).toContain("BEGIN PUBLIC KEY");

    const adminCipher = cryptoMod.encryptTransportPayloadForTest({
      identifier: "admin",
      password: "throwaway-admin-secret",
    });
    expect(adminCipher).not.toContain("throwaway-admin-secret");

    const decryptedAdmin = cryptoMod.decryptTransportPayload<{
      identifier: string;
      password: string;
    }>(adminCipher);
    expect(decryptedAdmin.identifier).toBe("admin");
    expect(decryptedAdmin.password).toBe("throwaway-admin-secret");

    const studentCipher = cryptoMod.encryptTransportPayloadForTest({
      rollNumber: "08-2627-001",
      pin: "4321",
    });
    expect(studentCipher).not.toContain("4321");

    const decryptedStudent = cryptoMod.decryptTransportPayload<{
      rollNumber: string;
      pin: string;
    }>(studentCipher);
    expect(decryptedStudent.rollNumber).toBe("08-2627-001");
    expect(decryptedStudent.pin).toBe("4321");
  });

  it("rejects tampered ciphertext and expired timestamps", async () => {
    vi.resetModules();
    const cryptoMod = await import("@/lib/auth/transport-crypto");

    expect(() => cryptoMod.decryptTransportPayload("not-valid-base64")).toThrow(
      cryptoMod.TransportDecryptionError
    );

    const { publicKey } = cryptoMod.getTransportPublicKey();
    const stalePayload = Buffer.from(
      JSON.stringify({
        ts: Date.now() - 10 * 60 * 1000,
        nonce: "stale",
        identifier: "admin",
        password: "secret",
      }),
      "utf8"
    );
    const staleCipher = crypto
      .publicEncrypt(
        {
          key: publicKey,
          padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
          oaepHash: "sha256",
        },
        stalePayload
      )
      .toString("base64");

    expect(() => cryptoMod.decryptTransportPayload(staleCipher)).toThrow(
      /expired/i
    );
  });

  it("POST /api/auth/admin/login decrypts encrypted credentials and issues v2 1-day session", async () => {
    vi.resetModules();
    mockHashCompare(true);
    mockUser.findFirst.mockResolvedValue(makeAdminUser());
    vi.doMock("@/lib/prisma", () => ({
      default: { user: mockUser, studentEnrollment: mockStudentEnrollment },
    }));
    vi.doMock("next/headers", () => ({ cookies: vi.fn(async () => cookieStore) }));

    const cryptoMod = await import("@/lib/auth/transport-crypto");
    const route = await import("@/app/api/auth/admin/login/route");

    const encryptedPayload = cryptoMod.encryptTransportPayloadForTest({
      identifier: "admin",
      password: "throwaway-admin-secret",
    });

    const req = new Request("https://unit.test/api/auth/admin/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ encryptedPayload, algorithm: "RSA-OAEP-256" }),
    }) as never;

    const res = await route.POST(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.user.role).toBe("ADMIN");

    expect(cookieStore.set).toHaveBeenCalledTimes(1);
    const [cookieName, token, options] = cookieStore.set.mock.calls[0];
    expect(cookieName).toBe("ml_admin_session");
    expect(options.maxAge).toBe(24 * 60 * 60);

    // Verify new token passes getAdminSession() while a legacy token without sv=2 fails
    const sessionMod = await import("@/lib/auth/session");
    cookieStore.get.mockReturnValue({ value: token });
    const session = await sessionMod.getAdminSession();
    expect(session?.sv).toBe(2);
    expect(session?.userId).toBe("admin-user-1");

    const jwtMod = await import("@/lib/auth/jwt");
    const legacyToken = await jwtMod.signJWT(
      {
        type: "admin",
        userId: "admin-user-1",
        role: "ADMIN",
        username: "admin",
        email: "admin@example.test",
        name: "Test Admin",
      },
      "7d"
    );
    cookieStore.get.mockReturnValue({ value: legacyToken });
    const rejectedLegacy = await sessionMod.getAdminSession();
    expect(rejectedLegacy).toBeNull();
  });

  it("POST /api/auth/student/login decrypts encrypted PIN payload and sets 1-day session", async () => {
    vi.resetModules();
    mockHashCompare(true);
    mockStudentEnrollment.findFirst.mockResolvedValue(makeStudentEnrollment());
    vi.doMock("@/lib/prisma", () => ({
      default: { user: mockUser, studentEnrollment: mockStudentEnrollment },
    }));
    vi.doMock("next/headers", () => ({ cookies: vi.fn(async () => cookieStore) }));

    const cryptoMod = await import("@/lib/auth/transport-crypto");
    const route = await import("@/app/api/auth/student/login/route");

    const encryptedPayload = cryptoMod.encryptTransportPayloadForTest({
      rollNumber: "08-2627-001",
      pin: "4321",
    });

    const req = new Request("https://unit.test/api/auth/student/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ encryptedPayload, algorithm: "RSA-OAEP-256" }),
    }) as never;

    const res = await route.POST(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.student.rollNumber).toBe("08-2627-001");

    expect(cookieStore.set).toHaveBeenCalledTimes(1);
    const [cookieName, , options] = cookieStore.set.mock.calls[0];
    expect(cookieName).toBe("ml_student_session");
    expect(options.maxAge).toBe(24 * 60 * 60);
  });
});
