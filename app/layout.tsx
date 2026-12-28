import type { Metadata, Viewport } from "next";
import { Anek_Tamil } from "next/font/google";
import personal from "@/data/personal.json";
import "./globals.css";

// one typeface for the page and for every sign in the station, in English and Tamil
const sign = Anek_Tamil({ variable: "--font-sign", subsets: ["latin", "tamil"] });

const title = "Samuel Roshan | AI Solution Engineer, Chennai";
const description =
  "Samuel Roshan builds AI agents, RAG systems and the web products around them. Take a train ride through the work: ModofX Reach, One Business, GORA, ALBO Fitness and more.";

export const metadata: Metadata = {
  metadataBase: new URL("https://samuelroshanin.netlify.app"),
  title: { default: title, template: "%s | Samuel Roshan" },
  description,
  keywords: ["Samuel Roshan", "AI Solution Engineer", "AI Engineer Chennai", "AI Agents", "RAG", "LangChain", "LLM", "Full-stack developer", "Portfolio"],
  authors: [{ name: personal.name }],
  creator: personal.name,
  openGraph: { title, description, url: "/", siteName: personal.name, locale: "en_IN", type: "website", images: [{ url: "/images/og-image.jpg", width: 1200, height: 630 }] },
  twitter: { card: "summary_large_image", title, description, images: ["/images/og-image.jpg"] },
  robots: { index: true, follow: true },
  icons: { icon: "/favicon.ico" },
};

export const viewport: Viewport = { themeColor: "#05070d" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={sign.variable}>
      <body>
        {children}
        <noscript>
          <style>{`.chapter{height:auto!important;padding:3rem 24px}.panel{position:static!important;opacity:1!important}.route,.stage{display:none}`}</style>
        </noscript>
      </body>
    </html>
  );
}
