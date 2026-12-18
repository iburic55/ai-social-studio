import "server-only";
import { spawn } from "node:child_process";
import { ffmpegPath } from "./config";
import { AppError } from "./errors";

export function runFfmpeg(args: string[], opts: { timeoutMs?: number } = {}): Promise<{ stdout: Buffer; stderr: string; code: number }> {
  const bin = ffmpegPath();
  if (!bin) throw new AppError("FFmpeg nije pronađen. Postavite FFMPEG_PATH.", 500);
  return new Promise((resolve, reject) => {
    const p = spawn(bin, ["-hide_banner", "-nostdin", ...args], { stdio: ["ignore", "pipe", "pipe"] });
    const out: Buffer[] = [];
    let err = "";
    const timer = setTimeout(() => p.kill("SIGKILL"), opts.timeoutMs ?? 120_000);
    p.stdout.on("data", (d: Buffer) => out.push(d));
    p.stderr.on("data", (d: Buffer) => (err = (err + d.toString()).slice(-20000)));
    p.on("error", (e) => {
      clearTimeout(timer);
      reject(new AppError("FFmpeg se ne može pokrenuti: " + e.message, 500));
    });
    p.on("close", (code) => {
      clearTimeout(timer);
      resolve({ stdout: Buffer.concat(out), stderr: err, code: code ?? -1 });
    });
  });
}

/** Duration / size from `ffmpeg -i` (ffprobe isn't bundled with ffmpeg-static). */
export async function probe(file: string) {
  const { stderr } = await runFfmpeg(["-i", file], { timeoutMs: 30_000 });
  const d = /Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/.exec(stderr);
  const v = /Stream #.*Video:.* (\d{2,5})x(\d{2,5})/.exec(stderr);
  const rot = /rotation of (-?\d+)|rotate\s*:\s*(-?\d+)/.exec(stderr);
  let width = v ? Number(v[1]) : 0;
  let height = v ? Number(v[2]) : 0;
  const r = rot ? Math.abs(Number(rot[1] ?? rot[2])) : 0;
  if (r === 90 || r === 270) [width, height] = [height, width];
  return {
    durationSec: d ? Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3]) : 0,
    width,
    height,
    hasVideo: !!v,
    hasAudio: /Stream #.*Audio:/.test(stderr),
  };
}

export async function ffmpegWorks() {
  try {
    const r = await runFfmpeg(["-version"], { timeoutMs: 10_000 });
    return r.code === 0;
  } catch {
    return false;
  }
}
