"use client";
import { useEffect, useRef, useState } from "react";
import { Check, ImagePlus, LoaderCircle, Sparkles, Type } from "lucide-react";
import {
  imageFile,
  imageRequest,
  textInstructions,
  textModels,
  textRequest,
  themeFromAnswer,
} from "@/lib/describe";
import type {
  GeneratedPalettes,
  PaletteTarget,
} from "@/lib/palette-tools";
import { resolve, type Appearance, type Theme } from "@/lib/theme";
import { ImagePalettePicker } from "./image-palette-picker";
import { agentClient, connect, disconnect, explain, useAgent } from "./use-agent";

type Mode = "text" | "image";
const MODEL = "themespace:agent-model";
const remembered = (): { provider?: string; model?: string } => {
  try {
    return JSON.parse(localStorage.getItem(MODEL) ?? "{}") as {
      provider?: string;
    };
  } catch {
    return {};
  }
};

function Connect({ error, busy }: { error: string; busy: boolean }) {
  const [invitation, setInvitation] = useState(""),
    [remember, setRemember] = useState(false);
  const origin = typeof location === "undefined" ? "" : location.origin;
  return (
    <form
      className="describe"
      onSubmit={(e) => {
        e.preventDefault();
        void connect(invitation, remember);
        setInvitation("");
      }}
    >
      <p>
        Use your own AI: a subscription you&apos;re signed in to, or an API key.
        It runs through AgenticDriver on your computer, and your browser talks
        to it directly. ThemeSpace never sees your key or your words.
      </p>
      <label>
        Connection invitation
        <input
          type="password"
          autoComplete="off"
          spellCheck={false}
          placeholder="ad1.…"
          value={invitation}
          onChange={(e) => setInvitation(e.target.value)}
        />
      </label>
      <label className="describe-check">
        <input
          type="checkbox"
          checked={remember}
          onChange={(e) => setRemember(e.target.checked)}
        />
        Stay connected in this browser
      </label>
      {remember && (
        <p className="small muted">
          Anyone using this browser profile could use your AI through
          ThemeSpace. Disconnecting here, or revoking it on your host, ends that.
        </p>
      )}
      {error && (
        <p className="error-text small" role="alert">
          {error}
        </p>
      )}
      <button className="primary-button" disabled={busy || !invitation.trim()}>
        {busy ? "Connecting…" : "Connect"}
      </button>
      <details>
        <summary>Get an invitation</summary>
        <p className="small muted">
          Do this where you&apos;re signed in, or where your key is. For another
          provider, put claude-code, gemini-cli, openai, anthropic, or gemini in
          place of codex. API keys stay in that computer&apos;s environment.
        </p>
        <pre>{`npm install --global @agenticdriver/sdk@0.2.0-rc.3
agenticdriver init --provider codex --management`}</pre>
        <p className="small muted">
          Let this site in: add this line to the config.json it made, after the
          first brace.
        </p>
        <pre>{`"allowedOrigins": ["${origin}"],`}</pre>
        <p className="small muted">
          Start it, then get an invitation in a second terminal and paste it
          above.
        </p>
        <pre>{`agenticdriver serve
agenticdriver pair --subject themespace`}</pre>
      </details>
    </form>
  );
}

function Swatches({ theme }: { theme: Theme }) {
  return (
    <div className="describe-modes">
      {(["light", "dark"] as const).map((mode) => {
        const c = resolve(theme, mode);
        return (
          <div
            key={mode}
            style={{ background: c.background, color: c.foreground }}
          >
            <b>{theme.name}</b>
            <p style={{ color: c.muted }}>{theme.description}</p>
            <div style={{ background: c.surface }}>
              <span
                style={{ background: c.accentFill, color: c.accentForeground }}
              >
                Button
              </span>
              <i style={{ color: c.accent }}>Link</i>
              <i style={{ color: c.success }}>Done</i>
              <i style={{ color: c.warning }}>Careful</i>
              <i style={{ color: c.error }}>Failed</i>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Describe a theme: straight from words, or through a picture made from them. */
export function DescribeTheme({
  theme,
  appearance,
  onApply,
  onPalettes,
  onCancel,
}: {
  theme: Theme;
  appearance: Appearance;
  onApply: (theme: Theme) => void;
  onPalettes: (
    palettes: GeneratedPalettes,
    target: PaletteTarget,
    natural: Appearance | null,
  ) => void;
  onCancel: () => void;
}) {
  const agent = useAgent();
  const [mode, setMode] = useState<Mode>("text"),
    [words, setWords] = useState(""),
    [keep, setKeep] = useState(false),
    [choice, setChoice] = useState(remembered),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [made, setMade] = useState<Theme | null>(null),
    [picture, setPicture] = useState<File | null>(null);
  const running = useRef<AbortController | null>(null);
  useEffect(() => () => running.current?.abort(), []);
  if (agent.status !== "on")
    return (
      <Connect error={agent.error} busy={agent.status === "connecting"} />
    );
  const provider =
    agent.providers.find((p) => p.id === choice.provider) ?? agent.providers[0];
  if (!provider)
    return (
      <div className="describe">
        <p>Your host has no provider this connection may use.</p>
        <button className="secondary-button" onClick={disconnect}>
          Disconnect
        </button>
      </div>
    );
  const pictures = provider.outputImageModels ?? [];
  const models = mode === "image" ? pictures : textModels(provider);
  const model =
    choice.model && (models.includes(choice.model) || !models.length)
      ? choice.model
      : (models[0] ?? "");
  const pick = (next: { provider?: string; model?: string }) => {
    setChoice(next);
    try {
      localStorage.setItem(MODEL, JSON.stringify(next));
    } catch {}
  };
  const generate = async () => {
    const controller = new AbortController();
    running.current = controller;
    setBusy(true);
    setError("");
    setMade(null);
    setPicture(null);
    try {
      const client = await agentClient();
      if (mode === "image") {
        const { images } = await client.run(
          {
            provider: provider.id,
            model,
            input: imageRequest(words),
            outputImage: { shape: "landscape" },
          },
          { signal: controller.signal },
        );
        if (!images?.[0]) throw new Error("The model answered without a picture.");
        setPicture(imageFile(images[0]));
      } else {
        const result = await client.run(
          {
            provider: provider.id,
            model,
            instructions: textInstructions,
            input: textRequest(words, keep ? theme : undefined),
            maxOutputTokens: 8000,
          },
          { signal: controller.signal },
        );
        setMade(themeFromAnswer(result.text, theme));
      }
    } catch (cause) {
      if (!controller.signal.aborted) setError(explain(cause));
    } finally {
      if (running.current === controller) {
        running.current = null;
        setBusy(false);
      }
    }
  };
  return (
    <div className="describe">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (busy) {
            running.current?.abort();
            running.current = null;
            setBusy(false);
          } else void generate();
        }}
      >
        <div className="describe-kinds" role="group" aria-label="How to make it">
          <button
            type="button"
            aria-pressed={mode === "text"}
            onClick={() => setMode("text")}
          >
            <Type size={14} />
            Words to theme
          </button>
          <button
            type="button"
            aria-pressed={mode === "image"}
            disabled={!pictures.length}
            title={
              pictures.length
                ? undefined
                : "None of this provider's models are set up to make pictures"
            }
            onClick={() => setMode("image")}
          >
            <ImagePlus size={14} />
            Words to picture to theme
          </button>
        </div>
        <label>
          Describe it
          <textarea
            rows={3}
            maxLength={2000}
            placeholder="A tidepool at dusk: wet slate, sea glass, coral, the last lavender light."
            value={words}
            onChange={(e) => setWords(e.target.value)}
          />
        </label>
        {mode === "text" && (
          <label className="describe-check">
            <input
              type="checkbox"
              checked={keep}
              onChange={(e) => setKeep(e.target.checked)}
            />
            Change {theme.name || "my theme"} instead of starting over
          </label>
        )}
        <div className="describe-agent">
          <label>
            Provider
            <select
              value={provider.id}
              onChange={(e) => pick({ provider: e.target.value })}
            >
              {agent.providers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                  {p.authMode === "cli-session" ? " (subscription)" : ""}
                </option>
              ))}
            </select>
          </label>
          <label>
            Model
            {models.length ? (
              <select
                value={model}
                onChange={(e) =>
                  pick({ provider: provider.id, model: e.target.value })
                }
              >
                {models.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            ) : (
              <input
                value={choice.model ?? ""}
                placeholder="Model name"
                spellCheck={false}
                onChange={(e) =>
                  pick({ provider: provider.id, model: e.target.value.trim() })
                }
              />
            )}
          </label>
        </div>
        {error && (
          <p className="error-text small" role="alert">
            {error}
          </p>
        )}
        <div className="describe-actions">
          <button
            className="primary-button"
            disabled={!busy && (!words.trim() || !model)}
          >
            {busy ? (
              <LoaderCircle size={14} className="animate-spin" />
            ) : (
              <Sparkles size={14} />
            )}
            {busy ? "Stop" : made || picture ? "Try again" : "Make it"}
          </button>
          <button
            type="button"
            className="text-button"
            onClick={() => {
              running.current?.abort();
              disconnect();
            }}
          >
            Disconnect
          </button>
        </div>
        <p className="sr-only" role="status">
          {busy ? "Making your theme." : made ? `${made.name} is ready.` : ""}
        </p>
      </form>
      {made && (
        <>
          <Swatches theme={made} />
          <div className="describe-actions">
            <button className="primary-button" onClick={() => onApply(made)}>
              <Check size={14} />
              Use this theme
            </button>
            <button className="secondary-button" onClick={onCancel}>
              Cancel
            </button>
          </div>
        </>
      )}
      {picture && (
        <ImagePalettePicker
          key={picture.lastModified}
          initial={picture}
          appearance={appearance}
          onApply={onPalettes}
          onCancel={onCancel}
        />
      )}
    </div>
  );
}
