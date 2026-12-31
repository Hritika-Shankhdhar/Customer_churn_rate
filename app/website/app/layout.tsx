import type { Metadata, Viewport } from "next";
import { Anybody, Hanken_Grotesk } from "next/font/google";
import "./globals.css";

const display = Anybody({ subsets: ["latin"], axes: ["wdth"], variable: "--display" });
const text = Hanken_Grotesk({ subsets: ["latin"], variable: "--text" });

export const metadata: Metadata = {
  title: "Who's worth saving?",
  description: "Real shop customers, and offers for only one in ten. See who should get one, and what it would have earned.",
};
export const viewport: Viewport = { themeColor: "#c5cac6" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-GB" className={`${display.variable} ${text.variable}`}>
      <body>{children}</body>
    </html>
  );
}
