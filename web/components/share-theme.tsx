"use client";
import { useState, type MouseEvent } from "react";
import { Copy, Globe2, Link2, LoaderCircle, Lock } from "lucide-react";
import { showCode, type Access, type Sharing } from "@/lib/codes";
import type { Theme } from "@/lib/theme";

export const accessNames: Record<Access, string> = {
  private: "Private",
  code: "Anyone with the code",
  public: "Public",
};
const choices: {
  access: Access;
  icon: typeof Lock;
  text: (author: string) => string;
}[] = [
  {
    access: "private",
    icon: Lock,
    text: () => "Only you. The code works once you sign in to your account.",
  },
  {
    access: "code",
    icon: Link2,
    text: () =>
      "Anyone you give the code or link to, and anyone they pass it to.",
  },
  {
    access: "public",
    icon: Globe2,
    text: (author) => `Everyone. It's listed on Explore, by ${author}.`,
  },
];
const opensFor: Record<Access, string> = {
  private: "open to you only",
  code: "open to anyone with it",
  public: "open to everyone",
};

/** What the button does, or nothing when there's nothing left to do. */
function action(now: Sharing | undefined, wanted: Access, edited: boolean) {
  if (!now && wanted === "private") return "Save and get a code";
  if (now?.access !== wanted)
    return { private: "Make private", code: "Share", public: "Publish" }[
      wanted
    ];
  if (wanted === "private") return edited ? "Save changes" : null;
  if (!edited && !now.changed) return null;
  return wanted === "public" ? "Publish the changes" : "Share the changes";
}

/** Who can open a theme, and its code. */
export function ShareTheme({
  theme,
  sharing,
  edited,
  signedIn,
  onSignIn,
  onShare,
  onCopy,
  onCopyWhole,
}: {
  theme: Theme;
  /** How it's shared now; none until it's saved. */
  sharing: Sharing | undefined;
  /** It has edits that aren't saved. */
  edited: boolean;
  signedIn: boolean;
  onSignIn: (event: MouseEvent<HTMLAnchorElement>) => void;
  onShare: (access: Access) => Promise<void>;
  onCopy: (text: string) => void;
  onCopyWhole: () => void;
}) {
  const [picked, setPicked] = useState<Access>(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const wanted = picked ?? sharing?.access ?? "private",
    button = action(sharing, wanted, edited),
    closing = wanted === "private" && sharing && sharing.access !== "private";
  async function submit() {
    setBusy(true);
    setError("");
    try {
      await onShare(wanted);
      setPicked(undefined);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      {signedIn ? (
        <>
          <fieldset className="share-options" disabled={busy}>
            <legend>Who can open it</legend>
            {choices.map(({ access, icon: Icon, text }) => (
              <label key={access}>
                <input
                  type="radio"
                  name="access"
                  checked={wanted === access}
                  onChange={() => setPicked(access)}
                />
                <Icon size={16} />
                <span>
                  <b>{accessNames[access]}</b>
                  <small>{text(theme.author)}</small>
                </span>
              </label>
            ))}
          </fieldset>
          {sharing && (
            <div className="share-code">
              <div>
                <span className="theme-code">{showCode(sharing.code)}</span>
                <small>
                  {wanted === sharing.access ? "Now" : "Still"}{" "}
                  {opensFor[sharing.access]}
                </small>
              </div>
              <button
                className="secondary-button"
                onClick={() => onCopy(showCode(sharing.code))}
              >
                <Copy size={14} />
                Copy code
              </button>
              <button
                className="secondary-button"
                onClick={() =>
                  onCopy(`${window.location.origin}/themes/${sharing.code}`)
                }
              >
                <Link2 size={14} />
                Copy link
              </button>
            </div>
          )}
          {closing && (
            <p className="share-note">
              Its code and pages will stop opening for everyone else. Long links
              and copies already in an app keep working.
            </p>
          )}
          {sharing &&
            sharing.access !== "private" &&
            wanted === sharing.access &&
            button && (
              <p className="share-note">
                You&apos;ve changed this theme since you shared it. Others still
                get the earlier version.
              </p>
            )}
          {error && <p className="error-text">{error}</p>}
          {button && (
            <button
              className="primary-button"
              disabled={busy || !theme.name.trim() || !theme.author.trim()}
              onClick={() => void submit()}
            >
              {busy && <LoaderCircle size={14} className="spin" />}
              {button}
            </button>
          )}
        </>
      ) : (
        <div className="share-options">
          <p className="share-note">
            Sign in to give this theme a code. You choose whether it works for
            only you, for anyone who has it, or for everyone on Explore.
          </p>
          {/* Sign-in must start with the draft staged. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a className="primary-button" href="/account" onClick={onSignIn}>
            Sign in to share
          </a>
        </div>
      )}
      <div className="share-whole">
        <p>
          {signedIn ? "Or" : "Without an account,"} copy a long link that holds
          the whole theme. Anyone with it can open the theme, and you can&apos;t
          turn it off.
        </p>
        <button className="text-button" onClick={onCopyWhole}>
          <Link2 size={13} />
          Copy long link
        </button>
      </div>
    </>
  );
}
