import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Native / heavy server-only packages must not be bundled.
  serverExternalPackages: ["@resvg/resvg-js", "sharp", "satori", "hunspell-asm", "dictionary-hr", "@pdf-lib/fontkit", "pdf-lib"],
  outputFileTracingIncludes: {
    "/api/**/*": ["./assets/fonts/**/*", "./node_modules/dictionary-hr/index.aff", "./node_modules/dictionary-hr/index.dic"],
    "/**/*": ["./assets/fonts/**/*"],
  },
  poweredByHeader: false,
};

export default nextConfig;
