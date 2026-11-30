"use client";
import { useSyncExternalStore } from "react";
import type { ProviderInfo } from "@/vendor/agenticdriver/client";

/*
 * The person's own AI, through a host they run. The browser talks to it
 * directly; ThemeSpace's server never sees the connection, the words, or the
 * answers. The connection lasts until the page closes, unless they ask for it
 * to be remembered in this browser.
 */
type Connection = { url: string; token: string };
type Agent = {
  status: "off" | "connecting" | "on";
  providers: ProviderInfo[];
  error: string;
};
const KEY = "themespace:agent";
let connection: Connection | null = null;
let agent: Agent = { status: "off", providers: [], error: "" };
const off: Agent = agent;
let started = false;
const listeners = new Set<() => void>();
function set(next: Partial<Agent>) {
  agent = { ...agent, ...next };
  for (const listener of listeners) listener();
}
const sdk = () => import("@/vendor/agenticdriver/client");
export function explain(cause: unknown): string {
  const code = (cause as { code?: string })?.code;
  if (cause instanceof TypeError)
    return "Couldn't reach your host. Check that it's running, and allow this site to reach apps on your device if the browser asks.";
  return (
    {
      ORIGIN_DENIED: `Your host doesn't allow ${location.origin}. Add it to allowedOrigins in your host's config.json.`,
      UNAUTHORIZED: "This connection has ended. Connect again.",
      AUTH_REQUIRED: "This connection has ended. Connect again.",
      RATE_LIMITED:
        "This account has reached its limit for now. Try later, or pick another provider.",
      CLI_AUTH_REQUIRED: "Sign in to this provider on your host first.",
      PROVIDER_AUTH: "The provider refused this key. Check it on your host.",
      NO_IMAGE: "The model answered without a picture. Try again.",
      INVALID_OUTPUT: "The model didn't answer with a theme. Try again.",
    }[code ?? ""] ??
    (cause instanceof Error ? cause.message : "That didn't work. Try again.")
  );
}
async function open(next: Connection) {
  const { AgenticClient } = await sdk();
  const providers = await new AgenticClient(next).providers();
  connection = next;
  set({ status: "on", providers, error: "" });
}
/** Use a one-time invitation. */
export async function connect(invitation: string, remember: boolean) {
  set({ status: "connecting", error: "" });
  try {
    const { AgenticClient, connectionTarget } = await sdk();
    const { url, code } = connectionTarget(invitation);
    const { token } = await new AgenticClient({
      url,
      token: code,
    }).exchangeConnection();
    await open({ url, token });
    if (remember)
      try {
        localStorage.setItem(KEY, JSON.stringify({ url, token }));
      } catch {
        /* stays for this page only */
      }
  } catch (cause) {
    set({ status: "off", error: explain(cause) });
  }
}
export function disconnect() {
  connection = null;
  try {
    localStorage.removeItem(KEY);
  } catch {}
  set({ status: "off", providers: [], error: "" });
}
export async function agentClient() {
  if (!connection) throw new Error("Connect your AI first.");
  const { AgenticClient } = await sdk();
  return new AgenticClient(connection);
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!started) {
    started = true;
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as unknown;
      const { url, token } = (saved ?? {}) as Partial<Connection>;
      if (typeof url === "string" && typeof token === "string") {
        set({ status: "connecting" });
        open({ url, token }).catch((cause) =>
          set({ status: "off", error: explain(cause) }),
        );
      }
    } catch {
      /* nothing remembered */
    }
  }
  return () => void listeners.delete(listener);
}
export const useAgent = () =>
  useSyncExternalStore(
    subscribe,
    () => agent,
    () => off,
  );
