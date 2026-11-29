import type { Metadata } from "next";
import {
  Geist,
  Geist_Mono,
  Inter,
  IBM_Plex_Sans,
  Space_Grotesk,
  Plus_Jakarta_Sans,
  DM_Sans,
  Rubik,
  JetBrains_Mono,
  IBM_Plex_Mono,
  Fira_Code,
  Source_Code_Pro,
} from "next/font/google";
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
const inter = Inter({
  subsets: ["latin"],
  variable: "--preview-inter",
  preload: false,
});
const plex = IBM_Plex_Sans({
  subsets: ["latin"],
  variable: "--preview-plex",
  weight: ["400", "500", "600"],
  preload: false,
});
const space = Space_Grotesk({
  subsets: ["latin"],
  variable: "--preview-space",
  preload: false,
});
const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--preview-jakarta",
  preload: false,
});
const dmSans = DM_Sans({
  subsets: ["latin"],
  variable: "--preview-dm-sans",
  preload: false,
});
const rubik = Rubik({
  subsets: ["latin"],
  variable: "--preview-rubik",
  preload: false,
});
const jetbrains = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--preview-jetbrains",
  preload: false,
});
const plexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  variable: "--preview-plex-mono",
  weight: ["400", "500"],
  preload: false,
});
const firaCode = Fira_Code({
  subsets: ["latin"],
  variable: "--preview-fira-code",
  preload: false,
});
const sourceCode = Source_Code_Pro({
  subsets: ["latin"],
  variable: "--preview-source-code",
  preload: false,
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
      className={`${geistSans.variable} ${geistMono.variable} ${inter.variable} ${plex.variable} ${space.variable} ${jakarta.variable} ${dmSans.variable} ${rubik.variable} ${jetbrains.variable} ${plexMono.variable} ${firaCode.variable} ${sourceCode.variable}`}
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
