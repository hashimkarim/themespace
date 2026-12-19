import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import type { System } from "./apps";

export type Login = { server: string; token: string };
/** Sends a request; the one place that reaches the network is in main.ts. */
export type Send = (url: URL, init?: RequestInit) => Promise<Response>;

const file = (s: System) =>
  join(s.env.XDG_CONFIG_HOME || join(s.home, ".config"), "themespace", "auth.json");

export async function savedLogin(s: System): Promise<Login | null> {
  try {
    const saved = JSON.parse(await readFile(file(s), "utf8")) as Partial<Login>;
    return typeof saved.server === "string" && typeof saved.token === "string"
      ? { server: saved.server, token: saved.token }
      : null;
  } catch {
    return null;
  }
}
async function save(s: System, login: Login) {
  const path = file(s);
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  // Never readable by anyone else, not even for a moment.
  const temporary = `${path}.${randomUUID()}`;
  await writeFile(temporary, `${JSON.stringify(login)}\n`, { mode: 0o600 });
  await rename(temporary, path);
}

export const withToken = (login: Login, init: RequestInit = {}): RequestInit => ({
  ...init,
  headers: { ...init.headers, Authorization: `Bearer ${login.token}` },
});

/** The account's name, or null when the sign-in has ended. */
export async function accountName(login: Login, send: Send): Promise<string | null> {
  const response = await send(new URL("/api/session", login.server), withToken(login));
  if (!response.ok) throw new Error(`${new URL(login.server).host} answered ${response.status}.`);
  const { user } = (await response.json()) as { user?: { displayName?: string } | null };
  return user?.displayName ?? null;
}

/** Ends the sign-in on the server. False when it couldn't. */
const revoke = (login: Login, send: Send) =>
  send(new URL("/api/session", login.server), withToken(login, { method: "DELETE" })).then(
    (r) => r.ok,
    () => false,
  );

/** Forgets the sign-in here, and ends it on the server if it can be reached. */
export async function logOut(s: System, send: Send) {
  const login = await savedLogin(s);
  await rm(file(s), { force: true });
  return login && { server: login.server, ended: await revoke(login, send) };
}

export type Code = { code: string; url: string; expiresIn: number };
export type Outcome = "approved" | "denied" | "expired";

/**
 * Signs in with a code: shows it, then waits for someone to approve it on the
 * website. The token goes straight into its file.
 */
export async function logIn(
  s: System,
  server: string,
  send: Send,
  show: (code: Code) => void,
): Promise<Outcome> {
  const post = (path: string, body: unknown) =>
    send(new URL(`/api/auth/device/${path}`, server), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  const asked = await post("code", { client_id: "themespace-cli" });
  if (!asked.ok) throw new Error(`${new URL(server).host} answered ${asked.status}.`);
  const grant = (await asked.json()) as {
    device_code: string;
    user_code: string;
    verification_uri_complete: string;
    expires_in: number;
    interval: number;
  };
  const url = new URL(grant.verification_uri_complete);
  if (url.origin !== new URL(server).origin)
    throw new Error("The sign-in page isn't on that server, so nothing was opened.");
  show({
    code: grant.user_code.replace(/^(.{4})(.{4})$/, "$1-$2"),
    url: url.href,
    expiresIn: grant.expires_in,
  });
  const ends = Date.now() + grant.expires_in * 1000;
  let wait = grant.interval;
  while (Date.now() < ends) {
    await delay(wait * 1000);
    // A dropped connection isn't an answer; keep asking until the code ends.
    const response = await post("token", {
      grant_type: "urn:ietf:params:oauth:grant-type:device_code",
      device_code: grant.device_code,
      client_id: "themespace-cli",
    }).catch(() => null);
    const body = (await response?.json().catch(() => null)) as {
      access_token?: string;
      error?: string;
    } | null;
    if (body?.access_token) {
      const before = await savedLogin(s);
      await save(s, { server, token: body.access_token });
      if (before) await revoke(before, send);
      return "approved";
    }
    if (body?.error === "slow_down") wait += 5;
    else if (body?.error === "access_denied") return "denied";
    else if (body?.error === "expired_token" || body?.error === "invalid_grant") return "expired";
  }
  return "expired";
}
