import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// isolated vault + master key per test run
const dir = mkdtempSync(path.join(os.tmpdir(), "ass-vault-"));
process.env.DATA_DIR = dir;
process.env.SECRETS_MASTER_KEY_FILE = path.join(dir, "master.key");
delete process.env.SECRETS_MASTER_KEY;

type Vault = typeof import("@/lib/secrets/vault");
let v: Vault;
const PW = "Ljubicasti-Vrt-2026";

beforeAll(async () => {
  v = await import("@/lib/secrets/vault");
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("admin password", () => {
  it("rejects weak and common passwords", () => {
    expect(v.passwordStrengthIssue("kratka1A!")).toMatch(/12 znakova/);
    expect(v.passwordStrengthIssue("samomalaslovaijos")).toMatch(/3 od 4/);
    expect(v.passwordStrengthIssue("MojaPassword2026!")).toMatch(/često/);
    expect(v.passwordStrengthIssue(PW)).toBeNull();
  });

  it("stores only a scrypt hash, never the password", () => {
    v.setupAdminPassword(PW);
    const raw = readFileSync(path.join(dir, "secrets.vault.json"), "utf8");
    expect(raw).not.toContain(PW);
    expect(JSON.parse(raw).admin.hash).toBeTruthy();
    expect(() => v.setupAdminPassword(PW)).toThrow(/već postavljena/);
  });

  it("verifies the right password and refuses a wrong one", () => {
    expect(v.verifyAdminPassword(PW).ok).toBe(true);
    const bad = v.verifyAdminPassword("Kriva-Kombinacija-1");
    expect(bad.ok).toBe(false);
    expect(bad.attemptsLeft).toBe(4);
  });

  it("locks out after 5 failures, persisted in the vault file (survives restart)", () => {
    for (let i = 0; i < 4; i++) v.verifyAdminPassword("Kriva-Kombinacija-1");
    const locked = v.verifyAdminPassword(PW); // even the right password is refused while locked
    expect(locked.ok).toBe(false);
    expect(locked.retryInMs).toBeGreaterThan(0);
    const file = JSON.parse(readFileSync(path.join(dir, "secrets.vault.json"), "utf8"));
    expect(file.lock.until).toBeGreaterThan(Date.now());
    expect(v.loginLockedFor()).toBeGreaterThan(0);
    // lock expires → login works again and the counter resets
    vi.useFakeTimers({ now: Date.now() + 16 * 60_000 });
    expect(v.verifyAdminPassword(PW).ok).toBe(true);
    vi.useRealTimers();
  });
});

describe("sessions", () => {
  it("accepts a fresh signed session and rejects a forged or tampered one", () => {
    const s = v.issueSession();
    expect(v.verifySession(s.token)).toBe(true);
    const [exp, nonce, sig] = s.token.split(".");
    expect(v.verifySession(`${Number(exp) + 999999}.${nonce}.${sig}`)).toBe(false); // extended expiry
    expect(v.verifySession(`${exp}.${nonce}.${sig.slice(0, -2)}xx`)).toBe(false); // bad signature
    expect(v.verifySession("garbage")).toBe(false);
    expect(v.verifySession(null)).toBe(false);
  });

  it("logout revokes the session immediately", () => {
    const s = v.issueSession();
    v.revokeSession(s.token);
    expect(v.verifySession(s.token)).toBe(false);
  });

  it("expires after 15 min of inactivity", () => {
    const s = v.issueSession();
    vi.useFakeTimers({ now: Date.now() + 16 * 60_000 });
    expect(v.verifySession(s.token)).toBe(false);
    vi.useRealTimers();
  });

  it("password change revokes every session and requires the current password", () => {
    const a = v.issueSession();
    expect(() => v.changeAdminPassword("Kriva-Kombinacija-1", "Plavi-Oblak-77x")).toThrow(/nije točna/);
    v.changeAdminPassword(PW, "Plavi-Oblak-77x");
    expect(v.verifySession(a.token)).toBe(false);
    expect(v.verifyAdminPassword("Plavi-Oblak-77x").ok).toBe(true);
  });
});

describe("secrets", () => {
  it("encrypts at rest and exposes only metadata", () => {
    v.setSecret("GROQ_API_KEY", "gsk_test_value_123456");
    const raw = readFileSync(path.join(dir, "secrets.vault.json"), "utf8");
    expect(raw).not.toContain("gsk_test_value_123456");
    const meta = v.listSecrets();
    expect(JSON.stringify(meta)).not.toContain("gsk_test_value_123456");
    expect(meta.secrets.find((s) => s.name === "GROQ_API_KEY")?.inVault).toBe(true);
  });
});
