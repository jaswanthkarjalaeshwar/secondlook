import type { Metadata } from "next";
import { JetBrains_Mono, Newsreader, Schibsted_Grotesk } from "next/font/google";
import "./globals.css";

const ui = Schibsted_Grotesk({ subsets: ["latin"], variable: "--font-ui", display: "swap" });
const display = Newsreader({ subsets: ["latin"], variable: "--font-display-face", display: "swap", style: ["normal"] });
const data = JetBrains_Mono({ subsets: ["latin"], variable: "--font-data", display: "swap" });

export const metadata: Metadata = {
  title: { default: "SecondLook", template: "%s · SecondLook" },
  description: "Workplace simulations that train people to judge when to trust, verify and challenge AI.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${ui.variable} ${display.variable} ${data.variable}`}>
      <body>{children}</body>
    </html>
  );
}
