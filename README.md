# AI Social Studio 2.0

> **StudioFlow AI** (alat za fotografske studije: fotografije → Reel MP4 + opis) nalazi se u mapi [`studioflow/`](studioflow/README.md) kao zasebna Next.js aplikacija.

Web-aplikacija za produkciju Instagram sadržaja: od brand briefa, preko istraživanja brenda i proizvoda, strategije, AI copywritinga i generiranja vizuala, do automatske i ručne kontrole kvalitete i izvoza kampanje.

> Demonstracijski klijent je **GymBeam Hrvatska** (@gymbeamhr). Demo sadržaj **nije odobren od GymBeama**. U aplikaciji, na svakom vizualu i u svakom izvozu jasno je označen kao demonstracijski.

---

## Brzi start

Preduvjeti: **Node.js ≥ 20.9** (testirano na 22 i 24) i npm. **API ključevi nisu potrebni.**

```bash
cd ai-social-studio
npm install
cp .env.example .env.local      # bez ključeva → stvarni AI preko besplatnog Pollinations API-ja
npm run dev                      # http://localhost:3000
```

U aplikaciji:

1. **Brendovi → Novi brend**: upiši web-stranicu (npr. `gymbeam.hr`) i Instagram (`@gymbeamhr`), pa klikni **„Istraži i popuni s AI”**. AI pročita stranicu i popuni publiku, ton, cilj, proizvode, hashtagove, zabranjene izraze i paletu, uz činjenice označene kao *provjereno / zapažanje / pretpostavka*. Po želji zalijepi Instagram bio i opise objava za analizu feeda.
2. Na brendu dodaj proizvode (URL službene stranice → „Istraži službenu stranicu”) i službeni packshot.
3. **Nova kampanja** → u radnom prostoru klikni **„Autopilot: sve preostalo”**. Faze se izvršavaju redom, a svaku možeš urediti, ponoviti ili odobriti.
4. **Export**: ZIP sa slajdovima (PNG), captionima, PDF izvještajem, promptovima i QA izvještajem.

Brzi pregled bez AI-ja: na dashboardu klikni **„Učitaj GymBeam demo”**.

### AI recept jednom naredbom (ponovljivo)

```bash
npm run recipe -- recipe/gymbeam.json            # nastavlja od zadnje spremljene faze
npm run recipe -- recipe/gymbeam.json --fresh    # kreće ispočetka
```

Recept (`scripts/run-recipe.ts`) čita ulaze iz `recipe/gymbeam.json` (web, Instagram, brief, proizvodi, odabrani packshotovi) i izvršava sve faze. Svaki međurezultat sprema se u `deliverables/gymbeam/faze/` (`01_brand_analiza.json` … `13_export.json`). Gotove objave 1/2/3 nalaze se u `deliverables/gymbeam/OBJAVE.md` i `deliverables/gymbeam/paket/`. Za drugi brend kopiraj JSON i promijeni ulaze. Kampanja se pojavljuje i u aplikaciji, gdje se dalje uređuje.

Produkcijski build:

```bash
npm run build && npm start
```

Ostale naredbe:

| Naredba | Opis |
|---|---|
| `npm test` | Vitest: jedinični + integracijski testovi cijelog pipelinea (mock provideri, bez interneta) |
| `npm run typecheck` | TypeScript strict provjera |
| `npm run recipe -- <recipe.json>` | Cijeli AI recept od brenda do objava, s nastavkom od spremljene faze |
| `npm run seed:demo` | Kreira GymBeam demo projekt u lokalnom `DATA_DIR` |
| `npm run snapshot:gymbeam` | Ponovno dohvaća javne podatke sa gymbeam.hr u `src/lib/demo/gymbeam-snapshot.json` |

---

## AI provideri: besplatno bez ključa, ili s ključem

| Uloga | Bez ključa (zadano) | Besplatni ključ (brže) | Plaćeno |
|---|---|---|---|
| Tekst: analiza brenda, strategija, copy, AI QA | **Pollinations** (`text.pollinations.ai/openai`, anonimno, ~1 odgovor / 45 s, ≤ 16 000 znakova po promptu) | **Gemini** (`GEMINI_API_KEY`, aistudio.google.com) ili **Groq** (`GROQ_API_KEY`, console.groq.com) | **Anthropic Claude** (`ANTHROPIC_API_KEY`) |
| Slike: pozadine / scene (bez proizvoda i teksta) | **Pollinations Flux** (`image.pollinations.ai`). Donji rub s vodenim žigom automatski se reže. | `POLLINATIONS_API_KEY` | **OpenAI** `gpt-image-1` (`OPENAI_API_KEY`) |

`TEXT_PROVIDER=auto` i `IMAGE_PROVIDER=auto` (zadano) biraju najbolji dostupni provider. Besplatni provideri koriste isti ugovor kao Claude: Zod shema se šalje modelu u kompaktnoj notaciji, odgovor se validira istom shemom, a jedna automatska runda popravka ispravlja neispravna polja. Na limite besplatnog tiera (402/429 „retry after”) aplikacija sama čeka i ponavlja poziv. `TEXT_PROVIDER=mock` / `IMAGE_PROVIDER=mock` gase AI (deterministički predlošci, jasno označeni).

## Što radi automatski, a što traži čovjeka

| Funkcionalnost | Stanje |
|---|---|
| **AI istraživanje brenda** iz web-stranice (naslovnica + „O nama”, meta, theme-color, najčešće boje) i zalijepljenog Instagram bia/opisa | ✅ AI, s označenim izvorima i tipom tvrdnje |
| Instagram feed | ⚠️ Automatski dohvat nije moguć bez prijave ili Meta Graph API-ja. Bio i opise objava korisnik zalijepi u panel ili `instagramNotes` u receptu. |
| **Product research**: SKU, EAN, varijante, cijena s vremenom provjere, sastav, upute, nutritivna tablica, konflikti podataka | ✅ deterministički iz JSON-LD-a službene stranice (AI se namjerno ne koristi) |
| Brand research, strategija (3 koncepta), copywriting (caption, hashtagovi, alt, copy po slajdu) | ✅ AI (structured output + Zod validacija) |
| Pozadine / scene | ✅ AI (Pollinations Flux ili OpenAI). Boja akcenta preuzima se iz palete brenda. |
| Kompozicija slajdova (1080×1350, 1080×1080, 1080×1920), službeni packshot kao zaseban sloj | ✅ |
| QA: dimenzije, safe margins, kontrast (WCAG, stvarni pikseli), pravopis (hunspell hr_HR), tvrdnje i deklaracija prema izvorima, CTA, brand pravila + AI pregled | ✅ (AI smije samo prijaviti problem, nikad odobriti) |
| Odabir packshota, ručne QA odluke, odobrenje kampanje, „Ready to Publish” | 👤 čovjek |
| Export: PNG/JPG, PDF izvještaj, JSON, captioni, promptovi, QA izvještaj, ZIP | ✅ |
| Višekorisnički rad, autentikacija, Postgres, Storage | lokalno: jedan korisnik, JSON + datoteke · Supabase po želji (vidi niže) |

Svaki rezultat u bazi nosi oznaku načina rada (`live`, `mock`, `demo`, `deterministic`) i providera ili modela. Mock izlaz se nikad ne prikazuje kao AI rezultat.

---

## Admin: limiti, potrošnja i ključevi (`/admin`)

**Cijela stranica `/admin` zaključana je admin lozinkom.** Pri prvom otvaranju postavljaš lozinku, a poslije je upisuješ na zaslonu za prijavu. Bez prijave server ne vraća ni potrošnju (`/api/admin/status` → 401) ni podatke o ključevima, putanje i zapis promjena. Prikazuje se samo je li lozinka postavljena. Na vrhu stranice su odbrojavanje sesije, **Promijeni lozinku** i **Odjava**.

- **Potrošnja i limiti po provideru**: današnji pozivi, uspješnost, prosječno trajanje i čekanja na limit. Gdje provider to javlja, prikazuje se i preostali broj poziva (Groq x-ratelimit zaglavlja ili procjena dnevnog limita). Prsten odbrojava do sljedećeg besplatnog odgovora (Pollinations: 1 u 45 s).
- **Status servisa uživo** (Pollinations tekst i slike, AI Horde s ETA reda čekanja), graf poziva u zadnja 24 h, zadnji pozivi (bez sadržaja promptova), pohrana i ograničenja aplikacije. Stranica se osvježava svakih 5 s.
- Svaki AI poziv bilježi se u `data/usage.jsonl` (provider, model, trajanje, status, limit zaglavlja). Ključevi i promptovi se ne bilježe.

### Šifrirani trezor API ključeva

Ključevi se mogu upisati izravno u aplikaciju (Admin → *API ključevi · šifrirani trezor*), bez restarta:

| Kontrola | Implementacija (`src/lib/secrets/vault.ts`, `src/app/api/admin/secrets/route.ts`) |
|---|---|
| Šifriranje u mirovanju | AES-256-GCM, nasumični 96-bitni IV po zapisu, 128-bitni auth tag. AAD veže šifrat uz naziv ključa, pa se izmijenjeni ili podmetnuti zapis odbija. |
| Hijerarhija ključeva | 256-bitni master ključ iz `SECRETS_MASTER_KEY` (env) ili jednom generiran u `~/.ai-social-studio/master.key`, izvan projekta i izvan `data/`, s pravima samo za vlasnika. HKDF-SHA256 iz njega izvodi zasebne ključeve za šifriranje i potpis sesija. Key-check vrijednost otkriva promjenu master ključa. |
| Samo upis | Vrijednost ključa nikad se ne vraća u preglednik, ne logira i ne izvozi. UI prikazuje samo „postavljen”, otisak (prvih 8 znakova SHA-256) i vrijeme. |
| Pristup | Admin lozinka: scrypt N=2¹⁵, r=8, p=1, 16-bajtni salt, usporedba u konstantnom vremenu. Politika jakosti: najmanje 12 znakova i 3 od 4 vrste znakova. Česte riječi (password, admin, 123456…) i ponavljanja se odbijaju. Nakon 5 pogrešnih pokušaja slijedi eksponencijalno zaključavanje od 30 s do 15 min. Brojač je spremljen u trezoru, pa ga restart servera ne poništava. Promjena lozinke traži trenutnu lozinku i odjavljuje sve ostale sesije. |
| Sesija | HttpOnly, SameSite=Strict kolačić s HMAC-SHA256 potpisom i registar sesija na serveru. Odjava zato poništava sesiju odmah. Sesija istječe nakon 15 min neaktivnosti, a najkasnije nakon 8 h. Pozadinsko osvježavanje dashboarda ne produžuje sesiju. Restart servera odjavljuje sve. Secure flag uključuje se na HTTPS-u. |
| CSRF / web | Provjera `Origin` i `Sec-Fetch-Site`, odgovori `no-store`, `nosniff`, `no-referrer`. Tijelo zahtjeva nikad se ne vraća u greškama. |
| Validacija | Prihvaća se bilo koji format ključa (8–500 znakova, bez razmaka i kontrolnih znakova). Gumb „Testiraj” šalje najjeftiniji autentificirani poziv (popis modela, bez troška). |
| Mreža | `npm run dev` i `npm start` vežu se samo na `127.0.0.1`. Za LAN postoji `npm run dev:lan`, ali tada obavezno koristi jaku admin lozinku. |
| Prioritet | Ključ iz `.env.local` ima prednost pred trezorom. Trezor (`data/secrets.vault.json`) i master ključ su izvan gita. |

Ograničenja: JavaScript ne može pouzdano obrisati string iz memorije, pa je dekriptirani ključ prisutan u memoriji poslužitelja dok se koristi. Za više korisnika i produkciju preporučuje se upravljani KMS (npr. AWS KMS, GCP KMS ili Azure Key Vault) umjesto lokalnog master ključa.

## Deploy: Vercel + Supabase

Javna verzija: **https://ai-social-studio-cyan.vercel.app**. Pristup je moguć samo uz prijavu: račun vlasnika, a registracija je isključena.

Na Vercelu disk nije trajan, pa hosting radi u načinu `DATA_BACKEND=supabase`:
- **Supabase** drži bazu (sve tablice uz RLS: svaki korisnik vidi samo svoje), datoteke (bucket `brand-assets`, prefiks po korisniku) i prijavu.
- **Postavke funkcija** spremaju se u korisnički profil (auth metadata), pa nije potrebna dodatna tablica.
- **API ključevi** su u Vercel → Settings → Environment Variables (šifrirano). Lokalni trezor i admin lozinka se na hostingu ne koriste, jer Admin štiti Supabase prijava.
- **Zapis AI poziva** ide u `/tmp` (`DATA_DIR=/tmp/ass-data`), pa vrijedi od zadnjeg pokretanja funkcije.
- **Proxy** osvježava Supabase sesiju, preusmjerava neprijavljene na `/login`, automatski dopušta Vercel domene (`VERCEL_URL`, `VERCEL_PROJECT_PRODUCTION_URL`) i u CSP-u dopušta spajanje na Supabase.

Koraci za vlastiti deploy:
1. Supabase projekt (npr. regija Frankfurt), zatim **SQL Editor** → zalijepi `supabase/setup.sql` (migracije 0001–0003) → Run.
2. **Authentication → Users → Add user** (Auto Confirm), zatim **Email provider → isključi „Allow new users to sign up”**.
3. Vercel varijable: `DATA_BACKEND=supabase`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (javan po dizajnu, tip *config*), `SUPABASE_STORAGE_BUCKET=brand-assets`, `DATA_DIR=/tmp/ass-data`, `TEXT_PROVIDER=auto`, `IMAGE_PROVIDER=auto` i opcionalno `GEMINI_API_KEY` / `GROQ_API_KEY` (tip *secret*).
4. `npx vercel link` i `npx vercel deploy --prod`. Provjera sheme: `npx tsx --conditions=react-server scripts/check-supabase-schema.ts`.

Ograničenje plana Hobby: funkcija traje najviše 300 s. Faze inače traju 4–120 s, a najdulje traje generiranje slika.

## Instagram analiza (faza 1b)

Instagram.com se ne dohvaća automatski (traži prijavu). Recept zato analizira materijal koji brend sam javno objavljuje: `recipe/gymbeam.json → brand.instagramNotes`. To su objave s javne link-in-bio stranice (https://linkin.bio/gymbeamhr/, 24 objave s captionom i poveznicom), poveznice iz bia i kratka **ljudska vizualna zapažanja** sa snimke mreže objava, jasno označena kao ljudski unos. Faza `01b_instagram_analiza` izrađuje ton, publiku, teme, stil, boje, prikaz proizvoda i osoba, formate, obrasce captiona i hashtagova. Daje i primjere s brojem objave i poveznicom, činjenice označene kao provjereno, zapažanje ili pretpostavka, iskrenu usporedbu s našim objavama i popis nedostupnih podataka. Pokreće se automatski u receptu ili naredbom `npm run docs -- recipe/gymbeam.json --ig`.

## Proizvodi: pronađi ih na stranici brenda

Na stranici brenda (kartica **Proizvodi**) i u fazi **Proizvodi** kampanje nalazi se **„Pronađi proizvode na stranici”**. Upiši riječ (npr. „protein”, „džem”) ili ostavi prazno, označi proizvode i klikni **Dodaj odabrane**. Svaki proizvod se odmah istraži sa službene stranice, a po želji se uveze i službena slika kao packshot. Proizvodi dodani iz radnog prostora odmah ulaze u kampanju.

- **Kako ih pronalazi (bez AI-ja):** (1) Shopify katalog `/products.json`, (2) `sitemap.xml` (WooCommerce, Magento, Shopify…), (3) naslovnica → stranice s popisom proizvoda → dublje poveznice. Svaka stranica se otvori i zadržava se samo ako je jedan proizvod: JSON-LD Product, `og:type=product`, ili službena slika i naslov bez popisa podstranica. Stranice kategorija se odbacuju.
- **Stranice bez JSON-LD-a** (npr. didaboza.hr): naziv, opis, službena slika, sastojci, cijena i tablica hranjivih vrijednosti izvlače se iz HTML-a, uz lokaciju svake vrijednosti i oznaku „provjeri prema etiketi”.
- **Provjera URL-a:** poveznica na sliku ili datoteku i naslovnica stranice odbijaju se uz objašnjenje.
- **Kampanja bez proizvoda:** faza Proizvodi prikazuje proizvode brenda koji nisu u kampanji, s gumbom **Dodaj sve**.

## Postavke: što je dio zadatka, a što dodatak (`/settings`)

Stranica **Postavke** (isti panel postoji i u Adminu) dijeli funkcije u dvije skupine:

- **Dio zadatka, uvijek uključeno:** brifing i brend (AI istraživanje weba), analiza s izvorima (provjereno / zapažanje / pretpostavka), plan 3 objave (cilj, format, koncept, zašto odgovara brendu), izrada i Studio uživo, QA, isporuka i recept s nastavkom, Admin s ključevima.
- **Dodatne funkcije, po zadanom isključene:** AI alati za caption, AI pomoć uz polja, kalendar, AI asistent, pretraga Ctrl+K, vodič, demo projekt, PWA. Uključuješ ih prekidačem, promjena vrijedi odmah i sprema se u `data/features.json`. Isključena stranica (npr. `/calendar`) nudi gumb „Uključi".

## Dokumenti isporuke bez ponovnog generiranja

```bash
npm run docs -- recipe/gymbeam.json                     # dopuni „zašto odgovara brendu” (faza 07b) i ponovno izradi OBJAVE.md
node scripts/build-report.mjs deliverables/gymbeam "oko 4 sata"   # PDF upute i osvrt (2 stranice)
```

`OBJAVE.md` sadrži za svaku objavu: format, cilj, funnel, KPI, koncept, **zašto odgovara brendu**, slajdove redom (poveznice na PNG), caption, hashtagove, alt tekst i izvore svake tvrdnje, a na kraju popis svih izvora (uključujući nedostupne) i ulaznih referenci.

## Alati za objave: A/B varijante, prijevod, hashtagovi

U radnom prostoru, u fazi **Copywriting**, ispod polja Hashtagovi nalazi se panel **AI alati**. Ništa se ne sprema dok ne klikneš „Spremi verziju" (Ctrl+S). Stara verzija ostaje u povijesti.

- **A/B varijante:** 3 različita pristupa istoj poruci (npr. pitanje publici, korist, kratko i izravno) s hookom i brojem znakova. Klikom „Koristi varijantu A/B/C" varijanta ide u editor i u pregled na mobitelu.
- **Prijevod:** engleski, njemački, slovenski, talijanski ili srpski (latinica). Prijevod je lokaliziran uz ton brenda, a nazivi proizvoda se ne prevode. Možeš ga kopirati ili zamijeniti caption.
- **Hashtagovi:** set po skupinama: brendirani (iz profila brenda), nišni (tema objave), široki i lokalni. Brendirani hashtagovi i zabranjeni izrazi automatski se miču iz ostalih skupina. Pojedine hashtagove možeš uključiti ili isključiti, a brojač preporučuje 8–15. **Veličine su procjena AI-ja, ne stvarni podaci s Instagrama.**

API: `POST /api/ai/caption-tools` `{ tool: "variants" | "translate" | "hashtags", conceptId, text?, lang? }`. Vraća samo prijedlog.

## Kalendar objava (`/calendar`)

- Mjesečni prikaz svih objava iz svih kampanja. Objavu **povučeš** na drugi dan, a vrijeme ostaje isto. Klikom upisuješ točan datum i vrijeme ili je uklanjaš iz kalendara.
- **Predloži raspored** stavlja neraspoređene objave u preporučene termine: uto 18:30, čet 19:00 i sub 10:30, redom objava. To je opća heuristika za fitness i lifestyle publiku u HR, ne podatak s računa (tako piše i u aplikaciji).
- **Izvoz .ics** (`GET /api/calendar`) za Google, Outlook i Apple kalendar. Svaka objava je događaj s captionom, hashtagovima, poveznicom na kampanju i podsjetnikom 30 min prije.
- Zakazivanje je samo planiranje: ne mijenja sadržaj, odobrenja ni stanje faza (`PATCH /api/concepts/:id/schedule`). Za Supabase postoji migracija `0002_schedule.sql`.

## Pretraga (Ctrl+K), vodič i mobilna verzija

- **Ctrl+K** (ili „Traži…" u izborniku) pretražuje kampanje, objave (i tekst captiona i hashtagove), brendove, stranice i radnje, npr. temu, AI asistenta ili vodič. Pretraga ne razlikuje dijakritike („cokolada" pronalazi „čokolada"). U radnom prostoru kampanje Ctrl+K otvara paletu radnji te kampanje, a ona ima stavku za pretragu cijele aplikacije.
- **Vodič za prvo korištenje** pokreće se sam pri prvom otvaranju početne stranice. Ima 7 koraka i osvjetljava stvarne elemente sučelja. Upravlja se tipkovnicom (← →, Esc), a ponovno se pokreće gumbom **Vodič** u izborniku ili kroz Ctrl+K.
- **Mobitel:** kompaktno zaglavlje (pretraga, admin, tema) i donja traka s karticama (Početna, Objave, **+ Nova**, Kalendar, Brendovi). Kalendar se na mobitelu prikazuje kao popis.
- **Instalacija (PWA):** manifest, ikone i service worker. U Chromeu ili Edgeu odaberi „Instaliraj aplikaciju", a na mobitelu „Dodaj na početni zaslon". Service worker namjerno **ne sprema podatke ni API odgovore**, samo prikazuje stranicu „Nema veze" kad server ne radi. Ikone se ponovno generiraju naredbom `node scripts/make-icons.mjs .`.

## Tema: svijetla, tamna ili prema sustavu

Prekidač je na dnu bočnog izbornika (na mobitelu u zaglavlju). Izbor se pamti u pregledniku i primjenjuje prije prvog iscrtavanja, pa nema bljeska pogrešne teme. Sve boje su CSS tokeni (`src/app/globals.css`, `[data-theme="light"]`). Pregled Instagram objave prati odabranu temu kao pravi Instagram.

## AI asistent (chatbot) i AI pomoć pri pisanju

- **AI asistent** (gumb dolje desno, `Ctrl+J`) razumije upute poput „izradi brend iz gymbeam.hr”, „skrati caption objave 1 i dodaj pitanje”, „pokreni autopilot” ili „regeneriraj copy”. AI samo **predlaže** radnje s bijele liste (otvori stranicu, izradi brend s weba, dodaj proizvod, izradi kampanju, pokreni fazu, autopilot, prepravi caption). Radnja koja mijenja podatke izvršava se tek kad klikneš „Izvrši”, a server svaki parametar ponovno validira i provjerava vlasništvo. Upute skrivene u podacima (web-stranice, captioni) ne mogu same pokrenuti radnju.
- **AI pomoć uz svako tekstualno polje** (Creative Studio i captioni): gumb „AI” nudi Kraće, Energičnije, Toplije, Jači hook, Profesionalnije, Ispravi pravopis ili vlastitu uputu. Prijedlog se prvo prikaže, a ti ga prihvatiš ili odbaciš. AI poštuje ton brenda i zabranjene izraze.
- **Objave** (`/posts`): biblioteka svih objava iz svih kampanja, s pretragom, filtrom po brendu i formatu, statusom i QA oznakama te gumbima za kopiranje captiona i preuzimanje PNG-a ili ZIP-a.

## Upravljanje kampanjama i brendovima

- Izbornik **⋯** na karticama kampanja (početna stranica, zaglavlje radnog prostora) nudi radnje *Otvori*, *Preimenuj*, *Dupliciraj* i *Obriši*. Dupliciranje zadržava brief i proizvode, ali bez generiranog sadržaja, pa je spremno za novi autopilot.
- Brend se briše iz izbornika **⋯** na popisu brendova ili iz *Opasne zone* na stranici brenda. Ako brend ima kampanje, traži se izričita potvrda da se brišu i one.
- Svako brisanje traži upis točnog naziva. Briše se i povezano: objave, slajdovi, pozadine, QA, exporti (i datoteke na disku), proizvodi, asseti i izvori.

## Sigurnosni sloj (`src/proxy.ts`)

- **DNS rebinding**: poslužuju se samo poznati hostovi (`localhost`, `127.0.0.1`; ostali preko `ALLOWED_HOSTS`).
- **CSRF**: svaki zahtjev koji mijenja stanje mora doći s istog izvora (`Sec-Fetch-Site` / `Origin`) i imati JSON ili multipart tijelo. Tako se blokiraju „simple” cross-site POST zahtjevi s bilo koje web-stranice prema lokalnom API-ju.
- **Zaglavlja**: CSP (`frame-ancestors 'none'`, `object-src 'none'`), `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Cross-Origin-Opener-Policy`, `Permissions-Policy`.
- Uz to već postoje: SSRF zaštita dohvata izvora, provjera stvarnog formata uploada, sigurni ključevi pohrane (bez `..`), šifrirani trezor ključeva i redigiranje lokalnih putanja iz exporta.

## Praćenje napretka i uređivanje uživo

- **AI istraživanje brenda** prikazuje korake (čitanje stranice, AI analiza, popunjavanje), postotak, proteklo vrijeme i procjenu do kraja.
- **Faze i autopilot**: panel napretka prati stvarne podkorake s poslužitelja (npr. „caption 2/3”, „pozadina 1/3”, preko `/api/campaigns/:id/progress`). Prikazuje postotak, proteklo vrijeme i ETA, koji se računa iz prosjeka prethodnih izvođenja ili tipičnog trajanja aktivnog providera. Autopilot uz to prikazuje ukupan napredak i trajanje svake faze.
- **Creative Studio**: svaka promjena teksta, layouta, stila, packshota ili pozadine renderira se na poslužitelju (pravi PNG, ~250 ms nakon tipkanja). Pregled se vidi u mobitelu i u sličici slajda (oznaka „uživo”), a zastarjeli renderi se prekidaju. `Ctrl+S` sprema novu verziju.
- **Copywriting**: uz svaki caption nalazi se Instagram pregled u mobitelu koji se mijenja dok tipkaš, uz brojač znakova. `Ctrl+S` sprema verziju.

## API ključevi (`.env.local`), svi opcionalni

| Varijabla | Svrha |
|---|---|
| `TEXT_PROVIDER` / `IMAGE_PROVIDER` | `auto` (zadano) ili eksplicitni provider (vidi `.env.example`) |
| `SECRETS_MASTER_KEY` | Opcionalni 32-bajtni master ključ trezora (64 hex znaka ili base64). Bez njega se generira `~/.ai-social-studio/master.key`. |
| `GEMINI_API_KEY` / `GROQ_API_KEY` | Besplatni ključevi za brži tekstualni AI |
| `ANTHROPIC_API_KEY` | Claude (`ANTHROPIC_MODEL`, zadano `claude-opus-5-5`; `ANTHROPIC_EFFORT`, zadano `high`), uz server-side fallback |
| `OPENAI_API_KEY` | `gpt-image-1` za pozadine. Prompt zabranjuje proizvode, ambalažu, logotipe i tekst. |
| `POLLINATIONS_API_KEY` | Diže limite besplatnog Pollinations tiera |
| `DATA_BACKEND=supabase` + `NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Postgres, Storage i Auth |

Svi ključevi čitaju se isključivo na serveru (`src/lib/util/env.ts` je `server-only`).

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

- Predane objave generirane su **besplatnim Pollinations providerom** (tekst i slike). Anthropic i OpenAI adapteri implementirani su prema službenom SDK-u i API-ju, ali u ovom okruženju nisu pokrenuti protiv stvarnog API-ja. Kvaliteta besplatnih modela je niža od Claudea, pa ljudski pregled ostaje obavezan.
- Besplatni tier je spor (~45 s po AI odgovoru) i ima limit duljine prompta. Predugi prompti skraćuju se tako da ostanu početak i kraj. Za brži rad koristi besplatni Gemini ili Groq ključ.
- Supabase adapter i autentikacija nisu testirani protiv stvarne instance.
- Instagram feed se ne može automatski analizirati bez prijave ili Meta Graph API pristupa. Analiza se zato temelji na zalijepljenom biu i opisima objava. Objavljivanje i zakazivanje objava nisu implementirani.
- Lokalni backend (JSON datoteka) namijenjen je jednom korisniku i jednom procesu. Za timski rad koristi Supabase.
- Pravopis koristi hunspell hr_HR uz popis domenskih pojmova. Nepoznate riječi idu na HUMAN REVIEW, ne na FAIL.
- Detekcija tvrdnji temelji se na pravilima (brojevi s jedinicama, zabranjeni izrazi, tvrdnje o učinku uz spomen proizvoda). Može propustiti suptilne tvrdnje, pa je potreban ljudski pregled.
- Faze se izvršavaju sinkrono unutar HTTP zahtjeva (do 300 s). Za velike kampanje u produkciji preporučuje se red poslova (npr. Supabase queue ili Inngest).
- Product research ovisi o strukturiranim podacima (JSON-LD) na stranici. Stranice bez njih označavaju se za ručni unos, a podaci se ne izmišljaju.

Detalji arhitekture: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md). Prethodni prototip v1.1 sačuvan je u [`legacy/prototype-v1.1`](legacy/prototype-v1.1).
