import { headers } from "next/headers";
import { betterAuth } from "better-auth/minimal";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { deviceAuthorization } from "better-auth/plugins/device-authorization";
import { getDb, getRuntimeConfig, getStorage } from "@/db";
import * as schema from "@/db/schema";
import authMigration from "@/drizzle/0001_accounts.sql?raw";
import deviceMigration from "@/drizzle/0003_device_codes.sql?raw";
import type { AccountUser } from "./account";

const DAY = 24 * 60 * 60 * 1000;
const SESSION = 7 * DAY;

let initialized = false;
async function initializeAuth() {
  if (initialized) return;
  // These additive migrations also bootstrap a fresh local D1 preview. Hosted
  // deployments apply the checked-in migrations before serving requests.
  const statements = [authMigration, deviceMigration]
    .join("--> statement-breakpoint")
    .split("--> statement-breakpoint")
    .map((sql) =>
      sql
        .trim()
        .replace(/^CREATE TABLE /, "CREATE TABLE IF NOT EXISTS ")
        .replace(/^CREATE (UNIQUE )?INDEX /, "CREATE $1INDEX IF NOT EXISTS "),
    )
    .filter(Boolean);
  await getStorage().batch(statements);
  initialized = true;
}

export async function getAuth() {
  const { secret, baseURL, ipAddressHeaders } = getRuntimeConfig();
  if (!secret || secret.length < 32 || !baseURL) {
    throw new Error(
      "Set BETTER_AUTH_SECRET (at least 32 characters) and BETTER_AUTH_URL before enabling accounts.",
    );
  }
  await initializeAuth();
  return betterAuth({
    appName: "ThemeSpace",
    baseURL,
    secret,
    database: drizzleAdapter(getDb(), {
      provider: "sqlite",
      schema,
      transaction: false,
    }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
    },
    session: { expiresIn: SESSION / 1000, updateAge: DAY / 1000 },
    rateLimit: { enabled: true, storage: "database" },
    advanced: {
      cookiePrefix: "themespace",
      ipAddress: { ipAddressHeaders },
    },
    // Email is a login identifier, not a verified claim. Linking and email
    // changes stay disabled until an email verification provider is configured.
    account: { accountLinking: { enabled: false } },
    plugins: [
      deviceAuthorization({
        expiresIn: "10m",
        verificationUri: "/device",
        validateClient: (id) => id === "themespace-cli",
      }),
    ],
  });
}

const account = (user: {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  createdAt: Date;
}): AccountUser => ({
  id: user.id,
  displayName: user.name,
  email: user.email,
  emailVerified: user.emailVerified,
  createdAt: user.createdAt.toISOString(),
});

/** The token the CLI sends, if this request carries one. */
export const bearerToken = (request: Request) =>
  /^Bearer ([\w-]{1,200})$/i.exec(
    request.headers.get("authorization") ?? "",
  )?.[1] ?? null;

/**
 * The account a signed-in device's token belongs to. Only the routes that call
 * this accept a token: what a device may do is decided there, not by Better
 * Auth's bearer plugin, which would accept one everywhere.
 */
export async function getTokenUser(token: string): Promise<AccountUser | null> {
  const { internalAdapter } = await (await getAuth()).$context;
  const found = await internalAdapter.findSession(token);
  const now = Date.now();
  if (!found || found.session.expiresAt.getTime() <= now) return null;
  // Using it keeps it, as it does in a browser.
  if (found.session.expiresAt.getTime() - now < SESSION - DAY)
    await internalAdapter.updateSession(token, {
      expiresAt: new Date(now + SESSION),
    });
  return account(found.user);
}
export async function endTokenSession(token: string) {
  const { internalAdapter } = await (await getAuth()).$context;
  await internalAdapter.deleteSession(token);
}

export async function getAccountUser(): Promise<AccountUser | null> {
  const requestHeaders = await headers();
  if (!requestHeaders.get("cookie")?.includes("themespace.session_token="))
    return null;
  const auth = await getAuth();
  const current = await auth.api.getSession({ headers: requestHeaders });
  if (!current) return null;
  return account(current.user);
}
