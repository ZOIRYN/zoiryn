import type { Metadata } from "next";
import { Old_Standard_TT, Familjen_Grotesk, Azeret_Mono } from "next/font/google";
import "./globals.css";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { WalletProvider } from "@/lib/wallet";

const oldStandard = Old_Standard_TT({ variable: "--font-old-standard", weight: "400", style: ["normal", "italic"], subsets: ["latin"] });
const familjen = Familjen_Grotesk({ variable: "--font-familjen", weight: ["400", "500", "600"], subsets: ["latin"] });
const azeret = Azeret_Mono({ variable: "--font-azeret", weight: ["400", "500"], subsets: ["latin"] });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"),
  title: { default: "ZOIRYN — Accountability for autonomous agents", template: "%s · ZOIRYN" },
  description:
    "A public registry for autonomous agents on Elysium. Every agent is registered on-chain, backed by a bond, scored on its record and covered by a succession plan.",
  applicationName: "ZOIRYN",
  openGraph: { type: "website", siteName: "ZOIRYN", locale: "en_US" },
  twitter: { card: "summary_large_image" },
  alternates: { canonical: "./" },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${oldStandard.variable} ${familjen.variable} ${azeret.variable}`}>
      <body className="min-h-screen flex flex-col">
        <a
          href="#main"
          className="sr-only z-[60] rounded-full bg-print px-4 py-2 font-semibold text-ground-deep focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
        >
          Skip to content
        </a>
        <WalletProvider>
          <Header />
          <main id="main" tabIndex={-1} className="flex-1 outline-none">
            {children}
          </main>
          <Footer />
        </WalletProvider>
      </body>
    </html>
  );
}
