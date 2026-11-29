import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { Sidebar } from "@/components/sidebar";
import { Assistant } from "@/components/assistant";
import { GlobalSearch } from "@/components/global-search";
import { Tour } from "@/components/tour";
import { PwaRegister } from "@/components/pwa";
import { ToastProvider } from "@/components/ui";
import { FeaturesProvider, IfFeature } from "@/components/features";
import { loadFeatures } from "@/lib/services/feature-settings";
import { providerStatus } from "@/lib/util/env";
import { THEME_INIT } from "@/lib/theme-init";

const inter = localFont({
  src: [
    { path: "./fonts/Inter_400Regular.ttf", weight: "400" },
    { path: "./fonts/Inter_600SemiBold.ttf", weight: "600" },
  ],
  variable: "--font-inter",
  display: "swap",
});
const grotesk = localFont({
  src: [
    { path: "./fonts/SpaceGrotesk_500Medium.ttf", weight: "500" },
    { path: "./fonts/SpaceGrotesk_700Bold.ttf", weight: "700" },
  ],
  variable: "--font-grotesk",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "AI Social Studio", template: "%s · AI Social Studio" },
  description: "Od brand briefa do provjerenih Instagram objava — AI orkestracija, kreativni studio i QA.",
  applicationName: "AI Social Studio",
  appleWebApp: { capable: true, title: "Social Studio", statusBarStyle: "black-translucent" },
  icons: { icon: [{ url: "/icons/favicon-64.png", sizes: "64x64", type: "image/png" }], apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0b0c0c" },
    { media: "(prefers-color-scheme: light)", color: "#f3f4ef" },
  ],
};

export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const status = providerStatus();
  const features = await loadFeatures();
  return (
    // data-theme is set by THEME_INIT before paint, so the attribute legitimately differs from the SSR value
    <html lang="hr" data-theme="dark" suppressHydrationWarning className={`${inter.variable} ${grotesk.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT }} />
      </head>
      <body className="min-h-screen">
        <ToastProvider>
          <FeaturesProvider initial={features}>
          <div className="flex min-h-screen flex-col lg:flex-row">
            <Sidebar status={status} />
            <main className="min-w-0 flex-1 pb-20 lg:pb-0">{children}</main>
          </div>
          <IfFeature k="assistant"><Assistant /></IfFeature>
          <IfFeature k="search"><GlobalSearch /></IfFeature>
          <IfFeature k="tour"><Tour /></IfFeature>
          <PwaRegister />
          </FeaturesProvider>
        </ToastProvider>
      </body>
    </html>
  );
}
