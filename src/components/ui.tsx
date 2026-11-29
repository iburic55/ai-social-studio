"use client";
import { clsx } from "clsx";
import { Loader2 } from "lucide-react";
import { createContext, useCallback, useContext, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";

export const cx = clsx;

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "ghost" | "danger"; size?: "sm" | "md"; loading?: boolean; icon?: ReactNode };
export function Button({ variant = "secondary", size = "md", loading, icon, className, children, disabled, ...rest }: BtnProps) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      className={cx(
        "focus-ring inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap",
        size === "sm" ? "h-8 px-3 text-[13px]" : "h-10 px-4 text-sm",
        variant === "primary" && "bg-lime text-on-accent hover:bg-lime-hover",
        variant === "secondary" && "border border-line-strong bg-raised text-fg hover:border-subtle hover:bg-hover",
        variant === "ghost" && "text-muted hover:bg-raised hover:text-fg",
        variant === "danger" && "border border-fail/30 bg-fail/10 text-fail hover:bg-fail/20",
        className,
      )}
    >
      {loading ? <Loader2 className="size-4 animate-spin" /> : icon}
      {children}
    </button>
  );
}

export function Card({ className, children, ...rest }: { className?: string; children: ReactNode } & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...rest} className={cx("rounded-xl border border-line bg-panel", className)}>
      {children}
    </div>
  );
}

export function CardHeader({ title, subtitle, eyebrow, actions }: { title: ReactNode; subtitle?: ReactNode; eyebrow?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4">
      <div className="min-w-0">
        {eyebrow && <div className="mb-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-lime">{eyebrow}</div>}
        <h3 className="font-display text-[17px] font-semibold tracking-tight">{title}</h3>
        {subtitle && <p className="mt-0.5 text-[13px] text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

const BADGE: Record<string, string> = {
  lime: "bg-lime/12 text-lime border-lime/25",
  pass: "bg-pass/10 text-pass border-pass/25",
  fail: "bg-fail/10 text-fail border-fail/25",
  review: "bg-review/10 text-review border-review/25",
  info: "bg-info/10 text-info border-info/25",
  muted: "bg-raised text-muted border-line-strong",
};
export function Badge({ tone = "muted", children, className }: { tone?: keyof typeof BADGE; children: ReactNode; className?: string }) {
  return <span className={cx("inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide", BADGE[tone], className)}>{children}</span>;
}

export function QABadge({ status }: { status: "PASS" | "FAIL" | "HUMAN_REVIEW" }) {
  return <Badge tone={status === "PASS" ? "pass" : status === "FAIL" ? "fail" : "review"}>{status === "HUMAN_REVIEW" ? "Human review" : status}</Badge>;
}

export function ModeBadge({ mode }: { mode: string }) {
  const map: Record<string, [string, keyof typeof BADGE]> = {
    live: ["AI · live", "lime"],
    mock: ["Mock · bez AI", "review"],
    demo: ["Demo sadržaj", "info"],
    deterministic: ["Pravila", "muted"],
    human: ["Ručno", "muted"],
  };
  const [label, tone] = map[mode] ?? [mode, "muted"];
  return <Badge tone={tone}>{label}</Badge>;
}

export function Field({ label, hint, children, className }: { label: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={cx("block", className)}>
      <span className="mb-1.5 block text-[12px] font-medium text-muted">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11.5px] text-subtle">{hint}</span>}
    </label>
  );
}

const inputCls = "focus-ring w-full rounded-lg border border-line-strong bg-ink px-3 py-2 text-sm text-fg placeholder:text-subtle hover:border-subtle";
export const Input = (p: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={cx(inputCls, "h-10", p.className)} />;
export const Textarea = (p: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea {...p} className={cx(inputCls, "min-h-[88px] leading-relaxed", p.className)} />;
export const Select = (p: SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} className={cx(inputCls, "h-10", p.className)} />;

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-line-strong px-6 py-12 text-center">
      <div className="font-display text-base font-semibold">{title}</div>
      {children && <div className="mt-1 max-w-md text-sm text-muted">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Notice({ tone = "info", children, className }: { tone?: "info" | "warn" | "danger" | "success"; children: ReactNode; className?: string }) {
  return (
    <div
      className={cx(
        "rounded-lg border px-3.5 py-2.5 text-[13px] leading-relaxed",
        tone === "info" && "border-info/20 bg-info/5 text-info",
        tone === "warn" && "border-review/25 bg-review/5 text-review",
        tone === "danger" && "border-fail/25 bg-fail/5 text-fail",
        tone === "success" && "border-pass/25 bg-pass/5 text-pass",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function Progress({ value, className }: { value: number; className?: string }) {
  return (
    <div className={cx("h-1.5 w-full overflow-hidden rounded-full bg-raised", className)}>
      <div className="h-full rounded-full bg-lime transition-all" style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  );
}

/* ───────── toast ───────── */
type Toast = { id: number; text: string; tone: "ok" | "err" };
const ToastCtx = createContext<(text: string, tone?: "ok" | "err") => void>(() => undefined);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((text: string, tone: "ok" | "err" = "ok") => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x, { id, text, tone }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), tone === "err" ? 7000 : 3200);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed bottom-24 right-4 z-[80] lg:bottom-5 lg:right-5 flex w-[min(420px,calc(100vw-2.5rem))] flex-col gap-2">
        {items.map((t) => (
          <div key={t.id} className={cx("pointer-events-auto rounded-lg border px-4 py-3 text-sm shadow-2xl backdrop-blur", t.tone === "ok" ? "border-lime/30 bg-panel/95 text-lime" : "border-fail/30 bg-panel/95 text-fail")}>
            {t.text}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

/* ───────── fetch helper ───────── */
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public details?: unknown,
  ) {
    super(message);
  }
}
export async function api<T = unknown>(url: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: init?.json !== undefined ? { "content-type": "application/json", ...(init?.headers ?? {}) } : init?.headers,
    body: init?.json !== undefined ? JSON.stringify(init.json) : init?.body,
  });
  const text = await res.text();
  const data = text ? (() => { try { return JSON.parse(text); } catch { return { error: text }; } })() : null;
  if (!res.ok) throw new ApiError(data?.error ?? `HTTP ${res.status}`, res.status, data?.details);
  return data as T;
}

export function useReviewer() {
  const [name, setName] = useState(() => {
    if (typeof window === "undefined") return "";
    try {
      return localStorage.getItem("ass.reviewer") ?? "";
    } catch {
      return "";
    }
  });
  const save = (v: string) => {
    setName(v);
    try {
      localStorage.setItem("ass.reviewer", v);
    } catch {
      /* ignore */
    }
  };
  return [name, save] as const;
}
