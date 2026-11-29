// Generates the PWA icons in public/icons from an inline SVG (lime→cyan sparkle tile). Usage: node scripts/make-icons.mjs .
import sharp from "sharp";
import path from "node:path";
const dir = path.join(process.argv[2], "public", "icons");
const svg = (pad) => `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#c6f432"/><stop offset=".55" stop-color="#c6f432"/><stop offset="1" stop-color="#7dd3fc"/></linearGradient></defs>
  <rect width="512" height="512" rx="${pad ? 0 : 112}" fill="${pad ? "#0b0c0c" : "url(#g)"}"/>
  ${pad ? `<rect x="${pad}" y="${pad}" width="${512 - 2 * pad}" height="${512 - 2 * pad}" rx="90" fill="url(#g)"/>` : ""}
  <g transform="translate(256 256) scale(${pad ? 0.72 : 1})" fill="#0b0c0c">
    <path d="M0-150 C14-60 60-14 150 0 C60 14 14 60 0 150 C-14 60 -60 14 -150 0 C-60 -14 -14 -60 0 -150Z"/>
    <path transform="translate(110 -110) scale(.32)" d="M0-150 C14-60 60-14 150 0 C60 14 14 60 0 150 C-14 60 -60 14 -150 0 C-60 -14 -14 -60 0 -150Z"/>
    <path transform="translate(-112 112) scale(.22)" d="M0-150 C14-60 60-14 150 0 C60 14 14 60 0 150 C-14 60 -60 14 -150 0 C-60 -14 -14 -60 0 -150Z"/>
  </g>
</svg>`;
const out = [["icon-192.png", 192, 0], ["icon-512.png", 512, 0], ["maskable-512.png", 512, 64], ["apple-touch-icon.png", 180, 0]];
for (const [name, size, pad] of out) await sharp(Buffer.from(svg(pad))).resize(size, size).png().toFile(path.join(dir, name));
await sharp(Buffer.from(svg(0))).resize(64, 64).png().toFile(path.join(dir, "favicon-64.png"));
console.log("icons ok");
