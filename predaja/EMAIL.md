# Mail za predaju

**Prima:** velimir@filmconnect.com
**Naslov:** Predaja praktičnog zadatka: AI recept, od Instagram brenda do tri gotove objave (GymBeam HR)

**Privitci (ukupno oko 16 MB):**
1. `Upute_i_osvrt.pdf`: kratki PDF s uputama i osvrtom (2 stranice)
2. `GymBeam_3_objave.zip`: tri gotove objave (PNG + tekstovi), analiza, promptovi, QA, međurezultati faza i ulazi
3. `AI_Social_Studio_kod.zip`: izvorni kod aplikacije i recepta, s primjerom konfiguracije bez ključeva (`.env.example`)

---

Poštovani,

u privitku šaljem rješenje praktičnog zadatka „Od Instagram brenda do tri gotove objave”.

**Brend:** GymBeam Hrvatska, Instagram [@gymbeamhr](https://www.instagram.com/gymbeamhr/), web https://gymbeam.hr/
Brend sam izabrao zato što webshop za svaki proizvod objavljuje strukturirane podatke (SKU, EAN, sastav, nutritivna tablica, upute). Tako se svaka tvrdnja u objavi može provjeriti prema službenom izvoru. Proizvodi u kampanji su Just Whey Grass-Fed Protein i 100% Kreatin monohidrat.

**Tri gotove objave** (u `GymBeam_3_objave.zip`, svaka u svojoj mapi, s captionom, hashtagovima, alt tekstom, ciljem, obrazloženjem i izvorima tvrdnji):
- **Objava 1: Proteini, bez kompliciranja.** Karusel od 6 slajdova plus 3 story kadra. Cilj: spremanja, kroz edukaciju o porciji i pripremi.
- **Objava 2: Pitanje za tvoju rutinu.** Story niz s anketom (3 kadra) plus 3 feed verzije. Cilj: reakcije i komentari.
- **Objava 3: Kreatin, provjeri detalje.** Jedna slika (feed plus story). Cilj: klik na stranicu proizvoda (interes za kupnju).

**Recept:** web-aplikacija (Next.js + TypeScript) i recept koji jednom naredbom ponovi cijeli postupak, s nastavkom od zadnje spremljene faze:

```
git clone https://github.com/iburic55/ai-social-studio
cd ai-social-studio && npm install
cp .env.example .env.local
npm run recipe -- recipe/gymbeam.json      # ili: npm run dev → localhost:3000
```

- Kod: https://github.com/iburic55/ai-social-studio (isti kod je i u ZIP-u u privitku)
- Hostana verzija: https://ai-social-studio-cyan.vercel.app (traži prijavu, pa za ponavljanje preporučujem lokalno pokretanje)
- API ključevi nisu potrebni. Tekst i slike po zadanim postavkama idu preko besplatnog Pollinations API-ja. Gemini, Groq, Claude i OpenAI mogu se uključiti po želji, a ključevi se ne šalju.

Postupak je podijeljen na faze: ulazi i brifing, analiza brenda i Instagram profila, istraživanje proizvoda, strategija, copywriting, generiranje vizuala, kompozicija, provjera konzistentnosti brenda i QA, ljudska dorada te izvoz. Svaka faza sprema međurezultat u `medurezultati_faza/`. U PDF-u su opisani pokretanje, faze, ključne odluke, provjera rezultata, ograničenja, utrošeno vrijeme, primjer vlastite dorade AI prijedloga i prijedlog daljnjeg unapređenja (učenje iz komentara, odobrenja i rezultata objava).

Sadržaj je demonstracijski i GymBeam ga nije odobrio. Packshotovi proizvoda su službeni i umeću se kao zaseban sloj. AI generira samo pozadine i scene.

Stojim na raspolaganju za sva pitanja ili kratku demonstraciju uživo.

Lijep pozdrav,
Ivan Burić
