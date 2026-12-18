"use client";
import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { FolderOpen, Plus, Search } from "lucide-react";
import { Button, Empty, ErrorBox, PageHeader, Segmented, Spinner, inputCls } from "@/components/ui";
import { NewProjectDialog } from "@/components/project-dialog";
import { Thumb } from "@/components/thumbs";
import { useApi } from "@/lib/client";
import { CATEGORIES, catLabel } from "@/lib/catalog";
import type { Overview } from "@/lib/overview";
import { relTime } from "@/lib/util";

function Projects() {
  const params = useSearchParams();
  const { data, error, reload } = useApi<Overview>("/api/overview");
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<string>("all");
  useEffect(() => {
    if (params.get("new")) setOpen(true);
  }, [params]);

  const list = (data?.projects ?? []).filter((p) => (cat === "all" || p.category === cat) && p.name.toLowerCase().includes(q.toLowerCase()));

  return (
    <div className="animate-fade-up">
      <PageHeader
        eyebrow="Galerije"
        title="Moji projekti"
        subtitle="Svako fotografiranje je projekt: fotografije, odabir i sve objave na jednom mjestu."
        actions={
          <Button icon={<Plus className="size-4" />} onClick={() => setOpen(true)}>
            Novi projekt
          </Button>
        }
      />
      <div className="flex flex-col md:flex-row gap-3 mb-6">
        <div className="relative md:w-72">
          <Search className="size-4 absolute left-3.5 top-3.5 text-muted" />
          <input className={inputCls + " pl-10"} placeholder="Traži projekt…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <Segmented value={cat} onChange={setCat} options={[{ id: "all", label: "Sve" }, ...CATEGORIES.map((c) => ({ id: c.id, label: c.label }))]} />
      </div>
      {error && <ErrorBox error={error} onRetry={reload} />}
      {!data && !error && <Spinner />}
      {data && list.length === 0 && (
        <Empty
          icon={<FolderOpen className="size-6" />}
          title={data.projects.length ? "Nema rezultata" : "Još nema projekata"}
          text={data.projects.length ? "Promijenite filter ili pojam pretrage." : "Kreirajte prvi projekt i učitajte fotografije sa snimanja."}
          action={
            !data.projects.length && (
              <Button onClick={() => setOpen(true)} icon={<Plus className="size-4" />}>
                Novi projekt
              </Button>
            )
          }
        />
      )}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3 md:gap-5">
        {list.map((p) => {
          const n = data!.counts[p.id];
          const posts = data!.contents.filter((c) => c.projectId === p.id).length;
          return (
            <Link key={p.id} href={`/projects/${p.id}`} className="group card overflow-hidden hover:shadow-lg transition">
              <div className="aspect-[4/3] overflow-hidden">
                <Thumb id={data!.thumbs[p.id]} className="w-full h-full group-hover:scale-[1.03] transition duration-500" />
              </div>
              <div className="p-4">
                <div className="eyebrow !text-[10px]">{catLabel(p.category)}</div>
                <div className="font-medium mt-1 truncate">{p.name}</div>
                <div className="text-xs text-muted mt-1">
                  {n?.photos ?? 0} fotografija{n?.videos ? ` · ${n.videos} videa` : ""} · {posts} objava · {relTime(p.updatedAt)}
                </div>
              </div>
            </Link>
          );
        })}
      </div>
      <NewProjectDialog open={open} onClose={() => setOpen(false)} />
    </div>
  );
}

export default function Page() {
  return (
    <Suspense>
      <Projects />
    </Suspense>
  );
}
