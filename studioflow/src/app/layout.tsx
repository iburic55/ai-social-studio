import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Shell } from "@/components/shell";

export const metadata: Metadata = {
  title: "StudioFlow AI",
  description: "Od fotografija do gotovog Instagram Reela u nekoliko minuta.",
  icons: { icon: "/icon.svg" },
};

export const viewport: Viewport = { themeColor: "#16130f", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="hr">
      <body>
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
