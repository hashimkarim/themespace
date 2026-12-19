import { useEffect, useId, useRef, useState } from "react";
import { showCode } from "../../../web/lib/codes";
import { copyDraft, createDraft, editDraft, type Draft } from "../core/draft";
import { defaultServer } from "../core/online";
import { codeFor, mainList, remove, type Settings } from "../core/settings";
import type { Theme } from "../../../web/lib/theme";
import { Browser } from "./browser";
import { Cards } from "./cards";
import { Editor } from "./editor";
import { Modes, Sliders } from "./main";
import type { MenuItem } from "./menu";
import { useThemeSpace } from "./provider";

export type AppearancePanelProps = {
  /** The System, Light and Dark tiles. */
  modes?: boolean;
  /** The theme cards. */
  themes?: boolean;
  /** Creating themes and adding more. */
  library?: boolean;
  /** Text size, contrast, roundness and the rest. */
  sliders?: boolean;
  /** Looking up codes and the Explore tab. */
  online?: boolean;
  /** Where codes and Explore come from. */
  server?: string;
  className?: string;
};
export type Message = { text: string; problem?: boolean };
type Page = { at: "main" | "browse" } | { at: "edit"; draft: Draft };

/** A settings page for themes. It needs a `ThemeSpaceProvider` around it. */
export function AppearancePanel({
  modes = true,
  themes = true,
  library = true,
  sliders = true,
  online = true,
  server = defaultServer,
  className = "",
}: AppearancePanelProps) {
  const { settings, setSettings } = useThemeSpace();
  const [page, setPage] = useState<Page>({ at: "main" }),
    [message, setMessage] = useState<Message>();
  const heading = useId(),
    panel = useRef<HTMLDivElement>(null),
    shown = useRef(page.at);
  // What was focused is gone when the page changes.
  useEffect(() => {
    if (shown.current === page.at) return;
    shown.current = page.at;
    panel.current?.querySelector<HTMLElement>("[data-tsp-start]")?.focus();
  }, [page.at]);

  function open(next: Page) {
    setMessage(undefined);
    setPage(next);
  }
  /** Changes something; what was said before is no longer news. */
  function update(next: Settings) {
    setMessage(undefined);
    setSettings(next);
  }
  async function copy(text: string, said: string) {
    try {
      await navigator.clipboard.writeText(text);
      setMessage({ text: said });
    } catch {
      setMessage({ text: "Couldn't copy. Allow this page to use the clipboard.", problem: true });
    }
  }
  function menu(theme: Theme): MenuItem[] {
    const own = settings.added.some((a) => a.theme.id === theme.id),
      code = codeFor(settings, theme.id);
    const item = (label: string, run: () => void): MenuItem => ({ label, run });
    return [
      ...(own ? [item("Edit", () => open({ at: "edit", draft: editDraft(theme) }))] : []),
      item("Make a copy", () => open({ at: "edit", draft: copyDraft(theme) })),
      ...(code
        ? [
            item(`Copy code ${showCode(code)}`, () =>
              copy(showCode(code), `Copied ${showCode(code)}, the code for ${theme.name}.`),
            ),
          ]
        : []),
      item("Copy as JSON", () =>
        copy(JSON.stringify(theme, null, 2), `Copied ${theme.name} as JSON.`),
      ),
      ...(own
        ? [
            item("Remove", () => {
              update(remove(settings, theme.id));
              setMessage({ text: `Removed ${theme.name}.` });
            }),
          ]
        : []),
    ];
  }

  const said = (
    <p role="status" className={message?.problem ? "tsp-message tsp-problem" : "tsp-message"}>
      {message?.text}
    </p>
  );
  return (
    <div ref={panel} className={`tsp-panel ${className}`.trim()}>
      {page.at === "main" && (
        <>
          {modes && <Modes settings={settings} onChange={update} />}
          {themes && (
            <section className="tsp-section" aria-labelledby={heading}>
              <div className="tsp-heading">
                <h3 id={heading}>Theme</h3>
                {library && (
                  <div className="tsp-row">
                    <button
                      type="button"
                      className="tsp-button"
                      onClick={() => open({ at: "edit", draft: createDraft(settings) })}
                    >
                      Create theme
                    </button>
                    <button
                      type="button"
                      className="tsp-button"
                      data-tsp-start
                      onClick={() => open({ at: "browse" })}
                    >
                      Add theme
                    </button>
                  </div>
                )}
              </div>
              {said}
              <Cards
                list={mainList(settings).map((theme) => ({ theme }))}
                menu={library ? menu : undefined}
                onChange={update}
              />
            </section>
          )}
          {sliders && <Sliders onChange={update} />}
        </>
      )}
      {page.at === "browse" && (
        <Browser
          online={online}
          server={server}
          message={said}
          menu={menu}
          onChange={update}
          onMessage={setMessage}
          onDone={(text) => {
            open({ at: "main" });
            if (text) setMessage({ text });
          }}
        />
      )}
      {page.at === "edit" && (
        <Editor
          draft={page.draft}
          message={said}
          onMessage={setMessage}
          onDone={(text) => {
            open({ at: "main" });
            if (text) setMessage({ text });
          }}
        />
      )}
    </div>
  );
}
