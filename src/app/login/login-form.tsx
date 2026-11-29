"use client";
import { useState } from "react";
import { createBrowserClient } from "@supabase/ssr";
import { Button, Field, Input, Notice } from "@/components/ui";

/** Supabase email+password auth. The anon key is public by design; RLS protects the data. */
export function LoginForm({ url, anonKey }: { url: string; anonKey: string }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<"in" | "up">("in");
  const [msg, setMsg] = useState<{ tone: "danger" | "success"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="mt-5 space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setMsg(null);
        const sb = createBrowserClient(url, anonKey);
        const { error } = mode === "in" ? await sb.auth.signInWithPassword({ email, password }) : await sb.auth.signUp({ email, password });
        setBusy(false);
        if (error) setMsg({ tone: "danger", text: error.message });
        else if (mode === "up") setMsg({ tone: "success", text: "Račun kreiran. Potvrdi e-mail ako je potvrda uključena, zatim se prijavi." });
        else window.location.href = "/";
      }}
    >
      <Field label="E-mail"><Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
      <Field label="Lozinka"><Input type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <Button type="submit" variant="primary" className="w-full" loading={busy}>{mode === "in" ? "Prijavi se" : "Registriraj se"}</Button>
      {/* sign-up only when explicitly allowed (hosted demo = owner account only) */}
      {process.env.NEXT_PUBLIC_ALLOW_SIGNUP === "1" && (
        <button type="button" className="w-full text-center text-[13px] text-muted hover:text-lime" onClick={() => setMode(mode === "in" ? "up" : "in")}>
          {mode === "in" ? "Nemaš račun? Registracija" : "Imaš račun? Prijava"}
        </button>
      )}
    </form>
  );
}
