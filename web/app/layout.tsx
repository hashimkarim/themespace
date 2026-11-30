import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./typefaces.css";
import "./globals.css";
import { SitePreferences } from "@/components/site-preferences";
import { appearanceBootstrap } from "@/lib/preferences";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});
// Set SITE_URL to the deployed origin. Never derive social URLs from a Host header.
const siteOrigin = process.env.SITE_URL || "http://localhost:5173";
const socialImage = {
  url: new URL("/og.png", siteOrigin).href,
  width: 1731,
  height: 909,
  alt: "ThemeSpace — Design once. Yours everywhere.",
};

export const metadata: Metadata = {
  metadataBase: new URL(siteOrigin),
  title: "ThemeSpace — One theme. Yours everywhere.",
  creator: "Hashim Karim",
  description:
    "Create a personal theme for your apps, terminals, browsers, and web projects. Preview, remix, and export your design system.",
  openGraph: {
    title: "ThemeSpace",
    description: "Design once. Make it yours everywhere.",
    type: "website",
    images: [socialImage],
  },
  twitter: {
    card: "summary_large_image",
    title: "ThemeSpace",
    description: "Design once. Make it yours everywhere.",
    images: [socialImage.url],
  },
  icons: { icon: "/favicon.png" },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: appearanceBootstrap }} />
      </head>
      <body className="antialiased">
        <SitePreferences>{children}</SitePreferences>
      </body>
    </html>
  );
}
