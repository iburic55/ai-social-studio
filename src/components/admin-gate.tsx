"use client";
import { useEffect, useMemo, useState } from "react";
import { Eye, EyeOff, KeyRound, Lock, LogOut, ShieldCheck, Timer, Unlock } from "lucide-react";
import { Button, Input, cx, useToast } from "./ui";

async function call<T = unknown>(body: unknown): Promise<T> {
  const r = await fetch("/api/admin/secrets", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), credentials: "same-origin", cache: "no-store" });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error ?? `HTTP ${r.status}`), { status: r.status, details: j.details });
  return j as T;
}

/** Live strength meter — mirrors the server policy (server is the authority). */
function strength(pw: string) {
  const checks = [
    { ok: pw.length >= 12, label: "12+ znakova" },
    { ok: /[a-z]/.test(pw) && /[A-Z]/.test(pw), label: "mala i velika slova" },
    { ok: /\d/.test(pw), label: "brojka" },
    { ok: /[^A-Za-z0-9]/.test(pw), label: "simbol" },
  ];
  const score = checks.filter((c) => c.ok).length + (pw.length >= 16 ? 1 : 0);
  return { checks, score: Math.min(score, 5) };
}

function PasswordInput({ value, onChange, placeholder, autoComplete, autoFocus, onEnter }: { value: string; onChange: (v: string) => void; placeholder: string; autoComplete: string; autoFocus?: boolean; onEnter?: () => void }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input type={show ? "text" : "password"} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} autoComplete={autoComplete} autoFocus={autoFocus} spellCheck={false} className="h-11 pr-10" onKeyDown={(e) => e.key === "Enter" && onEnter?.()} />
      <button type="button" onClick={() => setShow(!show)} className="absolute right-3 top-1/2 -translate-y-1/2 text-subtle hover:text-fg" aria-label={show ? "Sakrij lozinku" : "Prikaži lozinku"}>
        {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  );
}

function Meter({ pw }: { pw: string }) {
  const s = useMemo(() => strength(pw), [pw]);
  const tone = s.score <= 2 ? "bg-fail" : s.score <= 3 ? "bg-review" : "bg-pass";
  return (
    <div className="space-y-1.5">
      <div className="flex gap-1">
        {[0, 1, 2, 3, 4].map((i) => (
          <span key={i} className={cx("h-1.5 flex-1 rounded-full transition", i < s.score ? tone : "bg-raised")} />
        ))}
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11.5px]">
        {s.checks.map((c) => (
          <span key={c.label} className={c.ok ? "text-pass" : "text-subtle"}>{c.ok ? "✓" : "○"} {c.label}</span>
        ))}
      </div>
    </div>
  );
}

/** Full-page lock screen for /admin: first-run password setup or login. */
export function AdminGate({ configured, lockedForMs = 0 }: { configured: boolean; lockedForMs?: number }) {
  const toast = useToast();
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [lockUntil, setLockUntil] = useState(() => (lockedForMs ? Date.now() + lockedForMs : 0));
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!lockUntil) return;
    const h = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(h);
  }, [lockUntil]);
  const locked = lockUntil > now;

  const submit = async () => {
    if (!pw || busy || locked) return;
    if (!configured && pw !== pw2) return setErr("Lozinke se ne podudaraju.");
    setBusy(true);
    setErr("");
    try {
      await call({ action: configured ? "login" : "setup", password: pw });
      toast(configured ? "Prijavljen si u admin." : "Admin lozinka postavljena.");
      window.location.reload();
    } catch (e) {
      const x = e as Error & { status?: number; details?: { retryInMs?: number } };
      if (x.details?.retryInMs) setLockUntil(Date.now() + x.details.retryInMs);
      setErr(x.message);
      setPw("");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-[78vh] place-items-center">
      <div className="glow-border w-full max-w-md rounded-3xl border border-line bg-panel p-7 shadow-2xl">
        <div className="mb-5 flex items-center gap-3">
          <span className="grid size-12 place-items-center rounded-2xl bg-gradient-to-br from-lime to-info text-on-accent shadow-lg">
            {configured ? <Lock className="size-6" /> : <KeyRound className="size-6" />}
          </span>
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-lime">Admin</div>
            <h1 className="font-display text-2xl font-bold tracking-tight">{configured ? "Zaštićen pristup" : "Postavi admin lozinku"}</h1>
          </div>
        </div>
        <p className="mb-5 text-[13.5px] leading-relaxed text-muted">
          {configured ? "Admin panel (limiti, potrošnja, API ključevi) otključava se admin lozinkom. Sesija istječe nakon 15 min neaktivnosti." : "Prvo pokretanje: lozinka štiti admin panel i šifrirani trezor API ključeva. Ne može se vratiti — zapiši je u upravitelj lozinki."}
        </p>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <PasswordInput value={pw} onChange={setPw} placeholder={configured ? "Admin lozinka" : "Nova lozinka"} autoComplete={configured ? "current-password" : "new-password"} autoFocus onEnter={configured ? submit : undefined} />
          {!configured && (
            <>
              <PasswordInput value={pw2} onChange={setPw2} placeholder="Ponovi lozinku" autoComplete="new-password" />
              <Meter pw={pw} />
            </>
          )}
          {err && <div className="rounded-lg border border-fail/30 bg-fail/10 px-3 py-2 text-[13px] text-fail">{err}</div>}
          {locked && (
            <div className="flex items-center gap-2 rounded-lg border border-review/30 bg-review/10 px-3 py-2 text-[13px] text-review">
              <Timer className="size-4" /> Zaključano još {Math.ceil((lockUntil - now) / 1000)} s
            </div>
          )}
          <Button type="submit" variant="primary" className="h-11 w-full" loading={busy} disabled={!pw || locked} icon={<Unlock className="size-4" />}>
            {configured ? "Otključaj admin" : "Postavi lozinku i uđi"}
          </Button>
        </form>
        <ul className="mt-5 grid grid-cols-2 gap-x-3 gap-y-1.5 border-t border-line pt-4 text-[11.5px] text-subtle">
          {["scrypt hash (N=2¹⁵)", "5 pokušaja → zaključavanje", "HttpOnly + SameSite=Strict", "opoziv sesije pri odjavi"].map((t) => (
            <li key={t} className="flex items-center gap-1.5"><ShieldCheck className="size-3.5 text-pass" /> {t}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** Session strip at the top of the admin page: idle countdown, change password, log out. */
export function AdminSessionBar({ remainingMs }: { remainingMs: number }) {
  const toast = useToast();
  const [until, setUntil] = useState(() => Date.now() + remainingMs);
  const [now, setNow] = useState(() => Date.now());
  const [change, setChange] = useState(false);
  const [cur, setCur] = useState("");
  const [next, setNext] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const h = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(h);
  }, []);
  // any activity on the page (the dashboard polls every 5 s) extends the server-side idle window
  useEffect(() => {
    const bump = () => setUntil(Date.now() + 15 * 60_000);
    window.addEventListener("admin:activity", bump);
    return () => window.removeEventListener("admin:activity", bump);
  }, []);
  const left = Math.max(0, until - now);
  useEffect(() => {
    if (left === 0) window.location.reload();
  }, [left]);
  const mm = Math.floor(left / 60000);
  const ss = Math.floor((left % 60000) / 1000);

  return (
    <div className="mb-6 rounded-2xl border border-line bg-panel/70 px-4 py-3">
      <div className="flex flex-wrap items-center gap-3 text-[13px]">
        <span className="flex items-center gap-2 text-pass"><ShieldCheck className="size-4" /> Prijavljen kao admin</span>
        <span className="flex items-center gap-1.5 text-subtle"><Timer className="size-3.5" /> sesija istječe za {mm}:{String(ss).padStart(2, "0")} neaktivnosti</span>
        <span className="ml-auto flex gap-2">
          <Button size="sm" variant="ghost" icon={<KeyRound className="size-3.5" />} onClick={() => setChange(!change)}>
            Promijeni lozinku
          </Button>
          <Button
            size="sm"
            icon={<LogOut className="size-3.5" />}
            onClick={async () => {
              await call({ action: "logout" }).catch(() => undefined);
              window.location.reload();
            }}
          >
            Odjava
          </Button>
        </span>
      </div>
      {change && (
        <form
          className="mt-3 grid gap-2 border-t border-line pt-3 md:grid-cols-[1fr_1fr_auto]"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              await call({ action: "change_password", current: cur, next });
              toast("Lozinka promijenjena. Sve ostale sesije su odjavljene.");
              setCur("");
              setNext("");
              setChange(false);
            } catch (x) {
              toast((x as Error).message, "err");
            } finally {
              setBusy(false);
            }
          }}
        >
          <PasswordInput value={cur} onChange={setCur} placeholder="Trenutna lozinka" autoComplete="current-password" />
          <div className="space-y-1.5">
            <PasswordInput value={next} onChange={setNext} placeholder="Nova lozinka" autoComplete="new-password" />
            {next && <Meter pw={next} />}
          </div>
          <Button type="submit" variant="primary" className="h-11" loading={busy} disabled={!cur || !next}>
            Spremi
          </Button>
        </form>
      )}
    </div>
  );
}
