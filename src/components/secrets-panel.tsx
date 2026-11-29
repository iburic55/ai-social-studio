"use client";
import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Eye, EyeOff, KeyRound, Lock, LogOut, ShieldCheck, Trash2, Unlock, XCircle } from "lucide-react";
import { Badge, Button, Card, Input, useToast } from "./ui";

type Meta = {
  vaultPath: string;
  masterKeySource: string;
  sealedOk: boolean;
  adminConfigured: boolean;
  session: boolean;
  secrets: { name: string; inVault: boolean; inEnv: boolean; fp: string | null; updatedAt: string | null; hint: string }[];
  audit: { at: string; action: string; name?: string; fp?: string }[];
};

const LABEL: Record<string, string> = {
  ANTHROPIC_API_KEY: "Anthropic Claude",
  GEMINI_API_KEY: "Google Gemini (besplatno)",
  GROQ_API_KEY: "Groq (besplatno)",
  OPENAI_API_KEY: "OpenAI Images",
  POLLINATIONS_API_KEY: "Pollinations",
};
const ACTION: Record<string, string> = { admin_password_set: "Postavljena admin lozinka", login_failed: "Neuspjela prijava", secret_set: "Ključ spremljen", secret_deleted: "Ključ obrisan" };

async function call<T>(body: unknown): Promise<T> {
  const r = await fetch("/api/admin/secrets", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), credentials: "same-origin", cache: "no-store" });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
  return j as T;
}

function KeyRow({ s, onDone }: { s: Meta["secrets"][number]; onDone: () => void }) {
  const toast = useToast();
  const [value, setValue] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState<"" | "save" | "test" | "del">("");
  const save = async () => {
    setBusy("save");
    try {
      const r = await call<{ fp: string; test: { ok: boolean; message: string } }>({ action: "set", name: s.name, value });
      setValue("");
      setShow(false);
      toast(`${LABEL[s.name]}: šifrirano i spremljeno · ${r.test.message}`, r.test.ok ? "ok" : "err");
      onDone();
    } catch (e) {
      toast((e as Error).message, "err");
    } finally {
      setBusy("");
    }
  };
  return (
    <div className="rounded-xl border border-line bg-raised/40 p-3.5">
      <div className="flex flex-wrap items-center gap-2">
        <KeyRound className="size-4 text-subtle" />
        <span className="font-medium">{LABEL[s.name]}</span>
        <code className="text-[11px] text-subtle">{s.name}</code>
        <span className="ml-auto flex gap-1">
          {s.inEnv && <Badge tone="info">iz .env.local</Badge>}
          {s.inVault ? <Badge tone="pass">Šifrirano · {s.fp}</Badge> : !s.inEnv && <Badge tone="muted">nije postavljen</Badge>}
        </span>
      </div>
      <div className="mt-2.5 flex flex-wrap gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Input
            type={show ? "text" : "password"}
            autoComplete="off"
            spellCheck={false}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder={s.inVault ? "Upiši novi ključ za zamjenu" : `Zalijepi ključ (bilo koji format; ${s.hint})`}
            className="pr-9 font-mono text-[12.5px]"
          />
          <button type="button" onClick={() => setShow(!show)} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-subtle hover:text-fg" aria-label={show ? "Sakrij" : "Prikaži"}>
            {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        </div>
        <Button size="md" variant="primary" disabled={!value.trim()} loading={busy === "save"} onClick={save} icon={<Lock className="size-4" />}>
          Šifriraj i spremi
        </Button>
        {s.inVault && (
          <>
            <Button
              loading={busy === "test"}
              onClick={async () => {
                setBusy("test");
                try {
                  const r = await call<{ test: { ok: boolean; message: string } }>({ action: "test", name: s.name });
                  toast(`${LABEL[s.name]}: ${r.test.message}`, r.test.ok ? "ok" : "err");
                } catch (e) {
                  toast((e as Error).message, "err");
                } finally {
                  setBusy("");
                }
              }}
            >
              Testiraj
            </Button>
            <Button
              variant="danger"
              loading={busy === "del"}
              icon={<Trash2 className="size-4" />}
              onClick={async () => {
                if (!confirm(`Obrisati ${LABEL[s.name]} ključ iz trezora?`)) return;
                setBusy("del");
                try {
                  await call({ action: "delete", name: s.name });
                  toast("Ključ obrisan iz trezora");
                  onDone();
                } catch (e) {
                  toast((e as Error).message, "err");
                } finally {
                  setBusy("");
                }
              }}
            >
              Obriši
            </Button>
          </>
        )}
      </div>
      {s.updatedAt && <div className="mt-1.5 text-[11px] text-subtle">Zadnja promjena: {new Date(s.updatedAt).toLocaleString("hr-HR")}</div>}
    </div>
  );
}

export function SecretsPanel() {
  const toast = useToast();
  const [m, setM] = useState<Meta | null>(null);
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const r = await fetch("/api/admin/secrets", { cache: "no-store", credentials: "same-origin" });
    if (r.ok) setM(await r.json());
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  if (!m) return null;

  const auth = async (action: "setup" | "login") => {
    if (action === "setup" && pw !== pw2) return toast("Lozinke se ne podudaraju.", "err");
    setBusy(true);
    try {
      await call({ action, password: pw });
      setPw("");
      setPw2("");
      toast(action === "setup" ? "Admin lozinka postavljena. Trezor je otključan 15 min." : "Otključano na 15 min.");
      load();
    } catch (e) {
      toast((e as Error).message, "err");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 font-display text-[18px] font-semibold">
            <ShieldCheck className="size-5 text-lime" /> API ključevi · šifrirani trezor
          </h3>
          <p className="mt-1 max-w-3xl text-[13px] text-muted">
            Ključevi se šifriraju <b>AES-256-GCM</b> (zaseban nasumični IV i autentikacijska oznaka po ključu) glavnim ključem koji se čuva izvan projekta. Samo se upisuju — vrijednost se nikad ne vraća u preglednik, ne logira i ne izvozi. Svaka promjena traži admin lozinku (scrypt) i kratku sesiju od 15 min.
          </p>
        </div>
        {m.session && (
          <Button
            icon={<LogOut className="size-4" />}
            onClick={async () => {
              await call({ action: "logout" }).catch(() => undefined);
              load();
            }}
          >
            Zaključaj
          </Button>
        )}
      </div>

      {!m.sealedOk && <div className="mb-4 rounded-lg border border-fail/30 bg-fail/10 p-3 text-[13px] text-fail">Trezor je zapečaćen drugim glavnim ključem (promijenjen SECRETS_MASTER_KEY ili master.key). Spremljeni ključevi se ne mogu otvoriti — postavi izvorni glavni ključ ili ih unesi ponovno.</div>}

      {!m.session ? (
        <div className="rounded-xl border border-line bg-raised/40 p-4">
          <div className="mb-3 flex items-center gap-2 font-medium">
            <Lock className="size-4 text-lime" /> {m.adminConfigured ? "Otključaj upravljanje ključevima" : "Postavi admin lozinku (jednom)"}
          </div>
          <div className="flex flex-wrap gap-2">
            <Input type="password" autoComplete={m.adminConfigured ? "current-password" : "new-password"} placeholder={m.adminConfigured ? "Admin lozinka" : "Nova lozinka (min. 12 znakova, 3 vrste znakova)"} value={pw} onChange={(e) => setPw(e.target.value)} className="min-w-[240px] flex-1" onKeyDown={(e) => e.key === "Enter" && m.adminConfigured && auth("login")} />
            {!m.adminConfigured && <Input type="password" autoComplete="new-password" placeholder="Ponovi lozinku" value={pw2} onChange={(e) => setPw2(e.target.value)} className="min-w-[200px] flex-1" />}
            <Button variant="primary" loading={busy} disabled={!pw} icon={<Unlock className="size-4" />} onClick={() => auth(m.adminConfigured ? "login" : "setup")}>
              {m.adminConfigured ? "Otključaj" : "Postavi i otključaj"}
            </Button>
          </div>
          <p className="mt-2 text-[11.5px] text-subtle">Nakon 5 pogrešnih pokušaja prijava se privremeno zaključava (do 15 min). Lozinka se ne može vratiti — ako je zaboraviš, obriši trezor i unesi ključeve ponovno.</p>
        </div>
      ) : (
        <div className="grid gap-3 xl:grid-cols-2">
          {m.secrets.map((s) => (
            <KeyRow key={s.name} s={s} onDone={load} />
          ))}
        </div>
      )}

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-line p-3.5 text-[12.5px]">
          <div className="mb-2 font-medium">Zaštita</div>
          <ul className="space-y-1 text-muted">
            {[
              "AES-256-GCM, AAD veže šifrat uz naziv ključa — podmetanje ili izmjena se odbija",
              "HKDF-SHA256 izvodi zasebne ključeve za šifriranje i potpis sesije",
              "Admin lozinka: scrypt (N=2¹⁵, r=8, p=1) + usporedba u konstantnom vremenu",
              "Sesija: HttpOnly, SameSite=Strict kolačić s HMAC potpisom, 15 min",
              "CSRF zaštita (provjera Origin / Sec-Fetch-Site), odgovori bez keširanja",
              "Ključevi iz .env.local imaju prednost; vrijednosti se nikad ne prikazuju",
            ].map((t) => (
              <li key={t} className="flex gap-1.5"><CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-pass" /> {t}</li>
            ))}
          </ul>
          <div className="mt-3 space-y-0.5 text-[11px] text-subtle">
            <div>Trezor: <code>{m.vaultPath}</code></div>
            <div>Glavni ključ: <code>{m.masterKeySource}</code></div>
          </div>
        </div>
        <div className="rounded-xl border border-line p-3.5 text-[12.5px]">
          <div className="mb-2 font-medium">Zapis promjena</div>
          {m.audit.length === 0 ? (
            <p className="text-muted">Još nema promjena.</p>
          ) : (
            <ul className="space-y-1">
              {m.audit.map((a, i) => (
                <li key={i} className="flex items-center gap-2 text-muted">
                  {a.action === "login_failed" ? <XCircle className="size-3.5 text-fail" /> : <CheckCircle2 className="size-3.5 text-pass" />}
                  <span className="tabular-nums text-subtle">{new Date(a.at).toLocaleString("hr-HR")}</span>
                  <span>{ACTION[a.action] ?? a.action}</span>
                  {a.name && <code className="text-[11px]">{a.name}</code>}
                  {a.fp && <span className="text-[11px] text-subtle">#{a.fp}</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Card>
  );
}
