import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { ConfirmHost } from "@/components/ui/confirm";
import { appearance } from "@/server/appearance";
import "./globals.css";

// Apple devices use the system face. Everyone else gets Inter, which is drawn to the same proportions.
const ui = Inter({ subsets: ["latin"], variable: "--font-ui", display: "swap" });
const data = JetBrains_Mono({ subsets: ["latin"], variable: "--font-data", display: "swap" });

export const metadata: Metadata = {
  title: { default: "SecondLook", template: "%s · SecondLook" },
  description: "Workplace simulations that train people to judge when to trust, verify and challenge AI.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f5f7" },
    { media: "(prefers-color-scheme: dark)", color: "#0e0e10" },
  ],
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const chosen = await appearance();
  return (
    <html lang="en" className={`${ui.variable} ${data.variable}`} data-appearance={chosen === "auto" ? undefined : chosen}>
      <body>
        {children}
        <ConfirmHost />
      </body>
    </html>
  );
}
