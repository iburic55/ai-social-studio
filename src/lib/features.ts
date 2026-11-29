/**
 * Feature switches. "core" = what the assignment requires (always on, shown for transparency);
 * "extra" = additions the user turns on or off in Postavke / Admin. Shared by server and client.
 */
export type FeatureKey = "assistant" | "calendar" | "captionTools" | "aiAssist" | "search" | "tour" | "pwa" | "demo";

export type FeatureDef = { key: FeatureKey; label: string; desc: string; icon: string };

export const CORE: { label: string; desc: string; icon: string }[] = [
  { label: "Brifing i brend", desc: "Web, Instagram, proizvodi, slike i reference. AI istraži stranicu i popuni profil", icon: "store" },
  { label: "Analiza s izvorima", desc: "Provjereno, zapažanje ili pretpostavka, uz poveznice i nedostupne izvore", icon: "search-check" },
  { label: "Plan: 3 objave", desc: "Cilj, format, koncept i obrazloženje za svaku objavu", icon: "lightbulb" },
  { label: "Izrada i Studio uživo", desc: "Slajdovi, službeni packshot i uređivanje uz pregled u mobitelu", icon: "palette" },
  { label: "Provjera kvalitete", desc: "QA pravila brenda, tvrdnje prema izvorima, ljudsko odobrenje", icon: "shield-check" },
  { label: "Isporuka i recept", desc: "ZIP, PNG, captioni, promptovi; faze s nastavkom od spremljene faze", icon: "package" },
  { label: "Admin i ključevi", desc: "Besplatni limiti i šifrirani trezor, zaštićeno lozinkom", icon: "gauge" },
];

export const EXTRAS: FeatureDef[] = [
  { key: "captionTools", label: "AI alati za caption", desc: "A/B varijante, prijevod na 5 jezika i istraživanje hashtagova", icon: "shuffle" },
  { key: "aiAssist", label: "AI pomoć uz polja", desc: "Gumb „AI” uz tekstove: skrati, energičnije, hook, ispravi pravopis", icon: "wand" },
  { key: "calendar", label: "Kalendar objava", desc: "Raspored po danima, preporučeni termini i izvoz .ics", icon: "calendar" },
  { key: "assistant", label: "AI asistent (chatbot)", desc: "Napiši što želiš, a asistent predloži i uz potvrdu izvrši radnju · Ctrl+J", icon: "bot" },
  { key: "search", label: "Pretraga Ctrl+K", desc: "Brzo pronađi kampanju, objavu, brend ili radnju", icon: "search" },
  { key: "tour", label: "Vodič kroz aplikaciju", desc: "Obilazak u 7 koraka pri prvom otvaranju", icon: "compass" },
  { key: "demo", label: "Demo projekt", desc: "Gumb za učitavanje gotovog GymBeam demo projekta", icon: "flask" },
  { key: "pwa", label: "Instalacija kao aplikacija", desc: "PWA: ikona na početnom zaslonu i stranica „Nema veze”", icon: "smartphone" },
];

export type Features = Record<FeatureKey, boolean>;
/** Extras are off until the user decides. */
export const DEFAULT_FEATURES: Features = Object.fromEntries(EXTRAS.map((f) => [f.key, false])) as Features;
