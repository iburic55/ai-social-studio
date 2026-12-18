"use client";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Button, inputCls } from "@/components/ui";
import { Logo } from "@/components/shell";

function Login() {
  const next = useSearchParams().get("next") ?? "/";
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr("");
    const r = await fetch("/api/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ password: pw }) });
    if (r.ok) window.location.href = next.startsWith("/") ? next : "/";
    else setErr((await r.json().catch(() => ({}))).error ?? "Prijava nije uspjela.");
    setBusy(false);
  };
  return (
    <div className="fixed inset-0 z-[80] bg-ink grid place-items-center p-6">
      <form onSubmit={submit} className="w-full max-w-sm bg-white rounded-3xl p-7 shadow-2xl">
        <div className="mb-6">
          <Logo light={false} />
        </div>
        <h1 className="h-display text-3xl mb-1">Prijava</h1>
        <p className="text-sm text-muted mb-5">Unesite lozinku studija.</p>
        <input type="password" autoFocus className={inputCls} value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Lozinka" />
        {err && <p className="text-sm text-danger mt-2">{err}</p>}
        <Button className="w-full mt-4" loading={busy}>
          Prijavi se
        </Button>
      </form>
    </div>
  );
}

export default function Page() {
  return (
    <Suspense>
      <Login />
    </Suspense>
  );
}
