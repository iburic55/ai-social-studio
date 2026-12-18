# StudioFlow AI

Od fotografija sa snimanja do gotovog Instagram Reela u nekoliko minuta: upload, odabir fotografija, stil, **stvarni MP4 export**, opis i hashtagovi.
Prva verzija je napravljena za **Bless Lens Photography**, a arhitektura je pripremljena za kasniju SaaS verziju za druge studije.

```
UPLOAD → ODABIR → STIL → GENERIRAJ REEL → UREDI → GENERIRAJ OPIS → EXPORT MP4
```

## Brzi start (Windows / Mac / Linux)

Preduvjet: **Node.js 20.9+** (preporuka 22 LTS). FFmpeg se instalira automatski (`ffmpeg-static`).

```bash
cd studioflow
npm install
cp .env.example .env.local     # neobavezno; bez ključeva sve radi (AI opisi u demo načinu)
npm run dev                     # http://localhost:3100
```

Produkcijski način (brži):

```bash
npm run build && npm start      # http://localhost:3100
```

Na mobitelu u istoj Wi-Fi mreži: `npx next start -p 3100 -H 0.0.0.0` pa otvorite `http://<IP-računala>:3100`. U tom slučaju postavite `APP_PASSWORD`.

### Prvi koraci u aplikaciji

1. **Početna → Novi projekt**: naziv i kategorija.
2. Povucite fotografije u projekt (JPG, PNG, WebP do 40 MB; MP4/MOV do 300 MB; MP3/M4A/WAV za glazbu).
3. Odaberite fotografije (ili **AI odabir najboljih**), zatim **Kreiraj sadržaj**.
4. U **AI Creatoru** odaberite vrstu, stil i format, pa kliknite **Generiraj Reel**.
5. U **editoru** promijenite redoslijed (povucite), trajanje, tekst, prijelaze, logo i naslovnicu.
6. **Opis → Generiraj opis** (HR/EN): naslov, opis, hashtagovi, poziv na rezervaciju i tekst za Story.
7. **Export MP4** → **Preuzmi MP4** (+ naslovnica JPG).

Za brzi pregled bez vlastitih fotografija: na praznoj Početnoj kliknite **Učitaj demo projekte**. Demo „fotografije” su ilustracije koje aplikacija sama nacrta, ne stvarni klijenti.

## Što je stvarno implementirano

| Područje | Status |
|---|---|
| Projekti i galerije: kreiranje, uređivanje, brisanje uz potvrdu, kategorije | ✅ |
| Upload: drag & drop, više datoteka paralelno s napretkom, provjera formata po sadržaju datoteke (ne po ekstenziji), ograničenje veličine | ✅ |
| Originali se spremaju bajt po bajt i nikad se ne mijenjaju (render koristi zasebne optimizirane kopije) | ✅ provjereno testom |
| Galerija: pregled na cijelom zaslonu (swipe, tipkovnica), omiljene, višestruki odabir, promjena redoslijeda (drag + strelice za mobitel), preuzimanje originala | ✅ |
| „AI odabir najboljih”: lokalna analiza oštrine i ekspozicije + omiljene | ✅ heuristika, ne AI model |
| AI Creator: 5 vrsta (Reel, Story, Carousel, Promo, Before/After), 7 stilova, 4 formata | ✅ |
| Plan Reela: najbolji kadar kao uvod, trajanje prema stilu i duljini (Reel ≤ ~28 s, Story ≤ 14 s), prijelazi, uvodni i završni tekst, naslovnica | ✅ pravila, bez LLM-a |
| Editor: pregled uživo, vremenska linija, redoslijed, uklanjanje i dodavanje, trajanje, tekstualni slojevi (pozicija, veličina, font, vrijeme), prijelazi, stil, format, logo, završni ekran, naslovnica, automatsko spremanje | ✅ |
| **Stvarni MP4 export**: FFmpeg, H.264 + yuv420p + faststart (iPhone, Android, Instagram), 1080p ili 720p, 30 fps, u pozadini s prikazom napretka | ✅ |
| **Pokretni video isječci u Reelu**: MP4/MOV ulazi u Reel kao pravi pokretni video (pregled uživo i export); u editoru se bira početak u snimci i trajanje (ne može prijeći kraj snimke), zvuk isječka se uključuje/isključuje po kadru | ✅ |
| Glazba: vlastita licencirana datoteka (MP3/M4A/WAV), pojačavanje na početku i stišavanje na kraju; uz uključen zvuk video isječaka glazba se stišava ispod njega; bez glazbe i zvuka isječaka izvoz je bez zvuka | ✅ |
| Carousel: PNG slajdovi (1080 px) u ZIP-u; naslovnica Reela kao JPG | ✅ |
| AI opisi: OpenAI (vision, s 4 sličice), HR i EN, uređivanje i kopiranje; bez ključa jasno označen demo način s predlošcima | ✅ (OpenAI put nije testiran bez ključa) |
| Brand Studio: naziv, slogan, web, Instagram, kontakt, ton komunikacije, logo (PNG/SVG/JPG/WebP), boje, fontovi, završni ekran; koristi se u svim exportima | ✅ |
| Arhiva: pregled, uređivanje, status, ponovni export, preuzimanje, brisanje uz potvrdu | ✅ |
| Planer: mjesečni kalendar, zakazivanje i status objave | ✅ samo plan, bez automatskog objavljivanja |
| Pohrana: lokalni disk (zadano) ili Supabase (Postgres + Storage) | ✅ lokalno testirano; Supabase adapter napisan, **nije testiran na živoj instanci** |
| Zaštita lozinkom (`APP_PASSWORD`) | ✅ |
| Responzivno: desktop, tablet, mobitel (donja navigacija, safe-area za iPhone) | ✅ |

### Čeka implementaciju (jasno označeno i u aplikaciji)

- **HEIC (iPhone) fotografije**: zasad nisu podržane. Na iPhoneu: Postavke → Kamera → Formati → „Najkompatibilnije”, ili izvoz u JPG.
- Biblioteka licencirane glazbe i usklađivanje rezova s ritmom.
- AI analiza fotografija modelom (lica, zatvorene oči, emocija, duplikati); zasad samo oštrina i ekspozicija.
- AI voiceover i speech-to-text (titlovi).
- Automatsko objavljivanje na Instagram (Meta Graph API) i AI prijedlozi termina iz statistike profila.
- Korisnički računi i više studija (Supabase Auth + `sf_studio_members` već su u shemi).
- Integracija s CRM-om / rezervacijama na bless-lens.biz.hr (npr. automatski projekt nakon snimanja).
- Vlastiti fontovi studija (upload .ttf/.otf).

## Arhitektura

```
src/
  app/                    Next.js (App Router): ekrani + API rute (/api/*)
  components/             UI (shell, player, editor paneli, dijalozi)
  lib/                    zajednički kod (preglednik + server)
    render/frame.ts       ★ crtanje kadra: ISTI kod za pregled u editoru i za MP4
    types.ts, catalog.ts  model podataka, stilovi, formati, zadani brend
  server/                 samo na serveru
    repo/                 pohrana podataka: local.ts (JSON) | supabase.ts (Postgres)
    storage/              datoteke: lokalni disk | Supabase Storage
    media.ts              upload: provjera, original + optimizirane kopije, ocjena kvalitete
    render/               canvas.ts (kadrovi na serveru), engine.ts (FFmpeg), queue.ts (pozadinski red)
    ai/                   plan.ts (plan Reela), captions.ts (OpenAI + demo)
proxy.ts                  opcionalna zaštita lozinkom
supabase/migrations/      SQL shema
```

**Video rendering**: svaki kadar crta `lib/render/frame.ts` (Canvas 2D) preko `@napi-rs/canvas` i šalje ga kao sirove piksele u FFmpeg (`libx264`). Isti modul crta pregled u pregledniku, pa je ono što vidite u editoru ono što preuzimate. Render se pokreće u pozadinskom redu (jedan po jedan), a preglednik prati napredak. Za SaaS se `queue.ts` premješta u zaseban worker proces.

**Video isječci**: pri uploadu se uz netaknuti original izrađuje kopija za pregled (`preview.mp4`, kraća stranica 720 px, H.264, 30 fps) i zapisuje ima li snimka zvuk. Editor tu kopiju reproducira u skrivenim `<video>` elementima sinkroniziranim s vremenskom linijom i crta je u isti Canvas. Export čita kadrove izravno iz originala: za svaki isječak FFmpeg dekodira samo odabrani dio (`-ss početak -t trajanje`) u veličini kadra i šalje sirove piksele rendereru, koji ih crta umjesto fotografije (bez Ken Burns pomaka — snimka se već kreće). Zvuk isječaka pomiče se na njihovo mjesto na vremenskoj liniji (`adelay`) i miješa s glazbom (`amix` + limiter); glazba je tada tiša (45 %).

**Sigurnost**: API ključevi (OpenAI, Supabase service role) koriste se samo na serveru. Format uploada provjerava se po „magic bytes”, a ključevi datoteka po strogom uzorku (bez `..`). Ulazni podaci validiraju se Zod shemama.

## API ključevi

| Varijabla | Obavezno | Čemu služi |
|---|---|---|
| `OPENAI_API_KEY` | ne | Pravi AI opisi i hashtagovi (bez njega: demo predlošci) |
| `OPENAI_MODEL` | ne | Zadano `gpt-4o-mini` (model mora podržavati slike) |
| `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` | ne | Baza i pohrana u oblaku umjesto lokalnog diska |
| `APP_PASSWORD` | preporučeno na serveru | Lozinka za pristup aplikaciji |

## Supabase (neobavezno)

1. Kreirajte projekt na supabase.com.
2. U SQL editoru pokrenite `supabase/migrations/0001_studioflow.sql` (tablice `sf_*`, RLS, privatni bucket `studioflow`).
3. U `.env.local` postavite `SUPABASE_URL` i `SUPABASE_SERVICE_ROLE_KEY` (Settings → API). Ponovno pokrenite aplikaciju; status u izborniku prikazat će „Pohrana: Supabase”.

## Gdje pokrenuti

- **Lokalno na računalu studija**: najjednostavnije i besplatno; fotografije ostaju na disku (`studioflow/data/`, radite sigurnosnu kopiju).
- **VPS / vlastiti server** (npr. Hetzner, DigitalOcean): `npm ci && npm run build && npm start` iza HTTPS proxyja, s `APP_PASSWORD`. Za renderiranje 1080p preporuka je 2+ CPU i 4 GB RAM.
- **Vercel nije prikladan za export**: serverless funkcije imaju vremenska ograničenja i nemaju trajni disk. Za SaaS: web na Vercelu + render worker na VPS-u, sa Supabaseom.

## Testovi

```bash
npm test             # jedinični testovi: formati, vremenska linija, detekcija formata, plan, opisi, renderer
npm run typecheck
npm run smoke -- http://localhost:3100 foto1.jpg foto2.jpg …   # E2E: upload → generiranje → opis → MP4 (s pokrenutim serverom)
```

Fontovi: EB Garamond i Inter (SIL Open Font License).
