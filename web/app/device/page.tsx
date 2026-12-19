import type { Metadata } from "next";
import Link from "next/link";
import { DeviceSignIn } from "@/components/device-sign-in";
import { getAccountUser } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Sign in a device — ThemeSpace",
  robots: { index: false, follow: false },
  // The address holds the code.
  referrer: "no-referrer",
};

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ user_code?: string | string[] }>;
}) {
  const { user_code: given } = await searchParams;
  const user = await getAccountUser();
  return (
    <div className="site-shell">
      <header className="site-header">
        <Link className="brand" href="/">
          <span className="brand-mark" />
          themespace<span className="beta">BETA</span>
        </Link>
      </header>
      <main className="main-shell device-page account-ui">
        <DeviceSignIn
          name={user?.displayName ?? null}
          given={typeof given === "string" ? given.slice(0, 20) : ""}
        />
      </main>
    </div>
  );
}
