import http from "node:http";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";

/** Synthetic product page (test fixture — not real brand data). */
export function productHtml() {
  const product = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Product",
        name: "Test Whey – FixtureBrand",
        description: "Test proizvod. Najmanje 20 g bjelančevina po dozi.",
        image: ["/img/packshot.png"],
        brand: { "@type": "Brand", name: "FixtureBrand" },
        sku: "1000",
        offers: {
          "@type": "AggregateOffer",
          offers: [
            { "@type": "Offer", name: "Test Whey 1000 g - bez okusa", price: 29.9, priceCurrency: "EUR", gtin13: "111", sku: "1001" },
            { "@type": "Offer", name: "Test Whey 1000 g - vanilija", price: 31.9, priceCurrency: "EUR", gtin13: "222", sku: "1002" },
          ],
        },
        additionalProperty: [
          { "@type": "PropertyValue", name: "EAN", value: "111" },
          { "@type": "PropertyValue", name: "Veličina doze", value: "30 g" },
          { "@type": "PropertyValue", name: "Upotreba", value: "Pomiješajte 1 mjericu (30 g) s 250 ml vode." },
          { "@type": "PropertyValue", name: "Marketing Composition", value: "Koncentrat proteina sirutke, aroma." },
          { "@type": "PropertyValue", name: "Proteini", value: "100 g: 70 g; 1 porcija (30 g): 21 g; *RDI (30 g): 42 %" },
          { "@type": "PropertyValue", name: "Energetska vrijednost", value: "100 g: 1500 kJ / 360 kcal; 1 porcija (30 g): 450 kJ / 108 kcal" },
        ],
      },
    ],
  };
  const faq = { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: [{ "@type": "Question", name: "Koliko proteina?", acceptedAnswer: { "@type": "Answer", text: "Jedna mjerica daje 21 g proteina." } }] };
  return `<!doctype html><html lang="hr"><head><title>Test Whey | Fixture</title><meta name="description" content="Fixture trgovina za testove."><meta name="theme-color" content="#123456">
<script type="application/ld+json">${JSON.stringify(product)}</script><script type="application/ld+json">${JSON.stringify(faq)}</script></head>
<body><h1>Test Whey</h1><h2>Proteini</h2><p>Tekst stranice.</p></body></html>`;
}

export async function packshotPng() {
  return sharp({ create: { width: 600, height: 800, channels: 4, background: { r: 240, g: 240, b: 240, alpha: 1 } } })
    .composite([{ input: Buffer.from(`<svg width="600" height="800"><rect x="150" y="150" width="300" height="500" rx="40" fill="#e05a1a"/></svg>`) }])
    .png()
    .toBuffer();
}

export async function startFixtureServer() {
  const png = await packshotPng();
  const server = http.createServer((req, res) => {
    if (req.url?.startsWith("/product")) {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(productHtml());
    } else if (req.url === "/") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(`<html lang="hr"><head><title>FixtureBrand</title><meta name="description" content="Fixture brand za testove."><meta name="theme-color" content="#ff8c32"></head><body><h1>Dobrodošli</h1></body></html>`);
    } else if (req.url === "/img/packshot.png") {
      res.writeHead(200, { "content-type": "image/png" });
      res.end(png);
    } else {
      res.writeHead(404);
      res.end("nope");
    }
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address() as { port: number };
  return { base: `http://127.0.0.1:${port}`, close: () => new Promise<void>((r) => server.close(() => r())) };
}

export function tempDataDir() {
  return mkdtempSync(path.join(tmpdir(), "ass-test-"));
}
