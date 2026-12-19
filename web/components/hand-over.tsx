"use client";

import { useState } from "react";
import { Button } from "@/components/auth-ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/auth-ui/card";
import { showCode } from "@/lib/codes";
import type { Theme } from "@/lib/theme";

/** Asks whether the app that opened this window may have one theme. */
export function HandOver({
  name,
  code,
  site,
  theme,
  problem,
}: {
  name: string | null;
  code: string | null;
  site: string | null;
  theme: Theme | null;
  problem: string;
}) {
  const [lost, setLost] = useState(false);

  function give() {
    // Only a page at this address can read it, whoever opened the window.
    if (!window.opener || window.opener.closed) return setLost(true);
    (window.opener as Window).postMessage(
      { type: "themespace:theme", code, theme },
      site!,
    );
    window.close();
  }

  const cancel = (
    <Button variant="outline" onClick={() => window.close()}>
      Cancel
    </Button>
  );
  const signIn = (page: string) =>
    `/account/${page}?redirectTo=${encodeURIComponent(
      `/open/${code}?to=${encodeURIComponent(site!)}`,
    )}`;
  const [title, body] =
    !code || !site
      ? [
          "Nothing to send",
          <p key="p">
            Enter the theme&apos;s code in your app&apos;s theme settings, and
            get it from ThemeSpace there.
          </p>,
        ]
      : lost
        ? [
            "The app isn't waiting any more",
            <p key="p">
              Nothing was sent. Go back to <strong>{new URL(site).host}</strong>{" "}
              and enter the code again.
            </p>,
          ]
        : !name
          ? [
              "Send a private theme",
              <div key="d">
                <p>
                  <strong>{new URL(site).host}</strong> is asking for the theme
                  with the code{" "}
                  <span className="theme-code">{showCode(code)}</span>. If
                  it&apos;s yours, sign in to choose whether to send it.
                </p>
                <div className="device-actions">
                  {/* A full page load, so the sign-in page starts fresh. */}
                  <Button asChild>
                    <a href={signIn("sign-in")}>Sign in</a>
                  </Button>
                  {cancel}
                </div>
              </div>,
            ]
          : !theme
            ? [
                "No theme to send",
                <div key="d">
                  <p>
                    {problem || (
                      <>
                        None of your themes has the code{" "}
                        <span className="theme-code">{showCode(code)}</span>.
                        Check the code, or ask its owner to share it.
                      </>
                    )}
                  </p>
                  <p>
                    You&apos;re signed in as <strong>{name}</strong>. If
                    it&apos;s in another account, sign in to that one on
                    ThemeSpace first.
                  </p>
                  <div className="device-actions">
                    <Button variant="outline" onClick={() => window.close()}>
                      Close
                    </Button>
                  </div>
                </div>,
              ]
            : [
                `Send “${theme.name}”?`,
                <div key="d">
                  <div className="hand-over-colors">
                    {Object.entries(theme.modes).map(([mode, palette]) => (
                      <div key={mode}>
                        <small>{mode === "light" ? "Light" : "Dark"}</small>
                        {(
                          [
                            "background",
                            "surface",
                            "foreground",
                            "muted",
                            "accent",
                          ] as const
                        ).map((role) => (
                          <span
                            key={role}
                            style={{ background: palette[role] }}
                          />
                        ))}
                      </div>
                    ))}
                  </div>
                  <p>
                    <strong>{new URL(site).host}</strong> gets a copy of this
                    one theme. It can&apos;t see your other themes or your
                    account.
                  </p>
                  <p>
                    You&apos;re signed in as <strong>{name}</strong>. The code
                    is <span className="theme-code">{showCode(code)}</span>.
                  </p>
                  <div className="device-actions">
                    <Button onClick={give}>Send theme</Button>
                    {cancel}
                  </div>
                </div>,
              ];
  return (
    <Card className="device-card">
      <CardHeader>
        <CardTitle>
          <h1>{title}</h1>
        </CardTitle>
      </CardHeader>
      <CardContent aria-live="polite">{body}</CardContent>
    </Card>
  );
}
