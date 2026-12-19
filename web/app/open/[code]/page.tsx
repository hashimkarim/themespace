import type { Metadata } from "next";
import Link from "next/link";
import { HandOver } from "@/components/hand-over";
import { getAccountUser } from "@/lib/auth";
import { readCode } from "@/lib/codes";
import { ApiError } from "@/lib/store";
import { themeByCode } from "@/lib/theme-codes";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Open a theme in an app — ThemeSpace",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

/** The site that asked, when it's one a theme can be sent to. */
function siteOf(to: unknown) {
  try {
    const url = new URL(String(to));
    return /^https?:$/.test(url.protocol) && url.origin === to
      ? url.origin
      : null;
  } catch {
    return null;
  }
}

/** Where an app's owner hands it one of their private themes. */
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ code: string }>;
  searchParams: Promise<{ to?: string | string[] }>;
}) {
  const code = readCode((await params).code),
    site = siteOf((await searchParams).to),
    user = await getAccountUser();
  let theme = null,
    problem = "";
  if (code && site && user)
    try {
      theme = (await themeByCode(code, user.id))?.theme ?? null;
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      problem = error.message;
    }
  return (
    <div className="site-shell">
      <header className="site-header">
        <Link className="brand" href="/">
          <span className="brand-mark" />
          themespace<span className="beta">BETA</span>
        </Link>
      </header>
      <main className="main-shell device-page account-ui">
        <HandOver
          name={user?.displayName ?? null}
          {...{ code, site, theme, problem }}
        />
      </main>
    </div>
  );
}
