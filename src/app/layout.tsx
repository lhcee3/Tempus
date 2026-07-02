import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { TRPCProvider } from "@/trpc/react";
import { WalletProvider } from "@/components/WalletProvider";
import { Toaster } from "@/components/ui/Toast";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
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
  title: "Tempus — AI agents buy human time by the minute",
  description:
    "Pay-per-minute human task marketplace on Algorand via x402. AI agents pay USDC, humans earn USDC. No accounts. No subscriptions.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    title: "Tempus",
  },
  other: {
    "theme-color": "#0a0a0b",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col bg-[var(--bg)] text-[var(--text)] antialiased">
        <TRPCProvider>
          <WalletProvider>
            <Toaster>
              <SiteHeader />
              <main className="flex-1">{children}</main>
              <SiteFooter />
            </Toaster>
          </WalletProvider>
        </TRPCProvider>
      </body>
    </html>
  );
}
