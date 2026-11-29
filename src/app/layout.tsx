import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { Sidebar } from "@/components/sidebar";
import { Assistant } from "@/components/assistant";
import { ToastProvider } from "@/components/ui";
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
};

export const dynamic = "force-dynamic";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const status = providerStatus();
  return (
    // data-theme is set by THEME_INIT before paint, so the attribute legitimately differs from the SSR value
    <html lang="hr" data-theme="dark" suppressHydrationWarning className={`${inter.variable} ${grotesk.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT }} />
      </head>
      <body className="min-h-screen">
        <ToastProvider>
          <div className="flex min-h-screen flex-col lg:flex-row">
            <Sidebar status={status} />
            <main className="min-w-0 flex-1">{children}</main>
          </div>
          <Assistant />
        </ToastProvider>
      </body>
    </html>
  );
}
