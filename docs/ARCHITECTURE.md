# AI Social Studio 2.0: tehnička dokumentacija

## 1. Analiza polazišta (prototip v1.1)

Prototip (`legacy/prototype-v1.1/index.html`) bio je jedna HTML datoteka sa stanjem u `localStorage`. Imao je ova ograničenja:

| Problem | Posljedica | Rješenje u 2.0 |
|---|---|---|
| Nema backenda ni baze | Nema dijeljenja, povijesti ni sigurnih ključeva | Next.js server (route handlers) + repozitorijski sloj (lokalni JSON ili Supabase) |
| Nema AI integracije (prompt se kopira ručno) | Ručni rad, nema ponovljivosti | Orchestrator s 10 faza, provider adapteri, spremanje promptova i izvođenja |
| Vizuali su vanjski Canva linkovi | Nema kontrole nad dimenzijama ni ambalažom | Vlastiti render engine (satori + resvg) s packshotom kao slojem |
| QA je ručna checklista od 10 kvačica | Nema dokaza ni blokade | Automatske provjere nad stvarnim renderom i izvorima + gate |
| Slike u `localStorage` (limit ~900 KB) | Gubitak podataka | Storage adapter (disk / Supabase Storage) |
| Jedan hardkodirani brend | Nije višebrendovski | Model Brand → Product / Asset / Source → Campaign |

Funkcionalnosti prototipa (brief, source register, 3 koncepta, prompt builder, caption i alt tekst, upload asseta, QA, approval record, JSON i Markdown export) su sve zadržane i proširene.

## 2. Stack i obrazloženje

- **Next.js 16 (App Router) + React 19 + TypeScript strict**: UI i API u jednom deployu, server-only moduli za tajne.
- **Tailwind CSS 4**: dizajn tokeni u `src/app/globals.css` (`@theme`).
- **Zod 4**: jedna shema po entitetu (`src/lib/domain/schemas.ts`) za validaciju API ulaza, zapisa u bazu i AI izlaza.
- **Anthropic SDK**: `beta.messages.parse` sa structured outputs (`betaZodOutputFormat`), server-side fallback (`fallbacks: "default"`), adaptive thinking (zadano) i `effort` iz env-a.
- **OpenAI Images API** (raw `fetch`, bez dodatne ovisnosti), zamjenjiv preko `ImageProvider` sučelja.
- **satori + @resvg/resvg-js + sharp**: deterministički render slajdova u PNG/JPG; tekst se mjeri istim TTF fontovima (fontkit).
- **hunspell-asm + dictionary-hr**: pravopis. `nspell` je odbačen jer ne podržava `FLAG long` / `AF` aliase hrvatskog rječnika, što bi dalo lažne greške.
- **pdf-lib + fontkit**: PDF izvještaj s ugrađenim fontovima (hrvatski znakovi). **jszip**: ZIP.
- **Supabase** (Postgres + RLS, Storage, Auth) kao produkcijski backend. **Lokalni JSON backend** je zadani način, tako da aplikacija radi bez ikakve infrastrukture. Oba implementiraju isti `Repository` ugovor.

Prisma i ORM-ovi namjerno nisu korišteni: generički repozitorij nad Zod shemama (15 tablica, ~100 linija po adapteru) jednostavniji je i nema generatora koda.

## 3. Struktura

```
src/
  app/                    stranice (dashboard, brendovi, kampanje, login) + api/ (route handlers)
  components/             UI kit, brand dijelovi, workspace/ (paneli faza, Creative Studio, QA, export)
  lib/
    domain/schemas.ts     Zod model svih entiteta + registry tablica
    db/                   Repository ugovor, LocalJsonRepository, SupabaseRepository
    storage/              LocalFileStorage, SupabaseFileStorage
    context.ts            rješavanje korisnika + repo + storage po zahtjevu
    sources/              SSRF-zaštićen fetcher, deterministička HTML/JSON-LD ekstrakcija
    research/product.ts   istraživanje proizvoda (činjenice, nutritivne vrijednosti, konflikti)
    ai/
      providers/          TextProvider (Anthropic, Mock), ImageProvider (OpenAI, Mock)
      prompts.ts          verzionirani prompt predlošci + zajednička pravila
      schemas.ts          AI izlazni ugovori
      stages/             10 handlera faza
      orchestrator.ts     runStage, ovisnosti, retry, stale propagacija, odobrenja
    render/               fontovi, layout engine, satori predložak, proceduralne pozadine
    qa/                   provjere, tvrdnje, kontrast, pravopis, gate
    export/build.ts       captioni, promptovi, QA izvještaj, JSON, PDF, ZIP
    services/             domenske operacije (CRUD, verzije, odobrenja), bundle, workspace view
    demo/                 GymBeam snapshot (javni podaci) + seed
supabase/migrations/      SQL shema + RLS + storage bucket
tests/                    vitest (fixture HTTP server, bez interneta)
```

## 4. Model podataka

Sve tablice: `id` (text PK), `created_at`. Ugniježđene strukture su `jsonb`. Nazivi stupaca su snake_case oblik polja Zod sheme.

| Tablica | Ključne relacije | Napomena |
|---|---|---|
| `users` | auth.users | profil (Supabase) |
| `brands` | `owner_id` | profil, paleta (`confirmedBySource`), `intelligence` (jsonb s izjavama i izvorima) |
| `brand_assets` | → brands, → products | logo, packshot, fotografija, dokument; `official`, `source_url`, `sha256`, stvarne dimenzije |
| `products` | → brands | SKU, odabrana varijanta, EAN, nutritivna tablica + opseg, `facts[]` s `sourceId` + lokatorom, `conflicts[]`, cijena s `checkedAt` |
| `sources` | → brands, → campaigns | URL, vrsta, status dohvata, HTTP status, vrijeme, hash, izvadak |
| `campaigns` | → brands, `owner_id` | brief, proizvodi, status, `stages` (stanje svake faze), `is_demo` |
| `stage_runs` | → campaigns | jedno pokretanje faze: način, provider, model, input hash, output, pokušaji, upozorenja, greška |
| `content_concepts` | → campaigns | sva strateška polja, `claims[]` s izvorima, status odobrenja, verzija, origin |
| `captions` | → concepts | verzionirano (`unique(concept_id, version)`), origin (`live`/`mock`/`demo`/`human`) |
| `prompts` | → campaigns (+ concept/slide) | svaki renderirani prompt: predložak, verzija, provider, model |
| `generated_images` | → campaigns, → prompts | pozadine; provider, model, način, seed |
| `carousel_slides` | → concepts | format, layout, tekst, `product_asset_id`, `background_image_id`, stil, verzija, `history[]` |
| `quality_checks` | → campaigns (+ concept/slide) | kategorija, PASS/FAIL/HUMAN_REVIEW, ozbiljnost, dokazi, origin `auto`/`ai`/`manual`, `supersedes` (ključ provjere) |
| `approvals` | → campaigns | odluke za fazu, koncept, provjeru ili kampanju; imenovani recenzent |
| `exports` | → campaigns | zapis svakog izvoza |

**RLS**: `brands` i `campaigns` po `owner_id = auth.uid()`; ostale tablice preko `owns_brand()` i `owns_campaign()` (security definer). Storage objekti su pod prefiksom `<uid>/...`.

## 5. AI orchestration

Svaka faza je `StageHandler(StageContext) → { output, mode, provider, model }` (`src/lib/ai/stages/types.ts`, `STAGE_META`).

```
briefing ─┬─ brand_research ──┐
          └─ product_research ─┴─ strategy ─┬─ copywriting ───────┐
                                            └─ image_generation ──┴─ carousel ─┬─ brand_consistency
                                                                               └─ qa ── export
```

`runStage(ctx, campaignId, stage, opts, providers)`:

1. učitava bundle, odbija paralelno pokretanje iste faze, provjerava ovisnosti (`done`/`approved`/`stale`),
2. kreira `stage_runs` zapis (`running`) s hashom ulaza,
3. izvršava handler kroz `withRetry` (eksponencijalni backoff, samo za `ProviderError.retryable`: 429, 5xx, mreža, nevaljan JSON); SDK k tome ima vlastite retryje,
4. svaki prompt sprema u `prompts` (`recordPrompt`),
5. uspjeh: izlaz, način, provider, model, broj pokušaja i upozorenja idu u zapis; faza dobiva status `done`, a zavisne `done`/`approved` faze postaju `stale`,
6. neuspjeh: zapis i faza dobivaju status `failed` s porukom, a greška se vraća UI-u.

Opcije `conceptId` / `slideId` / `instruction` / `force` omogućuju ponavljanje samo dijela faze (jedan koncept, jedan slajd, ponovni dohvat izvora). Ručne izmjene (brief, koncept, caption, slajd) pozivaju `markStale`.

**Jamstva protiv izmišljanja:**

- Činjenice o proizvodu nikad ne dolaze iz AI-ja; izvlače se iz JSON-LD-a s izvorom i lokatorom.
- Svi promptovi dijele `GUARDRAILS` (samo dostavljeni podaci, citiranje `sourceIds`, bez izmišljenih vrijednosti, EU 1924/2006).
- Post-validacija brand researcha: izjava označena kao `verified_fact` ili `observation` bez dohvaćenog izvora automatski postaje `assumption`.
- Tvrdnje s nepostojećim `sourceIds` uklanjaju se, a QA ih označava.
- AI QA smije samo prijaviti problem (`HUMAN_REVIEW`), nikad postaviti `PASS`.
- Mock provider koristi deterministički predložak i zapisuje se kao `mock`.

## 6. Creative Studio i render

- `computeLayout` mjeri tekst fontkitom (isti TTF kao satori), lomi ga u eksplicitne retke i automatski smanjuje font do minimuma čitljivosti po ulozi. Ako tekst ni tada ne stane, označava se `overflow` umjesto da se smanji ispod minimuma.
- Safe zone: feed 72 px, square 64 px, story 250 px gore i 340 px dolje (Instagram UI).
- Slojevi: pozadina (AI/proceduralna, cover) → scrim gradijent za kontrast → službeni packshot (nepromijenjen; na svijetloj kartici ako nema prozirnosti) → tipografija → oznake (brand, brojač, handle, demo oznaka).
- **Identitet proizvoda**: image model nikad ne crta ambalažu. Prompt to izričito zabranjuje, a packshot se uvijek sklapa kao zaseban sloj iz službenog asseta.
- Live preview (`POST /api/slides/:id/preview`) renderira nespremljene izmjene. Spremanje stvara novu verziju i čuva prethodnu u `history`.

## 7. Quality assurance

`runChecks` radi nad stvarnim PNG renderom svakog slajda i nad renderom bez teksta (za uzorkovanje kontrasta).

| Kategorija | Kako |
|---|---|
| dimensions | dimenzije PNG-a u odnosu na specifikaciju formata (zaključano: ne može se ručno odobriti) |
| safe_margins | svi okviri layouta unutar safe zone, bez prelijevanja |
| readability | minimalni font po ulozi (naslov 56 px, tijelo 28 px…), duljina naslova |
| contrast | WCAG omjer prema 10. percentilu stvarnih piksela iza svakog tekstualnog okvira (prag 3:1 / 4,5:1) |
| claims | zabranjeni izrazi (FAIL, zaključano), tvrdnje o učinku i zdravlju (HUMAN REVIEW), cijene (usporedba s provjerenom cijenom i njezinom starošću), izvori deklariranih tvrdnji |
| declaration_accuracy | svaki broj s jedinicom mora postojati u službenim podacima proizvoda; vrijednosti iz konflikta ili druge varijante idu na HUMAN REVIEW |
| product_accuracy | službeni packshot, ispravan proizvod, potvrda vjernosti etikete (HUMAN REVIEW) |
| brand_consistency | brand hashtag, zabranjeni izrazi brenda, emoji, dosljednost stila, paleta u odnosu na potvrđene boje, službeni logo |
| spelling | hunspell hr_HR + domenski pojmovi; tipografija |
| cta | CTA prisutan u captionu ili na slajdu |
| visual_quality | AI pozadina bez proizvoda i teksta (za live provider), ljudski vizualni pregled |
| approval | odobrenje svakog koncepta |

**Gate** (`evaluateGate`) blokira „Ready to Publish” ako postoji:

- FAIL ili HUMAN REVIEW ozbiljnosti critical ili major,
- QA koji nije pokrenut ili je zastario,
- neodobren koncept,
- kampanja bez završnog odobrenja imenovane osobe,
- demo kampanja.

Ručna odluka ne briše automatsku provjeru. Sprema se kao zaseban `manual` zapis s `supersedes = ključ provjere`, recenzentom i obaveznim obrazloženjem, a uz to ide i `approvals` zapis. Server ponovno provjerava gate pri `POST /status`.

## 8. Sigurnost

- Tajne su samo u server-only modulima. `GET /api/system/status` vraća samo status, nikad ključeve (pokriveno testom).
- Fetcher: samo http(s), bez korisničkih podataka u URL-u, DNS provjera privatnih raspona na svakom preusmjeravanju, limit 6 MB, timeout. Instagram, Facebook i TikTok se ne struže.
- Upload: provjera stvarnog formata (sharp), PDF magic bytes, limit 15 MB, sanitizirani ključevi storagea. SVG se uvijek poslužuje kao download.
- Provjera vlasništva na svakoj ruti (`getBrandOwned` / `getCampaignOwned`) plus RLS u Supabaseu.

## 9. Proširenje na nove brendove i providere

- Novi brend ne traži nikakvu promjenu koda: onboarding → proizvodi s URL-om → kampanja.
- Novi tekstualni ili slikovni provider: implementiraj `TextProvider` ili `ImageProvider` i registriraj ga u `providers/index.ts`.
- Novi layout slajda: dodaj vrijednost u `SlideLayout` i granu u `computeLayout`. QA ga automatski pokriva jer radi nad layout okvirima.
- Nova faza: dodaj handler, `STAGE_META` (ovisnosti) i panel.
