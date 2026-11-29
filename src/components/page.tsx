import type { ReactNode } from "react";

export function PageHeader({ eyebrow, title, subtitle, actions }: { eyebrow?: string; title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="rise mb-6 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
      <div className="min-w-0">
        {eyebrow && <div className="mb-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-lime">{eyebrow}</div>}
        <h1 className="font-display text-[28px] font-bold tracking-tight md:text-[32px]">{title}</h1>
        {subtitle && <p className="mt-1.5 max-w-2xl text-[14px] leading-relaxed text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

const LABELS: Record<string, [string, string]> = {
  draft: ["Nacrt", "border-line-strong bg-raised text-muted"],
  in_progress: ["U izradi", "border-info/25 bg-info/10 text-info"],
  in_review: ["U pregledu", "border-review/25 bg-review/10 text-review"],
  demo_ready: ["Demo spreman", "border-info/25 bg-info/10 text-info"],
  ready_to_publish: ["Ready to publish", "border-pass/30 bg-pass/10 text-pass"],
};
export function StatusLabel({ status }: { status: string }) {
  const [label, cls] = LABELS[status] ?? [status, LABELS.draft[1]];
  return <span className={`rounded border px-1.5 py-0.5 text-[10.5px] font-semibold uppercase tracking-wide ${cls}`}>{label}</span>;
}
