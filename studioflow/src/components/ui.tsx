"use client";
import { createContext, useCallback, useContext, useEffect, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { AlertTriangle, CheckCircle2, Info, Loader2, X } from "lucide-react";
import { cx } from "@/lib/util";

type Variant = "primary" | "gold" | "secondary" | "ghost" | "danger";
const VARIANTS: Record<Variant, string> = {
  primary: "bg-ink text-ivory hover:bg-ink-3 shadow-sm",
  gold: "bg-gold text-white hover:bg-[#a7824d] shadow-sm",
  secondary: "bg-white text-ink border border-line hover:border-[#d6cab6] hover:bg-sand/40",
  ghost: "text-ink hover:bg-sand/70",
  danger: "bg-white text-danger border border-[#ead2cd] hover:bg-[#fbf1ef]",
};

export function Button({ variant = "primary", size = "md", loading, icon, children, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: "sm" | "md" | "lg"; loading?: boolean; icon?: ReactNode }) {
  return (
    <button
      {...rest}
      disabled={rest.disabled || loading}
      className={cx(
        "inline-flex items-center justify-center gap-2 rounded-xl font-medium transition-colors disabled:opacity-50 whitespace-nowrap select-none",
        size === "sm" ? "h-8 px-3 text-[13px]" : size === "lg" ? "h-12 px-6 text-[15px]" : "h-10 px-4 text-sm",
        VARIANTS[variant],
        className,
      )}
    >
      {loading ? <Loader2 className="size-4 animate-spin" /> : icon}
      {children}
    </button>
  );
}

export function Badge({ children, tone = "neutral", className }: { children: ReactNode; tone?: "neutral" | "gold" | "dark" | "success" | "warn"; className?: string }) {
  const t = { neutral: "bg-sand text-ink-3", gold: "bg-gold-soft text-[#7a5a2c]", dark: "bg-ink text-ivory", success: "bg-[#e6efe7] text-success", warn: "bg-[#f7ead2] text-[#8a5d17]" }[tone];
  return <span className={cx("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium", t, className)}>{children}</span>;
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cx("size-5 animate-spin text-gold", className)} />;
}

export function PageHeader({ eyebrow, title, subtitle, actions }: { eyebrow?: string; title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between mb-6 md:mb-8">
      <div className="min-w-0">
        {eyebrow && <div className="eyebrow mb-2">{eyebrow}</div>}
        <h1 className="h-display text-[34px] md:text-[44px] leading-[1.02] text-ink">{title}</h1>
        {subtitle && <p className="mt-2 text-muted text-[15px] max-w-2xl">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2 shrink-0">{actions}</div>}
    </div>
  );
}

export function Empty({ icon, title, text, action }: { icon: ReactNode; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="card flex flex-col items-center text-center px-6 py-14">
      <div className="size-14 rounded-2xl bg-gold-soft text-gold grid place-items-center mb-4">{icon}</div>
      <div className="h-display text-2xl">{title}</div>
      {text && <p className="text-muted text-sm mt-1 max-w-md">{text}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorBox({ error, onRetry }: { error: string; onRetry?: () => void }) {
  return (
    <div className="card border-[#ead2cd] bg-[#fdf6f4] p-4 flex items-start gap-3 text-sm">
      <AlertTriangle className="size-5 text-danger shrink-0" />
      <div className="flex-1">{error}</div>
      {onRetry && (
        <Button size="sm" variant="secondary" onClick={onRetry}>
          Pokušaj ponovno
        </Button>
      )}
    </div>
  );
}

export function Modal({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-6">
      <div className="absolute inset-0 bg-ink/55 backdrop-blur-[2px]" onClick={onClose} />
      <div className={cx("relative bg-white w-full rounded-t-3xl sm:rounded-3xl shadow-2xl animate-fade-up max-h-[92vh] flex flex-col", wide ? "sm:max-w-3xl" : "sm:max-w-lg")}>
        <div className="flex items-center justify-between px-6 pt-5 pb-3">
          <div className="h-display text-2xl">{title}</div>
          <button onClick={onClose} className="size-9 rounded-full hover:bg-sand grid place-items-center" aria-label="Zatvori">
            <X className="size-5" />
          </button>
        </div>
        <div className="px-6 pb-5 overflow-y-auto">{children}</div>
        {footer && <div className="px-6 py-4 border-t border-line flex justify-end gap-2 flex-wrap">{footer}</div>}
      </div>
    </div>
  );
}

export function Field({ label, hint, children, className }: { label: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={cx("block", className)}>
      <span className="block text-[13px] font-medium text-ink-3 mb-1.5">{label}</span>
      {children}
      {hint && <span className="block text-xs text-muted mt-1">{hint}</span>}
    </label>
  );
}

export const inputCls = "w-full h-11 rounded-xl border border-line bg-white px-3.5 text-[15px] outline-none focus:border-gold focus:ring-2 focus:ring-gold/15 transition";
export const textareaCls = "w-full rounded-xl border border-line bg-white px-3.5 py-3 text-[15px] leading-relaxed outline-none focus:border-gold focus:ring-2 focus:ring-gold/15 transition resize-y";

export function Segmented<T extends string>({ value, options, onChange, className }: { value: T; options: { id: T; label: ReactNode }[]; onChange: (v: T) => void; className?: string }) {
  return (
    <div className={cx("inline-flex flex-wrap bg-sand/70 rounded-xl p-1 gap-1", className)}>
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          onClick={() => onChange(o.id)}
          className={cx("px-3 h-8 rounded-lg text-[13px] font-medium transition", value === o.id ? "bg-white shadow-sm text-ink" : "text-muted hover:text-ink")}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode }) {
  return (
    <button type="button" onClick={() => onChange(!checked)} className="flex items-center justify-between gap-3 w-full py-2 text-sm text-left">
      <span>{label}</span>
      <span className={cx("relative w-10 h-6 rounded-full transition shrink-0", checked ? "bg-gold" : "bg-line")}>
        <span className={cx("absolute top-0.5 size-5 rounded-full bg-white shadow transition-all", checked ? "left-[18px]" : "left-0.5")} />
      </span>
    </button>
  );
}

// ---------------- toasts ----------------
type Toast = { id: number; text: string; tone: "ok" | "err" | "info" };
const ToastCtx = createContext<(text: string, tone?: Toast["tone"]) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [list, setList] = useState<Toast[]>([]);
  const push = useCallback((text: string, tone: Toast["tone"] = "ok") => {
    const id = Date.now() + Math.random();
    setList((l) => [...l, { id, text, tone }]);
    setTimeout(() => setList((l) => l.filter((t) => t.id !== id)), tone === "err" ? 7000 : 3500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="fixed z-[60] bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 flex flex-col gap-2 w-[min(92vw,440px)] pointer-events-none">
        {list.map((t) => (
          <div key={t.id} className="pointer-events-auto animate-fade-up bg-ink text-ivory rounded-2xl px-4 py-3 shadow-xl flex items-start gap-3 text-sm">
            {t.tone === "ok" ? <CheckCircle2 className="size-5 text-gold-2 shrink-0" /> : t.tone === "err" ? <AlertTriangle className="size-5 text-[#f0a493] shrink-0" /> : <Info className="size-5 text-gold-2 shrink-0" />}
            <span className="leading-snug">{t.text}</span>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

// ---------------- confirm ----------------
export function useConfirm() {
  const [state, setState] = useState<{ title: string; text: string; action: string; resolve: (v: boolean) => void } | null>(null);
  const confirm = (title: string, text: string, action = "Obriši") => new Promise<boolean>((resolve) => setState({ title, text, action, resolve }));
  const close = (v: boolean) => {
    state?.resolve(v);
    setState(null);
  };
  const node = (
    <Modal
      open={!!state}
      onClose={() => close(false)}
      title={state?.title ?? ""}
      footer={
        <>
          <Button variant="secondary" onClick={() => close(false)}>
            Odustani
          </Button>
          <Button variant="danger" onClick={() => close(true)} className="!bg-danger !text-white !border-danger">
            {state?.action}
          </Button>
        </>
      }
    >
      <p className="text-muted text-[15px]">{state?.text}</p>
    </Modal>
  );
  return { confirm, node };
}
