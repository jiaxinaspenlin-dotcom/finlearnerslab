import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";

import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "FinLab — Financial experiments for real life",
    template: "%s · FinLab",
  },
  description:
    "FinLab teaches practical personal finance through interactive simulations: " +
    "build a budget, size an emergency fund, understand the cost of debt, and " +
    "explore how compounding works — with immediate, explanatory feedback.",
  applicationName: "FinLab",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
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
