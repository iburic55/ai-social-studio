import "server-only";
// Procedurally painted demo "photographs" (no external images, works offline).
// They are clearly labelled as demo material in the UI.
import { seeded } from "@/lib/util";
import { makeCanvas } from "../render/canvas";

export type Scene = "field" | "beach" | "studio" | "forest" | "closeup" | "wedding" | "chapel" | "portrait" | "beauty" | "product";

type Ctx = CanvasRenderingContext2D;

function person(ctx: Ctx, x: number, ground: number, h: number, color: string, o: { dress?: boolean; child?: boolean; armL?: number; armR?: number } = {}) {
  const head = h * (o.child ? 0.1 : 0.075);
  const shoulderW = h * (o.child ? 0.2 : 0.23);
  const hipW = h * 0.17;
  const top = ground - h;
  ctx.save();
  ctx.fillStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = h * 0.03;
  // head
  ctx.beginPath();
  ctx.ellipse(x, top + head, head * 0.85, head, 0, 0, Math.PI * 2);
  ctx.fill();
  // neck + torso
  const sy = top + head * 2.1;
  const hy = top + h * 0.55;
  ctx.beginPath();
  ctx.moveTo(x - shoulderW / 2, sy + head * 0.3);
  ctx.quadraticCurveTo(x, sy - head * 0.4, x + shoulderW / 2, sy + head * 0.3);
  if (o.dress) {
    ctx.lineTo(x + hipW * 0.5, hy - h * 0.08);
    ctx.quadraticCurveTo(x + h * 0.32, ground - h * 0.05, x + h * 0.3, ground);
    ctx.lineTo(x - h * 0.3, ground);
    ctx.quadraticCurveTo(x - h * 0.32, ground - h * 0.05, x - hipW * 0.5, hy - h * 0.08);
  } else {
    ctx.lineTo(x + hipW / 2, hy);
    ctx.lineTo(x + hipW * 0.45, ground);
    ctx.lineTo(x + hipW * 0.05, ground);
    ctx.lineTo(x, hy + h * 0.08);
    ctx.lineTo(x - hipW * 0.05, ground);
    ctx.lineTo(x - hipW * 0.45, ground);
    ctx.lineTo(x - hipW / 2, hy);
  }
  ctx.closePath();
  ctx.fill();
  // arms
  ctx.lineCap = "round";
  ctx.strokeStyle = color;
  ctx.lineWidth = h * 0.045;
  const arm = (side: number, ang: number) => {
    const ax = x + (side * shoulderW) / 2.2;
    const ay = sy + head * 0.5;
    const len = h * 0.36;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(ax + side * Math.sin(ang) * len, ay + Math.cos(ang) * len);
    ctx.stroke();
  };
  arm(-1, o.armL ?? 0.35);
  arm(1, o.armR ?? 0.35);
  ctx.restore();
}

function bokeh(ctx: Ctx, w: number, h: number, rnd: () => number, n: number, tint: string, yMax = 1) {
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  for (let i = 0; i < n; i++) {
    const r = (0.01 + rnd() * 0.05) * w;
    const x = rnd() * w;
    const y = rnd() * h * yMax;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, tint.replace("A", String(0.25 + rnd() * 0.35)));
    g.addColorStop(0.7, tint.replace("A", "0.12"));
    g.addColorStop(1, tint.replace("A", "0"));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function finish(ctx: Ctx, w: number, h: number, rnd: () => number, warm = 0.0, blur = 0) {
  // vignette
  const v = ctx.createRadialGradient(w / 2, h * 0.48, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.75);
  v.addColorStop(0, "rgba(0,0,0,0)");
  v.addColorStop(1, "rgba(10,6,2,0.55)");
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, w, h);
  if (warm) {
    ctx.fillStyle = `rgba(255,170,90,${warm})`;
    ctx.globalCompositeOperation = "soft-light";
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = "source-over";
  }
  // film grain (and slight "softness" variation so analysis scores differ)
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const amt = 10 + blur * 4;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rnd() - 0.5) * amt;
    d[i] += n;
    d[i + 1] += n;
    d[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);
}

function sky(ctx: Ctx, w: number, horizon: number, stops: [number, string][]) {
  const g = ctx.createLinearGradient(0, 0, 0, horizon);
  stops.forEach(([o, c]) => g.addColorStop(o, c));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, horizon + 2);
}

function sun(ctx: Ctx, x: number, y: number, r: number, color = "255,220,160") {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r * 6);
  g.addColorStop(0, `rgba(${color},1)`);
  g.addColorStop(0.08, `rgba(${color},0.95)`);
  g.addColorStop(0.25, `rgba(${color},0.35)`);
  g.addColorStop(1, `rgba(${color},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(x - r * 6, y - r * 6, r * 12, r * 12);
}

function family(ctx: Ctx, w: number, ground: number, rnd: () => number, color: string, scale = 1) {
  const n = 2 + Math.floor(rnd() * 3);
  const cx = w * (0.3 + rnd() * 0.4);
  const H = w * 0.42 * scale;
  const members = [
    { h: H, dress: false },
    { h: H * 0.93, dress: true },
    { h: H * 0.58, child: true, dress: rnd() > 0.5 },
    { h: H * 0.45, child: true },
  ].slice(0, n);
  let x = cx - (members.length - 1) * H * 0.13;
  members.forEach((m, i) => {
    person(ctx, x, ground, m.h, color, { dress: m.dress, child: m.child, armL: i ? 0.9 : 0.35, armR: i < members.length - 1 ? 0.9 : 0.4 });
    x += H * 0.26;
  });
}

export function paintScene(scene: Scene, seed: number, w = 1080, h = 1350) {
  const { canvas: c, ctx } = makeCanvas(w, h);
  const rnd = seeded(seed * 9973 + 17);
  const hz = h * (0.52 + rnd() * 0.12);
  const softness = rnd() * 3;

  switch (scene) {
    case "field": {
      sky(ctx, w, hz, [[0, "#3c3250"], [0.45, "#c4816a"], [0.85, "#f2c48a"], [1, "#ffe3b0"]]);
      sun(ctx, w * (0.25 + rnd() * 0.5), hz - h * 0.04, w * 0.045);
      const g = ctx.createLinearGradient(0, hz, 0, h);
      g.addColorStop(0, "#c49a55");
      g.addColorStop(0.3, "#8a6431");
      g.addColorStop(1, "#3a2814");
      ctx.fillStyle = g;
      ctx.fillRect(0, hz, w, h - hz);
      ctx.strokeStyle = "rgba(255,214,150,0.18)";
      for (let i = 0; i < 500; i++) {
        const x = rnd() * w;
        const y = hz + rnd() * (h - hz);
        ctx.lineWidth = 1 + rnd() * 2;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + (rnd() - 0.5) * 12, y - 10 - rnd() * 30);
        ctx.stroke();
      }
      family(ctx, w, hz + h * 0.16, rnd, "#21150c");
      bokeh(ctx, w, h, rnd, 26, "rgba(255,210,150,A)", 0.7);
      finish(ctx, w, h, rnd, 0.12, softness);
      break;
    }
    case "beach": {
      sky(ctx, w, hz, [[0, "#6f8fb3"], [0.6, "#e9b9a6"], [1, "#fde2c4"]]);
      sun(ctx, w * (0.2 + rnd() * 0.6), hz - h * 0.02, w * 0.04, "255,236,200");
      ctx.fillStyle = "#7f97ad";
      ctx.fillRect(0, hz, w, h * 0.08);
      ctx.fillStyle = "rgba(255,240,220,0.35)";
      for (let i = 0; i < 40; i++) ctx.fillRect(rnd() * w, hz + rnd() * h * 0.08, 30 + rnd() * 80, 2);
      const sand = ctx.createLinearGradient(0, hz + h * 0.08, 0, h);
      sand.addColorStop(0, "#d9b99a");
      sand.addColorStop(1, "#9c7b5f");
      ctx.fillStyle = sand;
      ctx.fillRect(0, hz + h * 0.08, w, h);
      family(ctx, w, hz + h * 0.26, rnd, "#2b211b", 1.05);
      bokeh(ctx, w, h, rnd, 14, "rgba(255,240,220,A)", 0.6);
      finish(ctx, w, h, rnd, 0.06, softness);
      break;
    }
    case "studio": {
      const g = ctx.createRadialGradient(w * 0.4, h * 0.4, 0, w * 0.5, h * 0.5, h * 0.8);
      g.addColorStop(0, "#efe4d3");
      g.addColorStop(0.6, "#c9b69b");
      g.addColorStop(1, "#7e6a54");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "rgba(90,70,50,0.25)";
      ctx.fillRect(0, h * 0.78, w, h * 0.22);
      family(ctx, w, h * 0.92, rnd, "#3b2c22", 1.25);
      finish(ctx, w, h, rnd, 0.04, softness);
      break;
    }
    case "forest": {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, "#d9dcb8");
      g.addColorStop(0.5, "#6d7b4f");
      g.addColorStop(1, "#2a3020");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 14; i++) {
        const x = rnd() * w;
        const tw = 20 + rnd() * 70;
        ctx.fillStyle = `rgba(${30 + rnd() * 30},${34 + rnd() * 20},${20},${0.5 + rnd() * 0.4})`;
        ctx.fillRect(x, 0, tw, h);
      }
      ctx.save();
      ctx.globalCompositeOperation = "screen";
      for (let i = 0; i < 6; i++) {
        const x = w * (0.1 + rnd() * 0.8);
        const lg = ctx.createLinearGradient(x, 0, x + w * 0.3, h);
        lg.addColorStop(0, "rgba(255,240,190,0.35)");
        lg.addColorStop(1, "rgba(255,240,190,0)");
        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x + 40, 0);
        ctx.lineTo(x + w * 0.4, h);
        ctx.lineTo(x + w * 0.25, h);
        ctx.fill();
      }
      ctx.restore();
      family(ctx, w, h * 0.86, rnd, "#1a1d12", 1.1);
      bokeh(ctx, w, h, rnd, 20, "rgba(240,245,200,A)", 0.5);
      finish(ctx, w, h, rnd, 0.05, softness);
      break;
    }
    case "closeup": {
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, "#f6e3cf");
      g.addColorStop(1, "#b98d6a");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      bokeh(ctx, w, h, rnd, 30, "rgba(255,236,210,A)");
      const col = "#5a3e2d";
      ctx.fillStyle = col;
      ctx.shadowColor = col;
      ctx.shadowBlur = 30;
      const x = w * (0.4 + rnd() * 0.2);
      ctx.beginPath();
      ctx.ellipse(x, h * 0.42, w * 0.17, w * 0.21, -0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(x + w * 0.16, h * 0.56, w * 0.11, w * 0.12, 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x - w * 0.35, h);
      ctx.quadraticCurveTo(x - w * 0.3, h * 0.6, x, h * 0.6);
      ctx.quadraticCurveTo(x + w * 0.4, h * 0.6, x + w * 0.45, h);
      ctx.fill();
      ctx.shadowBlur = 0;
      finish(ctx, w, h, rnd, 0.1, softness);
      break;
    }
    case "wedding":
    case "chapel": {
      if (scene === "wedding") sky(ctx, w, hz, [[0, "#b9c6cf"], [0.7, "#efd9cf"], [1, "#f9ece0"]]);
      else {
        const g = ctx.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, "#f3ece2");
        g.addColorStop(1, "#cbb9a4");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = "rgba(255,255,255,0.7)";
        ctx.lineWidth = w * 0.03;
        ctx.beginPath();
        ctx.arc(w / 2, h * 0.55, w * 0.32, Math.PI, 0);
        ctx.lineTo(w / 2 + w * 0.32, h);
        ctx.moveTo(w / 2 - w * 0.32, h);
        ctx.lineTo(w / 2 - w * 0.32, h * 0.55);
        ctx.stroke();
      }
      if (scene === "wedding") {
        const g = ctx.createLinearGradient(0, hz, 0, h);
        g.addColorStop(0, "#9aa489");
        g.addColorStop(1, "#4e5641");
        ctx.fillStyle = g;
        ctx.fillRect(0, hz, w, h - hz);
      }
      const x = w * (0.42 + rnd() * 0.16);
      const ground = scene === "wedding" ? hz + h * 0.22 : h * 0.95;
      const H = w * 0.55;
      person(ctx, x - H * 0.12, ground, H, "#26211e", { armR: 1.2 });
      person(ctx, x + H * 0.12, ground, H * 0.93, "rgba(250,247,242,0.96)", { dress: true, armL: 1.2 });
      bokeh(ctx, w, h, rnd, 22, "rgba(255,250,235,A)", 0.6);
      finish(ctx, w, h, rnd, 0.05, softness);
      break;
    }
    case "portrait":
    case "beauty": {
      const palettes = scene === "beauty" ? [["#e7c9c0", "#8d5b56"], ["#d9d2e9", "#5b4f78"], ["#f0dcc0", "#9a6b3c"]] : [["#d8d3cc", "#4a4642"], ["#c9d3d6", "#33424a"], ["#e3d5c2", "#5c4a38"]];
      const [a, b] = palettes[Math.floor(rnd() * palettes.length)];
      const g = ctx.createRadialGradient(w * 0.35, h * 0.3, 0, w / 2, h / 2, h * 0.8);
      g.addColorStop(0, a);
      g.addColorStop(1, b);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      const col = scene === "beauty" ? "#3b2723" : "#231f1c";
      const x = w * (0.42 + rnd() * 0.16);
      ctx.fillStyle = col;
      ctx.shadowColor = "rgba(255,230,200,0.6)";
      ctx.shadowBlur = 24;
      ctx.beginPath();
      ctx.ellipse(x, h * 0.4, w * 0.15, w * 0.2, rnd() * 0.3 - 0.15, 0, Math.PI * 2);
      ctx.fill();
      if (scene === "beauty") {
        ctx.beginPath();
        ctx.ellipse(x - w * 0.04, h * 0.42, w * 0.22, w * 0.3, 0.1, Math.PI * 0.9, Math.PI * 2.1);
        ctx.fill();
      }
      ctx.beginPath();
      ctx.moveTo(x - w * 0.42, h);
      ctx.quadraticCurveTo(x - w * 0.36, h * 0.66, x, h * 0.64);
      ctx.quadraticCurveTo(x + w * 0.36, h * 0.66, x + w * 0.42, h);
      ctx.fill();
      ctx.shadowBlur = 0;
      finish(ctx, w, h, rnd, 0.03, softness);
      break;
    }
    case "product": {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, "#efe9e1");
      g.addColorStop(1, "#d4c7b6");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      const x = w / 2;
      ctx.fillStyle = "rgba(0,0,0,0.12)";
      ctx.beginPath();
      ctx.ellipse(x, h * 0.78, w * 0.2, w * 0.04, 0, 0, Math.PI * 2);
      ctx.fill();
      const bg = ctx.createLinearGradient(x - w * 0.12, 0, x + w * 0.12, 0);
      bg.addColorStop(0, "#5c3d24");
      bg.addColorStop(0.4, "#b07b45");
      bg.addColorStop(1, "#4a2f1b");
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.roundRect(x - w * 0.12, h * 0.38, w * 0.24, h * 0.4, 18);
      ctx.fill();
      ctx.fillStyle = "#1e1a16";
      ctx.fillRect(x - w * 0.05, h * 0.3, w * 0.1, h * 0.09);
      ctx.fillStyle = "#f3ead9";
      ctx.fillRect(x - w * 0.09, h * 0.5, w * 0.18, h * 0.12);
      finish(ctx, w, h, rnd, 0, softness);
      break;
    }
  }
  return c;
}

export const DEMO_SETS: Record<"family" | "wedding" | "portrait" | "beauty" | "product", Scene[]> = {
  family: ["field", "beach", "forest", "field", "studio", "beach", "forest", "field", "beach", "studio", "forest", "field"],
  wedding: ["wedding", "chapel", "wedding", "chapel", "wedding", "chapel", "wedding", "chapel"],
  portrait: ["portrait", "portrait", "portrait", "portrait", "portrait", "portrait"],
  beauty: ["beauty", "beauty", "beauty", "beauty", "beauty", "beauty", "beauty"],
  product: ["product", "product", "product", "product", "product"],
};
