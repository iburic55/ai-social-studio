import "server-only";
import { z } from "zod";
import type { Brand, CaptionSet, Content, Lang, Media, Project } from "@/lib/types";
import { catLabel, CATEGORIES, typeLabel } from "@/lib/catalog";
import { pick } from "@/lib/util";
import { config } from "../config";
import { AppError } from "../errors";
import { storage } from "../storage";

const Out = z.object({
  title: z.string().min(1).max(200),
  body: z.string().min(1).max(2000),
  hashtags: z.array(z.string()).min(3).max(30),
  cta: z.string().min(1).max(300),
  story: z.string().min(1).max(300),
});

export const aiConfigured = () => Boolean(config.openaiKey);

/** OpenAI caption generation (server-side only; the key never reaches the browser). */
export async function captionsOpenAI(args: { content: Content; project: Project; brand: Brand; lang: Lang; photos: Media[] }): Promise<CaptionSet> {
  const { content, project, brand, lang } = args;
  const images: { type: "image_url"; image_url: { url: string; detail: "low" } }[] = [];
  for (const m of args.photos.slice(0, 4)) {
    if (!m.keys.thumb) continue;
    try {
      const b = await storage().get(m.keys.thumb);
      images.push({ type: "image_url", image_url: { url: `data:image/jpeg;base64,${b.toString("base64")}`, detail: "low" } });
    } catch {
      /* skip */
    }
  }
  const language = lang === "hr" ? "hrvatskom (standardni hrvatski, ijekavica, bez srbizama)" : "English";
  const system = `Ti si copywriter za profesionalni foto studio "${brand.studioName}" (${brand.city}). Pišeš Instagram tekstove na jeziku: ${language}.
Ton komunikacije studija: ${brand.voice}
Pravila: bez izmišljenih činjenica (imena klijenata, cijena, datuma, nagrada); bez lažnih obećanja; najviše 2-3 emojija; hashtagovi bez razmaka, relevantni za kategoriju i lokaciju; poziv na rezervaciju upućuje na ${brand.website || "link u biu"}${brand.instagram ? " / " + brand.instagram : ""}.
Vrati ISKLJUČIVO JSON: {"title": string, "body": string (opis, 300-900 znakova, odlomci s \\n), "hashtags": string[] (15-25, s #), "cta": string (poziv na rezervaciju), "story": string (kratak tekst za Story, do 90 znakova)}.`;
  const user = `Vrsta objave: ${typeLabel(content.type)}. Kategorija: ${catLabel(project.category)}. Projekt: "${project.name}". Stil: ${content.style}. ${
    project.notes ? "Bilješke fotografkinje: " + project.notes : ""
  } Tekstovi na videu: ${content.textLayers.map((t) => t.text).join(" / ") || "—"}. Priložene su neke od fotografija — opiši atmosferu koju stvarno vidiš, bez nagađanja o identitetu ljudi.`;

  const res = await fetch(`${config.openaiBaseUrl}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${config.openaiKey}` },
    body: JSON.stringify({
      model: config.openaiModel,
      temperature: 0.8,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: system },
        { role: "user", content: [{ type: "text", text: user }, ...images] },
      ],
    }),
    signal: AbortSignal.timeout(60_000),
  }).catch((e) => {
    throw new AppError("OpenAI nije dostupan: " + (e instanceof Error ? e.message : String(e)), 502);
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => "");
    const msg = res.status === 401 ? "OpenAI ključ nije ispravan (401)." : res.status === 429 ? "OpenAI: prekoračen limit ili nema kredita (429)." : `OpenAI greška ${res.status}.`;
    throw new AppError(msg + (txt ? " " + txt.slice(0, 200) : ""), 502);
  }
  const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  let parsed;
  try {
    parsed = Out.parse(JSON.parse(data.choices?.[0]?.message?.content ?? "{}"));
  } catch {
    throw new AppError("OpenAI je vratio neočekivan format. Pokušajte ponovno.", 502);
  }
  return { lang, ...parsed, hashtags: cleanTags(parsed.hashtags), source: "openai" };
}

const cleanTags = (tags: string[]) => [...new Set(tags.map((t) => "#" + t.replace(/^#+/, "").replace(/\s+/g, "").toLowerCase()).filter((t) => t.length > 2))].slice(0, 30);

// ---------------------------------------------------------------------------
// Demo mode (no API key): template-based texts, clearly marked as demo.
// ---------------------------------------------------------------------------
const HR: Record<string, { titles: string[]; bodies: string[]; tags: string[] }> = {
  family: {
    titles: ["Male stvari, velike uspomene", "Obiteljski trenuci koji ostaju", "Smijeh koji se ne glumi"],
    bodies: [
      "Najljepše fotografije nastaju kad zaboravite na kameru. Na ovom obiteljskom fotografiranju bilo je mjesta za trčanje, zagrljaje i pokoji nestašni pogled — baš onako kako izgleda pravi život.\n\nNe tražim savršene poze. Vodim pokret i hvatam ono između: ruku koja traži ruku, pogled koji kaže sve.",
      "Djeca rastu brže nego što stignemo trepnuti. Zato volim ovakve dane — bez žurbe, bez ukočenih osmijeha, samo vi i vaši najdraži.\n\nOve fotografije za nekoliko godina neće biti samo lijepe. Bit će dragocjene.",
    ],
    tags: ["#obiteljskofotografiranje", "#obiteljskefotografije", "#djecjafotografija", "#obitelj", "#familyphotography", "#lifestylephotography", "#documentaryfamily"],
  },
  wedding: {
    titles: ["Vaš dan, vaša priča", "Ljubav bez poziranja", "Zauvijek počinje ovdje"],
    bodies: [
      "Vjenčanje ne pamtimo po savršenim pozama, nego po trenucima: drhtavim rukama prije zavjeta, smijehu prijatelja, prvom plesu koji je trajao kraće nego što ste htjeli.\n\nMoj posao je da te trenutke sačuvam onakvima kakvi su bili — iskreni i bezvremenski.",
      "Dok vi živite svoj dan, ja pratim priču. Bez prekidanja, bez namještanja — samo emocija, svjetlo i ljudi koje volite.",
    ],
    tags: ["#vjencanje", "#fotografvjencanja", "#vjencanjehrvatska", "#weddingphotography", "#croatiawedding", "#documentaryweddings", "#mladenci"],
  },
  portrait: {
    titles: ["Iskreno. Prirodno. Vi.", "Portret koji priča priču", "Pokret, ne poza"],
    bodies: [
      "Dobar portret ne nastaje kad kažete 'sir'. Nastaje kad se opustite, kad se nasmijete na šalu ili kad zaboravite da vas gledam kroz objektiv.\n\nTako sam radila i ovdje — kroz pokret i razgovor, ne kroz ukočene poze.",
    ],
    tags: ["#portret", "#portretnafotografija", "#portraitphotography", "#personalbranding", "#poslovniportret", "#naturallight"],
  },
  beauty: {
    titles: ["Svjetlo koje laska", "Beauty session", "Detalji čine razliku"],
    bodies: ["Beauty fotografija je igra svjetla, teksture i detalja. Na ovom snimanju fokus je bio na prirodnoj ljepoti — bez pretjerane retuše, s puno pažnje na izraz.\n\nKad se osjećate dobro, to se vidi na fotografiji."],
    tags: ["#beautyphotography", "#beautyshoot", "#makeup", "#beautyportrait", "#fashionphotography", "#studiofotografija"],
  },
  product: {
    titles: ["Proizvod u najboljem svjetlu", "Fotografija koja prodaje"],
    bodies: ["Dobra produktna fotografija pokazuje ono što kupac ne može dodirnuti: teksturu, kvalitetu i karakter proizvoda.\n\nSvjetlo, kompozicija i detalji — sve u službi vašeg brenda."],
    tags: ["#produktnafotografija", "#productphotography", "#ecommerce", "#brandphotography", "#commercialphotography"],
  },
  event: {
    titles: ["Atmosfera koja se pamti", "Trenuci s događaja"],
    bodies: ["Događaj traje nekoliko sati, a fotografije cijeli život. Pratila sam atmosferu, ljude i male detalje koji su ovaj dan učinili posebnim."],
    tags: ["#eventphotography", "#fotografiranjedogadaja", "#proslava", "#krstenje", "#rodendan", "#documentaryphotography"],
  },
  other: { titles: ["Priče kroz objektiv"], bodies: ["Svaki projekt je nova priča. Ovaj put — iskreni trenuci, prirodno svjetlo i puno emocije."], tags: ["#fotografija", "#photography", "#fotostudio"] },
};

const EN: Record<string, { titles: string[]; bodies: string[]; tags: string[] }> = {
  family: {
    titles: ["Small things, big memories", "Family moments that stay", "Laughter you can't fake"],
    bodies: ["The best photographs happen when you forget about the camera. This family session was all about running, hugging and a few cheeky looks — just like real life.\n\nI don't chase perfect poses. I guide movement and catch what happens in between."],
    tags: ["#familyphotography", "#familysession", "#documentaryfamily", "#lifestylephotography", "#childhoodunplugged", "#croatiaphotographer"],
  },
  wedding: {
    titles: ["Your day, your story", "Love without posing"],
    bodies: ["We don't remember weddings for perfect poses, but for moments: shaking hands before the vows, friends' laughter, a first dance that ended too soon.\n\nMy job is to keep those moments exactly as they were — honest and timeless."],
    tags: ["#weddingphotography", "#croatiawedding", "#destinationwedding", "#documentaryweddings", "#weddingphotographer", "#bride"],
  },
  portrait: {
    titles: ["Honest. Natural. You.", "Movement, not poses"],
    bodies: ["A good portrait isn't made when you say 'cheese'. It happens when you relax, laugh at a joke, or forget I'm looking through the lens."],
    tags: ["#portraitphotography", "#naturalportrait", "#personalbranding", "#portraitsession", "#croatiaphotographer"],
  },
  beauty: { titles: ["Light that flatters", "Beauty session"], bodies: ["Beauty photography is a play of light, texture and detail — natural beauty, minimal retouching, maximum expression."], tags: ["#beautyphotography", "#beautyshoot", "#beautyportrait", "#makeupartist", "#studiophotography"] },
  product: { titles: ["Your product in its best light"], bodies: ["Great product photography shows what customers can't touch: texture, quality and character."], tags: ["#productphotography", "#ecommercephotography", "#brandphotography", "#commercialphotography"] },
  event: { titles: ["An atmosphere to remember"], bodies: ["An event lasts a few hours, the photographs last a lifetime. I followed the atmosphere, the people and the little details."], tags: ["#eventphotography", "#celebration", "#documentaryphotography", "#eventphotographer"] },
  other: { titles: ["Stories through the lens"], bodies: ["Every project is a new story — honest moments, natural light and plenty of emotion."], tags: ["#photography", "#photostudio", "#storytelling"] },
};

export function captionsDemo(args: { content: Content; project: Project; brand: Brand; lang: Lang }): CaptionSet {
  const { project, brand, lang } = args;
  const lib = (lang === "hr" ? HR : EN)[project.category] ?? (lang === "hr" ? HR : EN).other;
  const city = brand.city.split("·")[0]?.trim();
  const cityTag = city ? "#" + city.toLowerCase().replace(/\s+/g, "") + (lang === "hr" ? "" : "photographer") : "";
  const studioTag = "#" + brand.studioName.toLowerCase().replace(/[^a-z0-9]/g, "");
  const cta =
    lang === "hr"
      ? `Želite svoju priču? Pišite mi u poruke ili rezervirajte termin na ${brand.website || "linku u biu"}. Odgovaram unutar 24 sata.`
      : `Want your own story told? Send me a message or book your date at ${brand.website || "the link in bio"}.`;
  const story = lang === "hr" ? pick(["Nova priča je vani ✨ Pogledajte Reel!", "Slobodni termini za ovaj mjesec — javite se!", "Iza kadra: pogledajte cijeli Reel"]) : pick(["New story is out ✨ Watch the Reel!", "Booking now — limited dates this month", "Behind the scenes: watch the full Reel"]);
  const catTag = lang === "hr" ? "#" + catLabel(project.category).toLowerCase() : "#" + (CATEGORIES.find((c) => c.id === project.category)?.en.toLowerCase() ?? "photo");
  return {
    lang,
    title: pick(lib.titles),
    body: pick(lib.bodies),
    hashtags: cleanTags([...lib.tags, catTag, cityTag, studioTag, lang === "hr" ? "#fotografhrvatska" : "#croatia", "#reels", "#instareels"].filter(Boolean)),
    cta,
    story,
    source: "demo",
  };
}
