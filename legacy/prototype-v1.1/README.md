# AI Social Studio — funkcionalni prototip

## Pokretanje
- Raspakiraj ZIP.
- Otvori `index.html` u modernom pregledniku. Nije potrebna instalacija, server ni API ključ.
- Aplikacija radi lokalno i sprema stanje u `localStorage` preglednika.

## Funkcionalnosti
- Briefing: uređivanje naziva projekta, brenda, publike, cilja, proizvoda, ograničenja i izvora.
- Brand research: source register s URL-ovima, tipom izvora i statusom provjere.
- Content strategy: tri odvojena koncepta i funnel/KPI pregled.
- Creative studio: prompt builder koji koristi brief i koncept; uređivanje naslova, captiona i alt teksta; učitavanje vlastitih slikovnih asseta do 5 MB po objavi.
- Quality control: 10-točaka QA checklist s automatskim postotkom napretka.
- Delivery: JSON projekta, Markdown handoff i QA tekstualni izvještaj; approval record.
- Canva dizajni: poveznice na tri uređiva koncepta.

## Važna ograničenja
Ovo je funkcionalni front-end prototip, ne produkcijski SaaS. Ne poziva AI API: promptove kopiraš u svoj odabrani AI alat. Ne dohvaća Instagram/Meta podatke, ne objavljuje i ne zakazuje sadržaj. Podaci su lokalni u pregledniku i nisu sinkronizirani među uređajima. Canva linkovi su odvojeni dokumenti.

## Za produkciju
Dodati backend (npr. Node/Python), bazu podataka, autentikaciju, timske role, storage, server-side secrets, audit log, AI provider adaptere, moderation/claim-check pipeline, Meta Graph API uz odobrenja te analitiku rezultata.
