"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Check, LoaderCircle } from "lucide-react";
import { Button } from "@/components/auth-ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/auth-ui/card";
import { Input } from "@/components/auth-ui/input";
import { Label } from "@/components/auth-ui/label";

type Step = "enter" | "checking" | "review" | "approved" | "denied";

/** What the person typed or followed, as the server stores it. */
const clean = (code: string) => code.replace(/[^a-z0-9]/gi, "").toUpperCase();
const shown = (code: string) => code.replace(/^(.{4})(?=.)/, "$1-");

/** Better Auth's errors, in words for the person at the page. */
async function problem(response: Response) {
  const { error } = (await response.json().catch(() => ({}))) as {
    error?: string;
  };
  if (response.status === 429)
    return "Too many tries. Wait a few minutes, then start again in your terminal.";
  if (error === "expired_token")
    return "That code has run out. Run the command again for a new one.";
  if (error === "access_denied")
    return "That code was opened from another account. Run the command again for a new one.";
  if (error === "unauthorized") return "Your sign-in ended. Reload this page.";
  return "That code isn't right, or it was already used. Check your terminal, or run the command again for a new one.";
}

/** Asks the server about a code. Says what's wrong with it, or nothing. */
async function check(code: string) {
  try {
    const response = await fetch(
      `/api/auth/device?user_code=${encodeURIComponent(code)}`,
    );
    if (!response.ok) return await problem(response);
    const { status } = (await response.json()) as { status?: string };
    return status === "pending"
      ? ""
      : "That code was already used. Run the command again for a new one.";
  } catch {
    return "Couldn't reach ThemeSpace. Try again.";
  }
}

export function DeviceSignIn({
  name,
  given,
}: {
  name: string | null;
  given: string;
}) {
  const [code, setCode] = useState(clean(given)),
    [step, setStep] = useState<Step>(name && given ? "checking" : "enter"),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");

  function checked(wrong: string) {
    setError(wrong);
    setStep(wrong ? "enter" : "review");
  }
  useEffect(() => {
    if (name && given) void check(clean(given)).then(checked);
    // Only for the link's own code, once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function decide(action: "approve" | "deny") {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/auth/device/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userCode: code }),
      });
      if (response.ok) setStep(action === "approve" ? "approved" : "denied");
      else setError(await problem(response));
    } catch {
      setError("Couldn't reach ThemeSpace. Try again.");
    }
    setBusy(false);
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    setStep("checking");
    setError("");
    void check(code).then(checked);
  }

  const title = {
    enter: "Sign in a device",
    checking: "Checking the code",
    review: "Is this your code?",
    approved: "Signed in",
    denied: "You turned it down",
  }[name ? step : "enter"];
  const back = `/device${code ? `?user_code=${encodeURIComponent(code)}` : ""}`;

  const note = error && (
    <p id="device-error" className="device-error" role="alert">
      {error}
    </p>
  );

  return (
    <Card className="device-card">
      <CardHeader>
        <CardTitle>
          <h1>{title}</h1>
        </CardTitle>
      </CardHeader>
      <CardContent aria-live="polite">
        {!name ? (
          <>
            <p>
              The ThemeSpace command line wants to read your saved themes and
              fonts. Sign in to ThemeSpace first, then check that this code
              matches your terminal.
            </p>
            {code && <p className="device-code">{shown(code)}</p>}
            <div className="device-actions">
              {/* A full page load, so the sign-in page starts fresh. */}
              <Button asChild>
                <a
                  href={`/account/sign-in?redirectTo=${encodeURIComponent(back)}`}
                >
                  Sign in
                </a>
              </Button>
              <Button asChild variant="outline">
                <a
                  href={`/account/sign-up?redirectTo=${encodeURIComponent(back)}`}
                >
                  Create account
                </a>
              </Button>
            </div>
          </>
        ) : step === "checking" ? (
          <p className="device-wait">
            <LoaderCircle size={18} className="spin" /> One moment…
          </p>
        ) : step === "enter" ? (
          <form onSubmit={submit}>
            <Label htmlFor="device-code">Code from your terminal</Label>
            <Input
              id="device-code"
              className="device-input"
              value={shown(code)}
              onChange={(event) =>
                setCode(clean(event.target.value).slice(0, 8))
              }
              placeholder="ABCD-EFGH"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              aria-invalid={!!error}
              aria-describedby={error ? "device-error" : undefined}
              autoFocus
            />
            {note}
            <div className="device-actions">
              <Button
                type="submit"
                className="w-full"
                disabled={code.length < 8}
              >
                Continue
              </Button>
            </div>
          </form>
        ) : step === "review" ? (
          <>
            <p className="device-code">{shown(code)}</p>
            <p>
              Approve it only if your terminal shows the same code right now.
              That terminal can then read your saved themes and fonts. It
              can&apos;t change them or your account.
            </p>
            <p>
              You&apos;re signed in as <strong>{name}</strong>.
            </p>
            {note}
            <div className="device-actions">
              <Button onClick={() => decide("approve")} disabled={busy}>
                Approve
              </Button>
              <Button
                variant="outline"
                onClick={() => decide("deny")}
                disabled={busy}
              >
                It isn&apos;t mine
              </Button>
            </div>
          </>
        ) : step === "approved" ? (
          <p className="device-wait">
            <Check size={18} /> You can close this page and go back to your
            terminal.
          </p>
        ) : (
          <p>
            That terminal wasn&apos;t signed in. If someone sent you the link,
            don&apos;t open it again.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
