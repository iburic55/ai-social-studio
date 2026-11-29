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
  /** failed-login throttle, persisted so a restart does not reset the lock-out */
  lock?: { count: number; until: number };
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
  const err = passwordStrengthIssue(pw);
  if (err) throw new Error(err);
  const salt = randomBytes(16);
  v.admin = { salt: salt.toString("base64"), hash: hashPassword(pw, salt).toString("base64"), params: SCRYPT, createdAt: new Date().toISOString() };
  v.kcv ||= kcvNow();
  v.audit.push({ at: new Date().toISOString(), action: "admin_password_set" });
  save(v);
}

const COMMON = ["password", "lozinka", "admin", "qwerty", "123456", "letmein", "welcome", "gymbeam", "iloveyou", "zaporka", "sifra", "šifra"];
export function passwordStrengthIssue(pw: string): string | null {
  const p = passwordPolicy(pw);
  if (p) return p;
  const low = pw.toLowerCase();
  if (COMMON.some((w) => low.includes(w))) return "Lozinka sadrži često korištenu riječ (npr. password, admin, 123456) — odaberi drugu.";
  if (/(.){3,}/.test(pw)) return "Lozinka ima previše ponovljenih znakova.";
  return null;
}

// failed-login throttle: 5 free attempts, then exponential lock-out (30 s → 15 min), persisted in the vault file
const lockDelay = (count: number) => (count >= 5 ? Math.min(15 * 60_000, 30_000 * 2 ** (count - 5)) : 0);
export function loginLockedFor(): number {
  try {
    const l = load().lock;
    return l && l.until > Date.now() ? l.until - Date.now() : 0;
  } catch {
    return 0;
  }
}

export function verifyAdminPassword(pw: string): { ok: boolean; retryInMs?: number; attemptsLeft?: number } {
  const now = Date.now();
  const v = load();
  if (v.lock && v.lock.until > now) return { ok: false, retryInMs: v.lock.until - now };
  if (!v.admin) return { ok: false };
  const expected = Buffer.from(v.admin.hash, "base64");
  const got = hashPassword(pw, Buffer.from(v.admin.salt, "base64"), v.admin.params);
  const ok = got.length === expected.length && timingSafeEqual(got, expected);
  if (ok) {
    v.lock = { count: 0, until: 0 };
    v.audit.push({ at: new Date().toISOString(), action: "login_ok" });
    v.audit = v.audit.slice(-200);
    save(v);
    return { ok: true };
  }
  const count = (v.lock?.count ?? 0) + 1;
  const delay = lockDelay(count);
  v.lock = { count, until: delay ? now + delay : 0 };
  v.audit.push({ at: new Date().toISOString(), action: delay ? "login_locked" : "login_failed" });
  v.audit = v.audit.slice(-200);
  save(v);
  return { ok: false, retryInMs: delay || undefined, attemptsLeft: delay ? 0 : 5 - count };
}

export function changeAdminPassword(current: string, next: string) {
  const r = verifyAdminPassword(current);
  if (!r.ok) throw Object.assign(new Error(r.retryInMs ? `Previše pokušaja. Pokušaj za ${Math.ceil(r.retryInMs / 1000)} s.` : "Trenutna lozinka nije točna."), { status: r.retryInMs ? 429 : 401 });
  const err = passwordStrengthIssue(next);
  if (err) throw Object.assign(new Error(err), { status: 422 });
  if (next === current) throw Object.assign(new Error("Nova lozinka mora biti drukčija od trenutne."), { status: 422 });
  const v = load();
  const salt = randomBytes(16);
  v.admin = { salt: salt.toString("base64"), hash: hashPassword(next, salt).toString("base64"), params: SCRYPT, createdAt: new Date().toISOString() };
  v.audit.push({ at: new Date().toISOString(), action: "admin_password_changed" });
  save(v);
  revokeAllSessions();
}

/*
 * Sessions: HMAC-signed token in an HttpOnly SameSite=Strict cookie AND a server-side registry,
 * so logout / password change revoke immediately. Idle timeout 15 min, absolute lifetime 8 h.
 * The registry lives on globalThis so route handlers and server components share it; a server
 * restart logs everyone out (fail closed).
 */
export const SESSION_COOKIE = "ass_admin";
const IDLE_TTL = 15 * 60_000;
const ABS_TTL = 8 * 60 * 60_000;
type Reg = Map<string, { exp: number; lastSeen: number }>;
const g = globalThis as unknown as { __assSessions?: Reg };
const registry = (): Reg => (g.__assSessions ??= new Map());

export function issueSession(): { token: string; maxAge: number } {
  const exp = Date.now() + ABS_TTL;
  const nonce = randomBytes(18).toString("base64url");
  const payload = `${exp}.${nonce}`;
  const sig = createHmac("sha256", subKey("session")).update(payload).digest("base64url");
  const reg = registry();
  for (const [k, s] of reg) if (s.exp < Date.now() || Date.now() - s.lastSeen > IDLE_TTL) reg.delete(k);
  reg.set(nonce, { exp, lastSeen: Date.now() });
  return { token: `${payload}.${sig}`, maxAge: ABS_TTL / 1000 };
}

function parseSession(token: string | undefined | null): { exp: number; nonce: string } | null {
  if (!token || token.length > 200) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [exp, nonce, sig] = parts;
  let expected: Buffer;
  try {
    expected = createHmac("sha256", subKey("session")).update(`${exp}.${nonce}`).digest();
  } catch {
    return null;
  }
  const got = Buffer.from(sig, "base64url");
  if (got.length !== expected.length || !timingSafeEqual(got, expected)) return null;
  return { exp: Number(exp), nonce };
}

/** Valid = correct signature, not expired, still registered and active in the last 15 min. Touching extends the idle window. */
export function verifySession(token: string | undefined | null, touch = true): boolean {
  const p = parseSession(token);
  if (!p || !(p.exp > Date.now())) return false;
  const s = registry().get(p.nonce);
  if (!s) return false;
  if (Date.now() - s.lastSeen > IDLE_TTL) {
    registry().delete(p.nonce);
    return false;
  }
  if (touch) s.lastSeen = Date.now();
  return true;
}

/** Remaining idle time of a session in ms (0 = invalid). */
export function sessionRemaining(token: string | undefined | null): number {
  const p = parseSession(token);
  const s = p && registry().get(p.nonce);
  if (!p || !s) return 0;
  return Math.max(0, Math.min(p.exp, s.lastSeen + IDLE_TTL) - Date.now());
}

export function revokeSession(token: string | undefined | null) {
  const p = parseSession(token);
  if (p) registry().delete(p.nonce);
}
export function revokeAllSessions() {
  registry().clear();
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
    lockedForMs: v.lock && v.lock.until > Date.now() ? v.lock.until - Date.now() : 0,
  };
}
