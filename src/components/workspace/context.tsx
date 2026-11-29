"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { StageKey } from "@/lib/domain/schemas";
import type { WorkspaceView } from "@/lib/services/workspace";
import { api, useToast } from "@/components/ui";

export type WS = WorkspaceView;
type Ctx = {
  data: WS;
  reload: () => Promise<void>;
  run: (stage: StageKey, opts?: Record<string, unknown>) => Promise<boolean>;
  running: Set<string>;
  /** bumps whenever slides may need re-rendering */
  renderKey: number;
};
const WorkspaceCtx = createContext<Ctx | null>(null);

export function WorkspaceProvider({ id, initial, children }: { id: string; initial: WS; children: ReactNode }) {
  const [data, setData] = useState(initial);
  const [running, setRunning] = useState<Set<string>>(new Set());
  const [renderKey, setRenderKey] = useState(0);
  const toast = useToast();
  const mounted = useRef(true);
  useEffect(() => () => void (mounted.current = false), []);

  const reload = useCallback(async () => {
    const d = await api<WS>(`/api/campaigns/${id}`);
    if (mounted.current) {
      setData(d);
      setRenderKey((k) => k + 1);
    }
  }, [id]);

  // returning to this tab (e.g. after adding products on the brand page) refreshes the campaign quietly;
  // slide images are not re-rendered and unsaved editor text is kept (editors hold their own state)
  const busy = running.size > 0;
  useEffect(() => {
    const onBack = () => {
      if (document.visibilityState !== "visible" || busy) return;
      api<WS>(`/api/campaigns/${id}`)
        .then((d) => mounted.current && setData(d))
        .catch(() => undefined);
    };
    window.addEventListener("focus", onBack);
    document.addEventListener("visibilitychange", onBack);
    return () => {
      window.removeEventListener("focus", onBack);
      document.removeEventListener("visibilitychange", onBack);
    };
  }, [id, busy]);

  const run = useCallback(
    async (stage: StageKey, opts: Record<string, unknown> = {}) => {
      if (stage === "carousel") {
        const edited = data.slides.filter((sl) => sl.version > 1 && (!opts.conceptId || sl.conceptId === opts.conceptId)).length;
        if (edited && typeof window !== "undefined" && !window.confirm(`${edited} slajd(ova) ima ručne izmjene. Ponovno slaganje karusela zamijenit će ih novom verzijom iz AI copyja (stare verzije ostaju u povijesti). Nastaviti?`)) return false;
      }
      const key = `${stage}:${opts.conceptId ?? ""}:${opts.slideId ?? ""}`;
      setRunning((s) => new Set(s).add(key).add(stage));
      try {
        const r = await api<{ status: string; mode: string; warnings: string[] }>(`/api/campaigns/${id}/stages/${stage}`, { method: "POST", json: opts });
        toast(`${stage.replace("_", " ")}: završeno${r.mode === "mock" ? " (MOCK)" : ""}${r.warnings.length ? ` · ${r.warnings.length} upozorenja` : ""}`);
        return true;
      } catch (e) {
        toast((e as Error).message, "err");
        return false;
      } finally {
        setRunning((s) => {
          const n = new Set(s);
          n.delete(key);
          n.delete(stage);
          return n;
        });
        await reload().catch(() => undefined);
      }
    },
    [id, reload, toast, data.slides],
  );

  return <WorkspaceCtx.Provider value={{ data, reload, run, running, renderKey }}>{children}</WorkspaceCtx.Provider>;
}

export function useWS() {
  const c = useContext(WorkspaceCtx);
  if (!c) throw new Error("useWS outside provider");
  return c;
}

export const slideSrc = (slideId: string, version: number, renderKey: number, extra = "") => `/api/slides/${slideId}/render?v=${version}.${renderKey}${extra}`;
