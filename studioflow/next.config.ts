import type { NextConfig } from "next";
import path from "node:path";

// This app lives inside a larger repository: pin the project root explicitly.
const root = path.resolve(__dirname);

const nextConfig: NextConfig = {
  serverExternalPackages: ["@napi-rs/canvas", "sharp", "ffmpeg-static"],
  outputFileTracingIncludes: { "/api/**/*": ["./assets/fonts/**/*", "./node_modules/ffmpeg-static/ffmpeg*"] },
  poweredByHeader: false,
  turbopack: { root },
  outputFileTracingRoot: root,
  agentRules: false,

};

export default nextConfig;
