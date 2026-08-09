import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";

import { env } from "@/lib/env";

import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

/**
 * Production metadata.
 *
 * `metadataBase` comes from the validated environment, so Open Graph URLs resolve
 * against the real deployment rather than a hard-coded host.
 *
 * Only the homepage is indexable. Every learning route sets `robots: noindex` in
 * its own metadata and is additionally disallowed in `robots.ts` — a learner's
 * progress, attempts, and reflections must never reach a search index, and no
 * page title or description anywhere contains learner data.
 */
export const metadata: Metadata = {
  metadataBase: new URL(env.appUrl),
  title: {
    default: "FinLearnersLab — Financial experiments for real life",
    template: "%s · FinLearnersLab",
  },
  description:
    "FinLearnersLab teaches practical personal finance through interactive simulations: " +
    "build a budget, size an emergency fund, understand the cost of debt, and " +
    "explore how compounding works — with immediate, explanatory feedback.",
  applicationName: "FinLearnersLab",
  category: "education",
  keywords: [
    "financial literacy",
    "personal finance",
    "budgeting",
    "emergency fund",
    "debt",
    "compound growth",
    "learning simulation",
  ],
  alternates: { canonical: "/" },
  robots: { index: true, follow: true },
  openGraph: {
    type: "website",
    siteName: "FinLearnersLab",
    title: "FinLearnersLab — Financial experiments for real life",
    description:
      "Learn personal finance by testing decisions, seeing the consequences, and " +
      "understanding the tradeoffs. Four labs, and a map of how the ideas connect.",
    url: "/",
    locale: "en_US",
  },
  twitter: {
    card: "summary_large_image",
    title: "FinLearnersLab — Financial experiments for real life",
    description:
      "Learn personal finance by testing decisions, seeing the consequences, and " +
      "understanding the tradeoffs.",
  },
  icons: {
    icon: [
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: "/apple-icon.png",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fbfaf7" },
    { media: "(prefers-color-scheme: dark)", color: "#0e1116" },
  ],
};

export default function RootLayout({
  children,
}: {
  // Deliberately not Next's generated `LayoutProps<"/">`: that global only exists
  // after `.next/types` has been written, which would make `tsc --noEmit` fail on
  // a clean checkout (and in CI, where typecheck runs before build).
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full`}
    >
      <body className="flex min-h-full flex-col bg-bg text-ink">{children}</body>
    </html>
  );
}
