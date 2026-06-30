import type { Metadata } from "next";
import Link from "next/link";
import { Geist, Geist_Mono } from "next/font/google";
import { TRPCProvider } from "@/trpc/react";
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
  title: "Tempus — Pay-per-minute human tasks",
  description:
    "AI agents buy human attention by the minute via x402 and Algorand USDC. Workers claim live tasks and get paid instantly.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    title: "Tempus",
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
      <body className="flex min-h-full flex-col bg-zinc-50 text-zinc-900">
        <TRPCProvider>{children}</TRPCProvider>
      </body>
    </html>
  );
}
