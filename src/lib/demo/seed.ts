/**
 * GymBeam Hrvatska demonstration project.
 *
 * - Brand/product facts come from `gymbeam-snapshot.json` (public data extracted from gymbeam.hr).
 * - The three concepts and their copy are CURATED DEMO CONTENT (origin "demo"), written for this
 *   demonstration — they are not AI output and are NOT approved by GymBeam.
 * - Visual production, QA and export run through the real pipeline (orchestrator).
 */
import type { AppContext } from "@/lib/context";
import type { AISlide } from "@/lib/ai/schemas";
import type { BrandIntelligence, Claim, ContentConcept, Source, Statement } from "@/lib/domain/schemas";
import { runStage } from "@/lib/ai/orchestrator";
import { importOfficialImage } from "@/lib/services/sources";
import type { Providers } from "@/lib/ai/providers";
import { newId, nowIso } from "@/lib/util/ids";
import snapshot from "./gymbeam-snapshot.json";

export const DEMO_DISCLAIMER =
  "DEMONSTRACIJSKI PROJEKT — koncepti, copy i vizuali izrađeni su za demonstraciju AI Social Studija i NISU odobreni od GymBeama. Podaci o proizvodima preuzeti su s javnih stranica gymbeam.hr na navedeni datum i moraju se ponovno provjeriti prije bilo kakve objave.";

const INSTAGRAM_BLOCK_MSG =
  "Platforma zahtijeva prijavu / ne dopušta automatizirani dohvat. Za analizu feeda potreban je službeni API (Meta Graph API) ili ručno dodani primjeri objava.";

type DemoConcept = Omit<ContentConcept, "id" | "campaignId" | "order" | "status" | "approvedBy" | "approvedAt" | "scheduledAt" | "brandFit" | "origin" | "version" | "createdAt" | "updatedAt" | "productIds" | "claims"> & {
  productKeys: string[];
  claims: (Omit<Claim, "sourceIds" | "productId"> & { productKey: string })[];
  caption: string;
  altText: string;
  slides: AISlide[];
};

const TAGS = ["#GymBeam", "#GymBeamHR"];

export const DEMO_CONCEPTS: DemoConcept[] = [
  {
    title: "Protein, bez kompliciranja",
    marketingObjective: "Edukacija i spremanja: pomoći publici da samostalno čita deklaraciju proteina.",
    targetAudience: "Rekreativci i aktivni vježbači 18–35 koji biraju svoj prvi ili sljedeći protein.",
    funnelStage: "awareness",
    creativeConcept: "Edukativni karusel „vodič kroz deklaraciju”: tri stvari koje se provjeravaju prije kupnje, uz službeni primjer.",
    hook: "Protein, bez kompliciranja.",
    keyMessage: "Prije kupnje provjeri veličinu porcije, količinu proteina po porciji i popis sastojaka — i uspoređuj proizvode na istoj osnovi.",
    format: "carousel",
    cta: "Spremi objavu za sljedeću kupnju.",
    hashtags: [...TAGS, "#Proteini", "#FitnessHrvatska"],
    kpi: "Stopa spremanja (saves / reach) — hipoteza; usporediti s medijanom profila 7 dana nakon objave.",
    visualConcept: "Tamni studio s lime svjetlosnim tragom; službeni packshot Just Whey kao nepromijenjen sloj; editorial tipografija s puno negativnog prostora.",
    productKeys: ["just_whey"],
    claims: [
      { text: "Veličina doze: 30 g", type: "usage", productKey: "just_whey" },
      { text: "1 mjerica (30 g) s 200–300 ml vode", type: "usage", productKey: "just_whey" },
    ],
    caption:
      "Protein nije samo okus i dizajn pakiranja. 👀\n\nPrije kupnje pogledaj deklaraciju i provjeri tri stvari:\n1. veličinu porcije\n2. količinu proteina po porciji\n3. popis sastojaka i alergene\n\nRazličiti proizvodi imaju različite porcije, zato ih uspoređuj na istoj osnovi — po istoj količini proizvoda ili po istoj porciji.\n\nSpremi objavu za sljedeću kupnju.\n\n#GymBeam #GymBeamHR #Proteini #FitnessHrvatska",
    altText: "Karusel na tamnoj pozadini s lime akcentima. Prvi slajd: naslov „Protein, bez kompliciranja.” uz službenu fotografiju pakiranja Just Whey Gourmet Vanilla 1000 g.",
    slides: [
      { layout: "hero", kicker: "Vodič za deklaraciju", headline: "Protein, bez kompliciranja.", body: "Tri stvari koje vrijedi provjeriti prije kupnje.", ctaText: "", useProduct: true },
      { layout: "checklist", kicker: "Na deklaraciji provjeri", headline: "Prije kupnje, pogledaj:", body: "Veličinu porcije u gramima\nKoličinu proteina po porciji\nPopis sastojaka i alergene", ctaText: "", useProduct: false },
      { layout: "statement", kicker: "Usporedi pošteno", headline: "Uspoređuj na istoj osnovi.", body: "Različiti proizvodi imaju različite porcije. Usporedi vrijednosti po istoj količini ili po istoj porciji.", ctaText: "", useProduct: false },
      { layout: "product", kicker: "Primjer sa službene stranice", headline: "Just Whey", body: "Veličina doze: 30 g\nUpotreba: 1 mjerica (30 g) s 200–300 ml vode\nVarijanta: 1000 g · Gourmet Vanilla", ctaText: "", useProduct: true },
      { layout: "cta", kicker: "", headline: "Spremi za sljedeću kupnju.", body: "Detalji i deklaracija: gymbeam.hr", ctaText: "Spremi objavu", useProduct: false },
    ],
  },
  {
    title: "Snaga je u rutini",
    marketingObjective: "Angažman: potaknuti razgovor o održavanju trening rutine i edukaciju o pravilnoj upotrebi kreatina.",
    targetAudience: "Vježbači koji treniraju snagu 2–4 puta tjedno i traže dosljednost.",
    funnelStage: "engagement",
    creativeConcept: "Karusel koji rutinu stavlja ispred „prečaca”: male navike, službene upute za kreatin i pitanje zajednici.",
    hook: "Snaga je u rutini.",
    keyMessage: "Napredak u treningu snage gradi se dosljednošću. Ako koristiš kreatin monohidrat, drži se uputa s deklaracije svoje varijante.",
    format: "carousel",
    cta: "Koji dio rutine najteže održavaš? Napiši u komentar.",
    hashtags: [...TAGS, "#Kreatin", "#TreningSnage"],
    kpi: "Komentari i spremanja na 1.000 dosega — hipoteza; pratiti teme komentara za buduće objave.",
    visualConcept: "Dinamični lime svjetlosni tragovi u tamnoj teretani; bez prepoznatljivih lica; službeni packshot kreatina samo na slajdu s uputama.",
    productKeys: ["creatine"],
    claims: [
      { text: "Dnevna doza: 5 g (1 mjerica)", type: "usage", productKey: "creatine" },
      { text: "Pomiješati s 250 ml vode", type: "usage", productKey: "creatine" },
      { text: "Ne prekoračiti 5 g dnevno", type: "usage", productKey: "creatine" },
    ],
    caption:
      "Snaga se ne gradi u jednom treningu, nego u svakom sljedećem. 💪\n\nAko u rutinu uključuješ kreatin monohidrat, drži se uputa s deklaracije baš svoje varijante — za 100% Kreatin Monohidrat bez okusa to je 5 g dnevno, jedna mjerica pomiješana s 250 ml vode.\n\nKreatin nije prečac: rutina, prehrana i odmor rade zajedno.\n\nKoji dio rutine najteže održavaš — trening, prehranu ili san? Napiši u komentar. 👇\n\n#GymBeam #GymBeamHR #Kreatin #TreningSnage",
    altText: "Karusel na tamnoj pozadini sa svjetlosnim tragovima. Naslov „Snaga je u rutini.”; slajd s uputama prikazuje službeno pakiranje 100% Kreatin Monohidrat 1000 g bez okusa.",
    slides: [
      { layout: "hero", kicker: "Trening snage", headline: "Snaga je u rutini.", body: "Ne u jednom savršenom treningu — nego u svakom sljedećem.", ctaText: "", useProduct: false },
      { layout: "checklist", kicker: "Rutina u praksi", headline: "Male stvari, svaki tjedan.", body: "Planiraj treninge unaprijed\nZapisuj opterećenje i serije\nOdmor i san ubroji u plan", ctaText: "", useProduct: false },
      { layout: "product", kicker: "Sa službene deklaracije", headline: "100% Kreatin Monohidrat", body: "Dnevna doza: 5 g (1 mjerica)\nPomiješati s 250 ml vode\nNe prekoračiti 5 g dnevno\nVarijanta: 1000 g · bez okusa", ctaText: "", useProduct: true },
      { layout: "statement", kicker: "Pravilo", headline: "Dosljednost prije savršenstva.", body: "Kreatin nije prečac. Rutina, prehrana i odmor rade zajedno.", ctaText: "", useProduct: false },
      { layout: "cta", kicker: "", headline: "Što ti je najteže održati?", body: "Trening, prehrana ili san?", ctaText: "Napiši u komentar", useProduct: false },
    ],
  },
  {
    title: "Tvoj trening. Tvoj ritual.",
    marketingObjective: "Razmatranje proizvoda: pozicionirati pripremu za trening kao osobni ritual i usmjeriti na službenu stranicu.",
    targetAudience: "Aktivni vježbači koji već imaju rutinu i razmatraju proteinski dodatak.",
    funnelStage: "consideration",
    creativeConcept: "Mirna lifestyle objava (feed + story): priprema za trening kao osobni ritual, bez tvrdnji o učinku.",
    hook: "Tvoj trening. Tvoj ritual.",
    keyMessage: "Trening počinje prije prvog ponavljanja — pripremom koja odgovara tebi.",
    format: "single",
    cta: "Istraži ponudu i detalje proizvoda na gymbeam.hr.",
    hashtags: [...TAGS, "#FitnessRutina", "#GymLifestyle"],
    kpi: "Posjeti profilu i klikovi na link u bio — hipoteza.",
    visualConcept: "Rano jutro, tamni ton, torba za trening i ručnik u mekom fokusu; službeni packshot Just Whey kao zaseban sloj.",
    productKeys: ["just_whey"],
    claims: [],
    caption:
      "Trening počinje i prije prvog ponavljanja — pripremom, planom i rutinom koja ti odgovara. 🎒\n\nShaker, ručnik, obrok i dodaci koje odabereš prema vlastitim potrebama dio su tvoje pripreme. Bez prečaca i bez velikih obećanja.\n\nIstraži ponudu i detalje proizvoda na gymbeam.hr.\n\n#GymBeam #GymBeamHR #FitnessRutina #GymLifestyle",
    altText: "Tamna, mirna scena pripreme za trening s naslovom „Tvoj trening. Tvoj ritual.” i službenom fotografijom pakiranja Just Whey.",
    slides: [{ layout: "hero", kicker: "Priprema", headline: "Tvoj trening. Tvoj ritual.", body: "Shaker, plan i navike koje odgovaraju tebi.", ctaText: "", useProduct: true }],
  },
];

function demoIntelligence(home: Source, productSources: Record<string, Source>): BrandIntelligence {
  const line = (k: string) => home.excerpt.split("\n").find((l) => l.startsWith(`${k}: `))?.slice(k.length + 2) ?? "";
  const ps = Object.values(productSources).map((s) => s.id);
  const st = (text: string, kind: Statement["kind"], sourceIds: string[] = [], confidence: Statement["confidence"] = "medium"): Statement => ({ text, kind, sourceIds, confidence });
  return {
    positioning: [
      st(`Službeni meta opis: „${line("META DESCRIPTION")}”.`, "verified_fact", [home.id], "high"),
      st(`Naslov službene stranice: „${line("TITLE")}”.`, "verified_fact", [home.id], "high"),
      st("Stranice proizvoda ističu laboratorijsko testiranje (svojstvo „Laboratorijski testirano: Da”) i neovisno ispitivanje treće strane.", "observation", ps, "high"),
    ],
    toneOfVoice: [
      st("Ton Instagram profila nije analiziran jer feed nije dostupan za automatski dohvat.", "assumption", [], "low"),
      st("Prema briefu: prijateljski, jasan i edukativan ton, bez pretjeranih obećanja.", "assumption", [], "medium"),
      st("FAQ odgovori na stranicama proizvoda koriste oprezne formulacije („individualne reakcije mogu varirati”, „posavjetujte se s liječnikom”).", "observation", ps, "high"),
    ],
    targetAudience: [
      st(`Jezik službene stranice: ${line("HTML LANG")}.`, "verified_fact", [home.id], "high"),
      st("Ciljna skupina proizvoda označena je kao „Unisex”, sport/aktivnost „Trening snage”.", "verified_fact", ps, "high"),
      st("Kampanjska publika (rekreativci 18–35) preuzeta je iz briefa i nije potvrđena podacima o pratiteljima.", "assumption", [], "medium"),
    ],
    visualIdentity: [
      st("Službene fotografije pakiranja koriste bijelu bazu s narančastim akcentima i logotipom GymBeam.", "observation", ps, "medium"),
      st("Mnoge slike u strukturiranim podacima stranice promotivne su kompozicije (proizvod + poklon) — nisu prikladne kao čisti packshot.", "observation", ps, "high"),
    ],
    colorsAndTypography: [
      st(`Web-stranica deklarira theme-color ${line("META THEME-COLOR")} (meta oznaka). To je tehnički podatak stranice, ne potvrda brand booka.`, "verified_fact", [home.id], "high"),
      st("Charcoal + lime paleta ovog demo projekta kreativni je smjer za testiranje, nije potvrđena brand bookom GymBeama.", "assumption", [], "high"),
      st("Službena tipografija brenda nije potvrđena nijednim dostupnim izvorom.", "assumption", [], "high"),
    ],
    contentCategories: [
      st("Kategorije na stranici proizvoda uključuju proteine, kreatin, bestsellere i poklone.", "observation", ps, "medium"),
      st("Edukacija o deklaraciji i doziranju prirodan je sadržajni stup jer službene stranice sadrže detaljne FAQ odgovore.", "recommendation", ps, "medium"),
    ],
    competitiveContext: [st("Konkurenti nisu analizirani u ovom demo projektu (nisu navedeni izvori).", "assumption", [], "low")],
    recommendations: [
      st("Ne navoditi količinu proteina po porciji za Just Whey dok brend ne potvrdi točnu vrijednost — službeni izvori navode 22 g, 22,5 g i 22,8 g.", "recommendation", [productSources.just_whey?.id].filter(Boolean) as string[], "high"),
      st("Svaku uputu o doziranju vezati uz točnu varijantu; aromatizirane varijante kreatina imaju drukčiji udio kreatina po dozi.", "recommendation", [productSources.creatine?.id].filter(Boolean) as string[], "high"),
      st("Ambalažu prikazivati isključivo iz službenog packshota kao zaseban sloj; zatražiti od brenda čiste packshotove za odabrane varijante.", "recommendation", [], "high"),
    ],
    limitations: [
      `Instagram @gymbeamhr nije analiziran: ${INSTAGRAM_BLOCK_MSG}`,
      `Podaci su snapshot javnih stranica od ${snapshot.capturedAt.slice(0, 10)}; cijene i deklaracije mogu se promijeniti.`,
      "Brand book (boje, tipografija, pravila logotipa) nije dostupan.",
    ],
    generatedAt: nowIso(),
    mode: "demo",
  };
}

export type SeedResult = { brandId: string; campaignId: string; warnings: string[] };

/** Creates (or recreates) the demo project for the current user and runs the production pipeline. */
export async function seedGymBeamDemo(ctx: AppContext, opts: { providers?: Providers; downloadPackshots?: boolean; runPipeline?: boolean } = {}): Promise<SeedResult> {
  const warnings: string[] = [];
  const now = nowIso();
  // remove a previous demo of this user
  for (const b of (await ctx.repo.list("brands", { ownerId: ctx.user.id })).filter((x) => x.isDemo)) {
    for (const c of await ctx.repo.list("campaigns", { brandId: b.id })) {
      for (const t of ["carousel_slides", "captions", "content_concepts", "generated_images", "prompts", "quality_checks", "approvals", "stage_runs", "exports"] as const) await ctx.repo.removeWhere(t, { campaignId: c.id } as never);
      await ctx.repo.remove("campaigns", c.id);
    }
    await ctx.repo.removeWhere("brand_assets", { brandId: b.id });
    await ctx.repo.removeWhere("products", { brandId: b.id });
    await ctx.repo.removeWhere("sources", { brandId: b.id });
    await ctx.repo.remove("brands", b.id);
  }

  const brandId = newId();
  await ctx.repo.insert("brands", {
    id: brandId, ownerId: ctx.user.id, name: "GymBeam Hrvatska", instagramHandle: "@gymbeamhr", website: "https://gymbeam.hr/", market: "Hrvatska", language: "hr",
    targetAudience: "Rekreativci i aktivni vježbači, 18–35 godina",
    productsText: "Just Whey Grass-Fed Protein; 100% Kreatin Monohidrat",
    campaignGoal: "Brand awareness + spremanja", toneOfVoice: "Prijateljski, jasan, edukativan; bez pretjeranih obećanja",
    competitors: [], visualReferences: [], avoidWords: ["garantirano", "zajamčeno", "čudo", "instant rezultati", "mršavljenje"], brandHashtags: TAGS,
    palette: { background: "#0B0D0C", surface: "#16191A", accent: "#C6F432", text: "#FFFFFF", muted: "#A3A9A6", confirmedBySource: false },
    intelligence: null, isDemo: true, createdAt: now, updatedAt: now,
  });

  const mkSource = (s: Partial<Source> & Pick<Source, "url" | "kind">): Source => ({
    id: newId(), brandId, campaignId: null, title: "", fetchStatus: "fetched", httpStatus: 200, fetchedAt: null, contentHash: "", excerpt: "", error: "", verification: "verified", createdAt: now, ...s,
  });
  const home = mkSource({ url: snapshot.home.url, kind: "official_website", title: snapshot.home.title, fetchedAt: snapshot.home.fetchedAt, contentHash: snapshot.home.contentHash, excerpt: snapshot.home.excerpt });
  const insta = mkSource({ url: snapshot.instagram.url, kind: "instagram", fetchStatus: "blocked", httpStatus: null, fetchedAt: snapshot.capturedAt, error: INSTAGRAM_BLOCK_MSG, verification: "needs_review", title: "Instagram @gymbeamhr" });
  const productSources: Record<string, Source> = {};
  for (const p of snapshot.products) productSources[p.key] = mkSource({ url: p.url, kind: "product_page", title: p.title, fetchedAt: p.fetchedAt, contentHash: p.contentHash, excerpt: p.excerpt, httpStatus: p.httpStatus });
  await ctx.repo.insertMany("sources", [home, insta, ...Object.values(productSources)]);

  const productIds: Record<string, string> = {};
  for (const p of snapshot.products) {
    const src = productSources[p.key];
    const r = JSON.parse(JSON.stringify(p.research).replaceAll(`SOURCE:${p.key}`, src.id)) as typeof p.research;
    const { faq: _f, warnings: w, ...fields } = r;
    w.forEach((x) => warnings.push(`${r.name}: ${x}`));
    const id = newId();
    productIds[p.key] = id;
    await ctx.repo.insert("products", {
      ...fields, id, brandId, url: p.url, researchStatus: "researched", researchedAt: p.fetchedAt, sourceIds: [src.id], createdAt: now, updatedAt: now,
    } as never);
  }

  await ctx.repo.update("brands", brandId, { intelligence: demoIntelligence(home, productSources) });

  if (opts.downloadPackshots !== false) {
    for (const p of snapshot.products) {
      try {
        await importOfficialImage(ctx, { brandId, productId: productIds[p.key], url: p.packshotUrl, productUrl: p.url, notes: p.packshotNote });
      } catch (err) {
        warnings.push(`Packshot za ${p.key} nije preuzet (${(err as Error).message}). Učitaj ga ručno u Product research — ambalaža se nikad ne generira.`);
      }
    }
  }

  const campaignId = newId();
  const stage = (status: "done" | "approved", runId: string) => ({ status, lastRunId: runId, approvedBy: null, approvedAt: null, error: null, updatedAt: now });
  const runIds = { briefing: newId(), brand_research: newId(), product_research: newId(), strategy: newId(), copywriting: newId() };
  await ctx.repo.insert("campaigns", {
    id: campaignId, brandId, ownerId: ctx.user.id, name: "GymBeam HR — Protein & Performance (demo)",
    brief: {
      objective: "Brand awareness + spremanja objava",
      audience: "Rekreativci i aktivni vježbači, 18–35 godina, Hrvatska",
      market: "Hrvatska / hrvatski",
      insight: "Publika želi jednostavne, praktične informacije o sportskoj prehrani i rutini, bez pretjeranih obećanja.",
      constraints: "Ne izmišljati sastav, doziranje, cijene, certifikate, rezultate ni recenzije. Ambalaža i etiketa isključivo iz službenog packshota. Svaku nutritivnu tvrdnju potvrditi na točnoj SKU stranici.",
      tone: "Prijateljski, jasan, edukativan",
      formats: ["feed", "story"],
      visualStyle: "editorial-dark",
      references: [],
    },
    productIds: Object.values(productIds), status: "in_progress",
    stages: { briefing: stage("done", runIds.briefing), brand_research: stage("done", runIds.brand_research), product_research: stage("done", runIds.product_research), strategy: stage("done", runIds.strategy), copywriting: stage("done", runIds.copywriting) },
    isDemo: true, demoDisclaimer: DEMO_DISCLAIMER, createdAt: now, updatedAt: now,
  });

  const concepts: ContentConcept[] = DEMO_CONCEPTS.map((d, i) => ({
    id: newId(), campaignId, order: i, title: d.title, marketingObjective: d.marketingObjective, targetAudience: d.targetAudience, funnelStage: d.funnelStage,
    creativeConcept: d.creativeConcept, hook: d.hook, keyMessage: d.keyMessage, format: d.format, cta: d.cta, hashtags: d.hashtags, kpi: d.kpi, visualConcept: d.visualConcept,
    productIds: d.productKeys.map((k) => productIds[k]),
    claims: d.claims.map((c) => ({ text: c.text, type: c.type, sourceIds: [productSources[c.productKey].id], productId: productIds[c.productKey] })),
    status: "draft", approvedBy: null, approvedAt: null, scheduledAt: null, brandFit: "", origin: "demo", version: 1, createdAt: now, updatedAt: now,
  }));
  await ctx.repo.insertMany("content_concepts", concepts);
  await ctx.repo.insertMany(
    "captions",
    concepts.map((c, i) => ({ id: newId(), conceptId: c.id, campaignId, version: 1, text: DEMO_CONCEPTS[i].caption, hashtags: DEMO_CONCEPTS[i].hashtags, altText: DEMO_CONCEPTS[i].altText, origin: "demo" as const, createdBy: "demo-seed", createdAt: now })),
  );

  const run = (stageKey: keyof typeof runIds, output: unknown, provider: string) => ({
    id: runIds[stageKey], campaignId, stage: stageKey, status: "succeeded" as const, mode: "demo" as const, provider, model: "curated-demo-v1", inputHash: "", output, error: "", attempts: 1, promptIds: [], warnings: stageKey === "product_research" ? warnings.slice() : [], startedAt: now, finishedAt: now,
  });
  await ctx.repo.insertMany("stage_runs", [
    run("briefing", { ok: true, missing: [], warnings: [], productCount: 2, formats: ["feed", "story"] }, "rules"),
    run("brand_research", { note: `Činjenice iz snapshota javnih stranica (${snapshot.capturedAt}). Instagram nije dostupan.` }, "snapshot"),
    run("product_research", { note: "Deterministička ekstrakcija JSON-LD podataka sa gymbeam.hr (snapshot).", capturedAt: snapshot.capturedAt }, "snapshot"),
    run("strategy", { conceptIds: concepts.map((c) => c.id), note: "Kurirani demo koncepti — nisu AI izlaz i nisu odobreni od GymBeama." }, "curated"),
    run("copywriting", { concepts: Object.fromEntries(concepts.map((c, i) => [c.id, { slides: DEMO_CONCEPTS[i].slides, claims: c.claims, captionId: "", promptId: "" }])) }, "curated"),
  ]);

  if (opts.runPipeline !== false) {
    for (const s of ["image_generation", "carousel", "brand_consistency", "qa"] as const) {
      try {
        const r = await runStage(ctx, campaignId, s, {}, opts.providers);
        r.warnings.forEach((w) => warnings.push(`[${s}] ${w}`));
      } catch (err) {
        warnings.push(`[${s}] nije uspjelo: ${(err as Error).message}`);
        break;
      }
    }
  }
  return { brandId, campaignId, warnings };
}
