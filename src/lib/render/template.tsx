/* Satori element tree for a slide. Every element uses display:flex (satori requirement). */
import type { ReactNode } from "react";
import type { LayoutResult, TextBox } from "./layout";
import { loadFonts } from "./fonts";

export type TemplateAssets = {
  backgroundDataUri?: string | null;
  images: Record<string, string>; // assetId -> data URI
};

const fam = (t: TextBox) => loadFonts()[t.font].family;
const weight = (t: TextBox) => loadFonts()[t.font].weight;

function Text({ t }: { t: TextBox }) {
  const isPill = Boolean(t.background);
  return (
    <div
      style={{
        position: "absolute",
        left: t.x,
        top: t.y,
        width: t.w,
        height: isPill ? t.h : undefined,
        display: "flex",
        flexDirection: "column",
        alignItems: isPill ? "center" : t.align === "center" ? "center" : t.align === "right" ? "flex-end" : "flex-start",
        justifyContent: isPill ? "center" : "flex-start",
        backgroundColor: t.background,
        borderRadius: isPill ? 999 : 0,
      }}
    >
      {t.lines.map((line, i) => (
        <div
          key={i}
          style={{
            display: "flex",
            fontFamily: fam(t),
            fontWeight: weight(t),
            fontSize: t.fontSize,
            lineHeight: `${Math.round(t.fontSize * t.lineHeight)}px`,
            letterSpacing: t.letterSpacing,
            color: t.color,
            whiteSpace: "nowrap",
          }}
        >
          {line}
        </div>
      ))}
    </div>
  );
}

export function SlideTree({ layout, assets, hideText = false }: { layout: LayoutResult; assets: TemplateAssets; hideText?: boolean }): ReactNode {
  const p = layout.palette;
  const hasBg = Boolean(assets.backgroundDataUri);
  return (
    <div style={{ width: layout.width, height: layout.height, display: "flex", position: "relative", backgroundColor: p.bg, overflow: "hidden" }}>
      {hasBg ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={assets.backgroundDataUri!} width={layout.width} height={layout.height} style={{ position: "absolute", left: 0, top: 0, width: layout.width, height: layout.height, objectFit: "cover" }} />
      ) : null}
      {hasBg ? (
        <div
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            width: layout.width,
            height: layout.height,
            display: "flex",
            backgroundImage: `linear-gradient(180deg, ${hex(p.scrim, 0.35)} 0%, ${hex(p.scrim, 0.55)} 45%, ${hex(p.scrim, 0.92)} 100%)`,
          }}
        />
      ) : null}
      {/* accent rule */}
      <div style={{ position: "absolute", left: layout.safe.x, top: layout.safe.y + 64, width: 72, height: 6, display: "flex", backgroundColor: p.accent === p.bg ? p.text : p.accent }} />
      {layout.images.map((img) => {
        const src = assets.images[img.assetId];
        if (!src) return null;
        return (
          <div
            key={img.assetId + img.role}
            style={{
              position: "absolute",
              left: img.x,
              top: img.y,
              width: img.w,
              height: img.h,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: img.card ? p.card : undefined,
              borderRadius: img.card ? 28 : 0,
              padding: img.card ? 24 : 0,
              boxSizing: "border-box",
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} style={{ width: "100%", height: "100%", objectFit: "contain" }} />
          </div>
        );
      })}
      {hideText ? null : layout.texts.map((t, i) => <Text key={i} t={t} />)}
    </div>
  );
}

function hex(color: string, alpha: number) {
  const m = color.replace("#", "");
  if (m.length !== 6) return color;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(m.slice(i, i + 2), 16));
  return `rgba(${r},${g},${b},${alpha})`;
}
