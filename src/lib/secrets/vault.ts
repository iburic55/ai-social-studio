import "server-only";
import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * Encrypted secrets vault for provider API keys.
 *
 * Threat model & controls
 * - At rest: every secret is sealed with AES-256-GCM (random 96-bit IV per record, 128-bit auth tag,
 *   AAD = "ass-vault:v1:<NAME>" so a ciphertext cannot be moved to another name). Tampering fails closed.
 * - Key hierarchy: a random 256-bit master key, from SECRETS_MASTER_KEY (base64/hex) or generated once
 *   into ~/.ai-social-studio/master.key (outside the project and outside DATA_DIR, owner-only perms).
 *   Separate sub-keys are derived with HKDF-SHA256 for encryption and for session signing.
 * - Write-only API: plaintext never leaves the server; clients see only "set", a SHA-256 fingerprint
 *   prefix, and timestamps. Values are never logged.
 * - Admin password (scrypt N=2^15, r=8, p=1, 16-byte salt) gates every change; sessions are short-lived
 *   HMAC-signed HttpOnly cookies; failed logins are throttled with exponential lock-out.
 * - Audit trail of changes (who/when/fingerprint, never values).
 */

const VERSION = 1;
export const SECRET_NAMES = ["ANTHROPIC_API_KEY", "GEMINI_API_KEY", "GROQ_API_KEY", "OPENAI_API_KEY", "POLLINATIONS_API_KEY"] as const;
export type SecretName = (typeof SECRET_NAMES)[number];

type Sealed = { iv: string; tag: string; ct: string; fp: string; createdAt: string; updatedAt: string };
type VaultFile = {
  v: number;
  /** key-check value: proves the current master key is the one that sealed this vault */
  kcv: string;
  admin: { salt: string; hash: string; params: { N: number; r: number; p: number }; createdAt: string } | null;
  secrets: Partial<Record<SecretName, Sealed>>;
  audit: { at: string; action: string; name?: string; fp?: string }[];
};

const dataDir = () => path.resolve(process.env.DATA_DIR || "./data");
const vaultPath = () => path.join(dataDir(), "secrets.vault.json");
const masterPath = () => process.env.SECRETS_MASTER_KEY_FILE || path.join(os.homedir(), ".ai-social-studio", "master.key");

let masterCache: Buffer | null = null;
function masterKey(): Buffer {
  if (masterCache) return masterCache;
  const env = process.env.SECRETS_MASTER_KEY?.trim();
  if (env) {
    const k = /^[0-9a-f]{64}$/i.test(env) ? Buffer.from(env, "hex") : Buffer.from(env, "base64");
    if (k.length !== 32) throw new Error("SECRETS_MASTER_KEY mora biti 32 bajta (64 hex znaka ili base64).");
    return (masterCache = k);
  }
  const file = masterPath();
  if (!existsSync(file)) {
    mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    writeFileSync(file, randomBytes(32).toString("base64"), { mode: 0o600, flag: "wx" });
  }
  try {
    chmodSync(file, 0o600);
  } catch {
    /* Windows: ACL of the user profile applies */
  }
  const k = Buffer.from(readFileSync(file, "utf8").trim(), "base64");
  if (k.length !== 32) throw new Error("Master ključ je oštećen.");
  return (masterCache = k);
}

const subKey = (purpose: string) => Buffer.from(hkdfSync("sha256", masterKey(), Buffer.from("ai-social-studio"), Buffer.from(purpose), 32));
const aad = (name: string) => Buffer.from(`ass-vault:v${VERSION}:${name}`);
const fingerprint = (value: string) => createHash("sha256").update(value).digest("hex").slice(0, 8);
const kcvNow = () => createHmac("sha256", subKey("kcv")).update("key-check").digest("hex").slice(0, 16);

function emptyVault(): VaultFile {
  return { v: VERSION, kcv: kcvNow(), admin: null, secrets: {}, audit: [] };
}

let cache: { mtime: number; data: VaultFile } | null = null;
function load(): VaultFile {
  const file = vaultPath();
  if (!existsSync(file)) return emptyVault();
  const mtime = statSync(file).mtimeMs;
  if (cache && cache.mtime === mtime) return cache.data;
  const data = JSON.parse(readFileSync(file, "utf8")) as VaultFile;
  if (data.v !== VERSION) throw new Error("Nepodržana verzija trezora ključeva.");
  cache = { mtime, data };
  return data;
}

function save(data: VaultFile) {
  mkdirSync(dataDir(), { recursive: true });
  const file = vaultPath();
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmp, JSON.stringify(data, null, 2), { mode: 0o600 });
  renameSync(tmp, file);
  cache = { mtime: statSync(file).mtimeMs, data };
}

function seal(name: SecretName, value: string, prev?: Sealed): Sealed {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", subKey("encrypt"), iv);
  c.setAAD(aad(name));
  const ct = Buffer.concat([c.update(value, "utf8"), c.final()]);
  const now = new Date().toISOString();
  return { iv: iv.toString("base64"), tag: c.getAuthTag().toString("base64"), ct: ct.toString("base64"), fp: fingerprint(value), createdAt: prev?.createdAt ?? now, updatedAt: now };
}

function open(name: SecretName, s: Sealed): string {
  const d = createDecipheriv("aes-256-gcm", subKey("encrypt"), Buffer.from(s.iv, "base64"));
  d.setAAD(aad(name));
  d.setAuthTag(Buffer.from(s.tag, "base64"));
  return Buffer.concat([d.update(Buffer.from(s.ct, "base64")), d.final()]).toString("utf8");
}

/** Decrypt one secret for server-side use. Returns "" if not set or the vault cannot be opened (fails closed). */
export function getVaultSecret(name: SecretName): string {
  if (process.env.VITEST || !existsSync(vaultPath())) return "";
  try {
    const v = load();
    const s = v.secrets[name];
    if (!s) return "";
    if (v.kcv !== kcvNow()) return "";
    return open(name, s);
  } catch {
    return "";
  }
}

/* ───────── validation ───────── */

/** Hints only — any key format is accepted (providers change prefixes; proxies/gateways use their own). */
const FORMAT: Record<SecretName, { hint: string }> = {
  ANTHROPIC_API_KEY: { hint: "obično sk-ant-…" },
  GEMINI_API_KEY: { hint: "obično AIza…" },
  GROQ_API_KEY: { hint: "obično gsk_…" },
  OPENAI_API_KEY: { hint: "obično sk-…" },
  POLLINATIONS_API_KEY: { hint: "ključ s enter.pollinations.ai" },
};

export function validateSecret(name: string, value: string): { ok: true; name: SecretName; value: string } | { ok: false; error: string } {
  if (!SECRET_NAMES.includes(name as SecretName)) return { ok: false, error: "Nepoznat naziv ključa." };
  const v = value.trim();
  if (v.length < 8) return { ok: false, error: "Ključ je prekratak (najmanje 8 znakova)." };
  if (v.length > 500) return { ok: false, error: "Ključ je predug (najviše 500 znakova)." };
  // only printable ASCII without whitespace: rejects pasted line breaks / hidden control characters
  if (!/^[!-~]+$/.test(v)) return { ok: false, error: "Ključ sadrži razmake ili nedopuštene znakove." };
  return { ok: true, name: name as SecretName, value: v };
}

/* ───────── admin password & sessions ───────── */

const SCRYPT = { N: 1 << 15, r: 8, p: 1 };
const hashPassword = (pw: string, salt: Buffer, params = SCRYPT) => scryptSync(pw.normalize("NFKC"), salt, 32, { ...params, maxmem: 64 * 1024 * 1024 });

export function passwordPolicy(pw: string): string | null {
  if (pw.length < 12) return "Lozinka mora imati barem 12 znakova.";
  if (pw.length > 256) return "Lozinka je preduga.";
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(pw)).length;
  if (classes < 3) return "Koristi barem 3 od 4: mala slova, velika slova, brojke, simboli.";
  return null;
}

export function hasAdminPassword() {
  try {
    return Boolean(load().admin);
  } catch {
    return false;
  }
}

export function setupAdminPassword(pw: string) {
  const v = load();
  if (v.admin) throw new Error("Admin lozinka je već postavljena.");
  const err = passwordPolicy(pw);
  if (err) throw new Error(err);
  const salt = randomBytes(16);
  v.admin = { salt: salt.toString("base64"), hash: hashPassword(pw, salt).toString("base64"), params: SCRYPT, createdAt: new Date().toISOString() };
  v.kcv ||= kcvNow();
  v.audit.push({ at: new Date().toISOString(), action: "admin_password_set" });
  save(v);
}

// throttling of failed logins (per process): 5 free attempts, then exponential lock-out up to 15 min
const failures = { count: 0, lockedUntil: 0 };
export function verifyAdminPassword(pw: string): { ok: boolean; retryInMs?: number } {
  const now = Date.now();
  if (failures.lockedUntil > now) return { ok: false, retryInMs: failures.lockedUntil - now };
  const v = load();
  if (!v.admin) return { ok: false };
  const expected = Buffer.from(v.admin.hash, "base64");
  const got = hashPassword(pw, Buffer.from(v.admin.salt, "base64"), v.admin.params);
  const ok = got.length === expected.length && timingSafeEqual(got, expected);
  if (ok) {
    failures.count = 0;
    return { ok: true };
  }
  failures.count++;
  if (failures.count >= 5) failures.lockedUntil = now + Math.min(15 * 60_000, 30_000 * 2 ** (failures.count - 5));
  v.audit.push({ at: new Date().toISOString(), action: "login_failed" });
  save(v);
  return { ok: false, retryInMs: failures.lockedUntil > now ? failures.lockedUntil - now : undefined };
}

export const SESSION_COOKIE = "ass_admin";
const SESSION_TTL = 15 * 60_000;

export function issueSession(): { token: string; maxAge: number } {
  const payload = `${Date.now() + SESSION_TTL}.${randomBytes(16).toString("base64url")}`;
  const sig = createHmac("sha256", subKey("session")).update(payload).digest("base64url");
  return { token: `${payload}.${sig}`, maxAge: SESSION_TTL / 1000 };
}

export function verifySession(token: string | undefined | null): boolean {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [exp, nonce, sig] = parts;
  const expected = createHmac("sha256", subKey("session")).update(`${exp}.${nonce}`).digest();
  const got = Buffer.from(sig, "base64url");
  if (got.length !== expected.length || !timingSafeEqual(got, expected)) return false;
  return Number(exp) > Date.now();
}

/* ───────── secret management (call only after session check) ───────── */

export function setSecret(name: SecretName, value: string) {
  const v = load();
  if (v.kcv !== kcvNow()) throw new Error("Trezor je zapečaćen drugim master ključem — ključevi se ne mogu dodati.");
  const sealed = seal(name, value, v.secrets[name]);
  v.secrets[name] = sealed;
  v.audit.push({ at: sealed.updatedAt, action: "secret_set", name, fp: sealed.fp });
  v.audit = v.audit.slice(-200);
  save(v);
  return { name, fp: sealed.fp, updatedAt: sealed.updatedAt };
}

export function deleteSecret(name: SecretName) {
  const v = load();
  const prev = v.secrets[name];
  delete v.secrets[name];
  v.audit.push({ at: new Date().toISOString(), action: "secret_deleted", name, fp: prev?.fp });
  save(v);
}

/** Public metadata only — never values. */
export function listSecrets() {
  let v: VaultFile;
  try {
    v = load();
  } catch {
    v = emptyVault();
  }
  const sealedOk = v.kcv === kcvNow();
  return {
    vaultPath: vaultPath(),
    masterKeySource: process.env.SECRETS_MASTER_KEY ? "SECRETS_MASTER_KEY (env)" : masterPath(),
    sealedOk,
    adminConfigured: Boolean(v.admin),
    secrets: SECRET_NAMES.map((name) => {
      const s = v.secrets[name];
      return { name, inVault: Boolean(s), inEnv: Boolean(process.env[name]), fp: s?.fp ?? null, updatedAt: s?.updatedAt ?? null, hint: FORMAT[name].hint };
    }),
    audit: v.audit.slice(-15).reverse(),
  };
}
