# AI Social Studio 2.0

Web-aplikacija za produkciju Instagram sadržaja: od brand briefa, preko istraživanja brenda i proizvoda, strategije, AI copywritinga i generiranja vizuala, do automatske i ručne kontrole kvalitete i izvoza kampanje.

> Demonstracijski klijent je **GymBeam Hrvatska** (@gymbeamhr). Demo sadržaj **nije odobren od GymBeama**. U aplikaciji, na svakom vizualu i u svakom izvozu jasno je označen kao demonstracijski.

---

## Brzi start

Preduvjeti: **Node.js ≥ 20.9** (testirano na 22.23) i npm.

```bash
cd ai-social-studio
npm install
cp .env.example .env.local      # bez ključeva radi u MOCK načinu
npm run dev                      # http://localhost:3000
```

Zatim na dashboardu klikni **„Učitaj GymBeam demo”** (ili u terminalu: `npm run seed:demo`). Seed traje 15–60 s, a cijeli pipeline (vizuali, QA) izvršava se stvarno.

Produkcijski build:

```bash
npm run build && npm start
```

Ostale naredbe:

| Naredba | Opis |
|---|---|
| `npm test` | Vitest: 43 testa (jedinični + integracijski cijelog pipelinea) |
| `npm run typecheck` | TypeScript strict provjera |
| `npm run seed:demo` | Kreira GymBeam demo projekt u lokalnom `DATA_DIR` |
| `npm run snapshot:gymbeam` | Ponovno dohvaća javne podatke sa gymbeam.hr u `src/lib/demo/gymbeam-snapshot.json` |

---

## Što radi bez ključeva, a što traži ključeve

| Funkcionalnost | Bez ključeva | S ključem |
|---|---|---|
| Brand onboarding, upload asseta (validacija stvarnog formata/dimenzija), proizvodi, izvori | ✅ radi | — |
| Dohvat izvora (web-stranice, SSRF zaštita, hash, vrijeme dohvata) | ✅ radi (treba internet) | — |
| **Product research**: SKU, EAN, varijante, cijena s vremenom provjere, sastav, upute, nutritivna tablica, konflikti podataka | ✅ radi, **deterministički** iz JSON-LD-a službene stranice (AI se ovdje namjerno ne koristi) | — |
| Brand research | ⚠️ MOCK: samo činjenice izvučene iz izvora (meta opis, theme-color, jezik, naslovi) i pretpostavke iz briefa, bez AI analize | ✅ `ANTHROPIC_API_KEY`: Claude analiza s klasifikacijom *verified fact / observation / assumption / recommendation* i citiranjem izvora |
| Strategija (3 koncepta), copywriting (caption, hashtagovi, alt, copy po slajdu) | ⚠️ MOCK: deterministički predlošci, označeni kao „Mock · bez AI” | ✅ `ANTHROPIC_API_KEY` (structured outputs + Zod validacija) |
| Pozadine / scene | ⚠️ proceduralni generator (bez AI-ja) | ✅ `IMAGE_PROVIDER=openai` + `OPENAI_API_KEY` |
| Kompozicija slajdova (1080×1350, 1080×1080, 1080×1920), službeni packshot kao zaseban sloj | ✅ radi | — |
| QA: dimenzije, safe margins, kontrast (WCAG, stvarni pikseli), čitljivost, pravopis (hunspell hr_HR), tvrdnje i deklaracija prema izvorima, CTA, brand pravila | ✅ radi | ➕ dodatni AI pregled (Claude) koji smije samo prijaviti problem, nikad odobriti |
| Gate „Ready to Publish”, ručne odluke, odobrenja | ✅ radi | — |
| Export: PNG/JPG, PDF izvještaj, JSON, captioni, promptovi, QA izvještaj, ZIP | ✅ radi | — |
| Višekorisnički rad, autentikacija, Postgres, Storage | ❌ lokalno: jedan korisnik, JSON + datoteke | ✅ Supabase (vidi niže) |

Svaki rezultat u bazi nosi oznaku načina rada (`live`, `mock`, `demo`, `deterministic`). Aplikacija nikad ne prikazuje mock izlaz kao AI rezultat.

---

## API ključevi (`.env.local`)

| Varijabla | Svrha |
|---|---|
| `ANTHROPIC_API_KEY` | Analiza brenda, strategija, copywriting, AI QA pregled. Model: `ANTHROPIC_MODEL` (zadano `claude-opus-5-5`), `ANTHROPIC_EFFORT` (zadano `high`). Uključen je server-side fallback na drugi model ako sigurnosni klasifikator odbije zahtjev. |
| `IMAGE_PROVIDER=openai` + `OPENAI_API_KEY` | Generiranje pozadina (`OPENAI_IMAGE_MODEL`, zadano `gpt-image-1`). Prompt zabranjuje proizvode, ambalažu, logotipe i tekst. |
| `DATA_BACKEND=supabase` + `NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Postgres, Storage i Auth. |

Svi ključevi čitaju se isključivo na serveru (`src/lib/util/env.ts` je označen kao `server-only`; build pada ako ga uveze klijentska komponenta). Supabase anon ključ je javan po dizajnu, a podatke štiti RLS.

### Supabase

1. Kreiraj projekt i u SQL editoru pokreni `supabase/migrations/0001_init.sql` (tablice, indeksi, RLS politike, privatni bucket `brand-assets` s politikom po prefiksu korisnika).
2. U `.env.local` postavi `DATA_BACKEND=supabase`, URL i anon ključ.
3. Pokreni aplikaciju, otvori `/login` i registriraj se ili se prijavi (e-mail + lozinka). Demo se učitava gumbom na dashboardu.

> Supabase adapter (`src/lib/db/supabase.ts`, `src/lib/storage`) implementira isti repozitorijski ugovor kao lokalni adapter, ali **nije testiran protiv stvarne Supabase instance** u ovom okruženju. Testovi pokrivaju lokalni adapter.

---

## Kako se koristi

1. **Brendovi → Novi brend**: naziv, Instagram, web, publika, proizvodi, cilj, ton, konkurenti, vizualne reference, brand hashtagovi i zabranjeni izrazi. Zatim upload logotipa, packshotova, fotografija i dokumenata, pa dodavanje proizvoda s URL-om službene stranice („Istraži službenu stranicu”).
2. **Nova kampanja**: brief, formati, vizualni stil, proizvodi.
3. **Radni prostor kampanje** ima 10 faza. Svaka se pokreće, ponavlja i odobrava zasebno. Izmjena ulaza označava zavisne faze kao zastarjele.
   - *Content strategy*: uređivanje svih polja koncepta, odobravanje ili odbijanje, regeneracija pojedinog koncepta ili svih (uz dodatnu uputu).
   - *AI copywriting*: uređivanje captiona s poviješću verzija.
   - *Creative Studio (Carousel generation)*: pregled slajdova po konceptu i formatu, uređivanje s live renderom, odabir layouta i stila, službeni packshot, nova pozadina za pojedini slajd, verzije s vraćanjem, dodavanje i brisanje slajdova, PNG/JPG.
   - *Quality assurance*: PASS / FAIL / HUMAN REVIEW po provjeri, ručna odluka s obaveznim obrazloženjem, završno odobrenje kampanje i gumb „Ready to Publish” (blokiran dok postoje blokade).
   - *Export*: ZIP, PDF, JSON, captioni, promptovi, QA izvještaj i pojedinačni slajdovi.
4. **Povijest izvođenja**: sva pokretanja faza (način, provider, model, pokušaji, upozorenja, greške) i odobrenja.

---

## Demonstracijski projekt: GymBeam Hrvatska

- **Izvori**: javne stranice `gymbeam.hr` (naslovnica, *Just Whey Grass-Fed Protein*, *100% Kreatin Monohidrat*), dohvaćene 28. 11. 2026. Podaci su izvučeni deterministički iz JSON-LD-a i meta oznaka (`scripts/snapshot-gymbeam.ts`). Ništa nije upisano ručno.
- **Packshotovi** se pri seedu preuzimaju sa službene domene i koriste nepromijenjeni. Ne nalaze se u repozitoriju.
  - Kreatin: „Creatine monohydrate · NET WT. 1000 g Unflavoured”, odgovara odabranoj varijanti (SKU 110722).
  - Just Whey: za varijantu *bez okusa* nije pronađen čisti packshot (slike u JSON-LD-u su promotivne kompozicije s poklonima), pa demo koristi varijantu **Gourmet Vanilla 1000 g (SKU 115111)**, kojoj odgovara službena slika.
- **Stvarni nalazi koje QA prikazuje**:
  - Službeni izvori za Just Whey navode **tri različite vrijednosti proteina po porciji** (22 g u tablici, 22,5 g u FAQ-u, 22,8 g u svojstvima) i tri vrijednosti šećera. Copy zato ne navodi te brojeve.
  - Nutritivni podaci stranice odnose se na varijantu *bez okusa*, a ne na odabranu Gourmet Vanillu (upozorenje).
  - `theme-color` stranice je narančasti `#ff8c32`. Charcoal + lime je kreativni smjer kampanje, a ne potvrđena paleta brenda, pa provjera traži ljudsko odobrenje.
  - Instagram nije analiziran (traži prijavu ili Meta Graph API). To je navedeno kao ograničenje.
- **Tri koncepta** (kurirani demo copy, origin `demo`, nije AI izlaz): *Protein, bez kompliciranja* (awareness, karusel s 5 slajdova), *Snaga je u rutini* (engagement, karusel s 5 slajdova), *Tvoj trening. Tvoj ritual.* (consideration, single). Svaki postoji u feed i story formatu. Vizuali, QA i export izvršavaju se kroz stvarni pipeline.
- Demo se **ne može** označiti kao *Ready to Publish*. Gate to blokira dok god je kampanja demo.

---

## Testovi

```bash
npm test
```

Testovi ne ovise o internetu: lokalni HTTP fixture poslužuje sintetičku stranicu proizvoda i packshot. Pokrivaju:

- ekstrakciju HTML-a i JSON-LD-a, nutritivne tablice, odabir varijante, detekciju konflikata (uključujući stvarni GymBeam snapshot),
- kreiranje i spremanje brenda, proizvoda i kampanje, uz regresijski test da PATCH ne briše polja koja nisu poslana,
- upload asseta (stvarne dimenzije i hash, odbijanje lažnih slika, nepodržanih tipova i lažnih PDF-ova),
- cijeli AI workflow s mock providerima kroz stvarni orchestrator: ovisnosti faza, ponavljanje jedne faze, označavanje zastarjelih faza, verzije slajdova,
- validaciju AI odgovora (Zod), retry prolaznih grešaka, brzi prekid na trajnim greškama, zapis neuspjelog izvođenja,
- spremanje promptova s ID-em i verzijom predloška,
- QA blokade: Ready to Publish je odbijen dok kritične provjere nisu riješene; zabranjenu tvrdnju nije moguće ručno odobriti; demo, zastarjeli QA, neodobreni koncepti i nedostatak završnog odobrenja blokiraju objavu,
- layout (safe zone i minimalne veličine fonta za sve formate i layoute, detekcija prelijevanja), render točnih dimenzija s hrvatskim dijakriticima, JPG konverziju,
- export ZIP-a (PNG za svaki slajd, captioni, promptovi, QA, PDF, JSON bez internih putanja) i fazu Export,
- SSRF zaštitu dohvata (localhost, `file://`, Instagram),
- API rute (validacijske greške 422, 404, provider status bez otkrivanja ključeva).

---

## Poznati nedostaci

- **Stvarni AI pozivi nisu izvršeni u ovom okruženju** jer ključevi nisu postavljeni. Anthropic i OpenAI adapteri implementirani su prema službenom SDK-u i API-ju, ali nisu pokrenuti protiv stvarnog API-ja. Svi prikazani rezultati dolaze iz mock načina ili su kurirani demo sadržaj.
- Supabase adapter i autentikacija nisu testirani protiv stvarne instance.
- Instagram feed se ne može automatski analizirati bez Meta Graph API pristupa. Objavljivanje i zakazivanje objava nisu implementirani.
- Lokalni backend (JSON datoteka) namijenjen je jednom korisniku i jednom procesu. Za timski rad koristi Supabase.
- Pravopis koristi hunspell hr_HR uz popis domenskih pojmova. Nepoznate riječi idu na HUMAN REVIEW, ne na FAIL.
- Detekcija tvrdnji temelji se na pravilima (brojevi s jedinicama, zabranjeni izrazi, tvrdnje o učinku uz spomen proizvoda). Može propustiti suptilne tvrdnje, pa je potreban ljudski pregled.
- Faze se izvršavaju sinkrono unutar HTTP zahtjeva (do 300 s). Za velike kampanje u produkciji preporučuje se red poslova (npr. Supabase queue ili Inngest).
- Product research ovisi o strukturiranim podacima (JSON-LD) na stranici. Stranice bez njih označavaju se za ručni unos, a podaci se ne izmišljaju.

Detalji arhitekture: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md). Prethodni prototip v1.1 sačuvan je u [`legacy/prototype-v1.1`](legacy/prototype-v1.1).
