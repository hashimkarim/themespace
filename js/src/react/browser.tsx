import { useEffect, useId, useState, type ReactNode } from "react";
import { readCode, showCode } from "../../../web/lib/codes";
import { parseTheme, presets, type Theme } from "../../../web/lib/theme";
import { explore, lookUp, type Found } from "../core/online";
import { add, builtIn, loadThemes, search, type Settings } from "../core/settings";
import { Cards, type Card } from "./cards";
import type { MenuItem } from "./menu";
import type { Message } from "./panel";
import { useThemeSpace } from "./provider";

const pageSize = 24;
const tabs = { all: "All", mine: "Mine", explore: "Explore" } as const;
type Tab = keyof typeof tabs;

/** Every theme in the app, the person's own, and what's published on ThemeSpace. */
export function Browser({
  online,
  server,
  message,
  menu,
  onChange,
  onMessage,
  onDone,
}: {
  online: boolean;
  server: string;
  message: ReactNode;
  menu: (theme: Theme) => MenuItem[];
  onChange: (next: Settings) => void;
  onMessage: (message?: Message) => void;
  onDone: (said?: string) => void;
}) {
  const { settings, setSettings } = useThemeSpace();
  const id = useId();
  const [entry, setEntry] = useState(""),
    [waiting, setWaiting] = useState(false),
    [tab, setTab] = useState<Tab>("all"),
    [query, setQuery] = useState(""),
    [shown, setShown] = useState(pageSize),
    [known, setKnown] = useState<readonly Theme[]>(presets);
  useEffect(() => {
    let here = true;
    // Without the rest of them the starters are still worth showing.
    loadThemes().then((all) => here && setKnown(all), () => {});
    return () => {
      here = false;
    };
  }, []);
  const published = useExplore(tab === "explore", query, server);

  /** Adds what was typed: a code, or a theme's JSON. */
  async function submit() {
    const text = entry.trim();
    onMessage(undefined);
    setWaiting(true);
    try {
      // A link to a theme ends in its code.
      const code = readCode(text.replace(/^https?:\/\/.*\/(?=[^/]+\/*$)/i, "").replace(/\/+$/, ""));
      let found: { theme: Theme; code?: string };
      if (code) {
        const theme = await builtIn(code);
        if (theme) found = { theme };
        else if (online) found = await lookUp(code, server);
        else throw new Error(`This app has no theme with the code ${showCode(code)}.`);
      } else if (text.startsWith("{")) found = { theme: readFile(text) };
      else
        throw new Error(
          "That isn't a theme code or a theme's JSON. Codes are 5 or 8 letters without vowels, like SHJLK or KQMX-HTZR.",
        );
      const added = add(settings, found.theme, found.code, await loadThemes().catch(() => []));
      setSettings(added.settings);
      onDone(`Now using ${added.theme.name}.`);
    } catch (error) {
      onMessage({ text: (error as Error).message, problem: true });
      setWaiting(false);
    }
  }

  const mine = settings.added.map((a) => a.theme);
  const list: Card[] =
    tab === "explore"
      ? published.found
      : search(
          tab === "mine"
            ? mine
            : [...known.slice(0, presets.length), ...mine, ...known.slice(presets.length)],
          query,
        ).map((theme) => ({ theme }));
  const left = list.length - shown;
  return (
    <div className="tsp-page">
      <div className="tsp-row">
        <button type="button" className="tsp-button" onClick={() => onDone()}>
          Back
        </button>
        <h3 tabIndex={-1} data-tsp-start>
          Add a theme
        </h3>
      </div>
      <form
        className="tsp-row tsp-entry"
        onSubmit={(event) => {
          event.preventDefault();
          if (entry.trim() && !waiting) void submit();
        }}
      >
        <label htmlFor={id}>Code</label>
        <input
          id={id}
          className="tsp-input"
          value={entry}
          readOnly={waiting}
          placeholder="SHJLK, or a theme's JSON"
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => {
            setEntry(event.target.value);
            onMessage(undefined);
          }}
        />
        <button className="tsp-button" disabled={!entry.trim() || waiting}>
          {waiting ? "Adding…" : "Add"}
        </button>
      </form>
      {message}
      <div className="tsp-heading">
        <div className="tsp-tabs" role="group" aria-label="Which themes to show">
          {(Object.keys(tabs) as Tab[])
            .filter((key) => online || key !== "explore")
            .map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={tab === key}
                onClick={() => {
                  setTab(key);
                  setShown(pageSize);
                  onMessage(undefined);
                }}
              >
                {tabs[key]}
              </button>
            ))}
        </div>
        <input
          type="search"
          className="tsp-input"
          aria-label="Search themes"
          placeholder="Search names and authors"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setShown(pageSize);
          }}
        />
      </div>
      {list.length > 0 ? (
        <Cards browsing list={list.slice(0, shown)} menu={menu} onChange={onChange} />
      ) : (
        <div className="tsp-empty" role="status">
          <Nothing tab={tab} searching={!!query.trim()} published={published} />
        </div>
      )}
      {left > 0 && (
        <button
          type="button"
          className="tsp-button tsp-more"
          onClick={() => setShown(shown + pageSize * 2)}
        >
          Show more ({left} left)
        </button>
      )}
    </div>
  );
}

/** Why there are no cards. */
function Nothing({
  tab,
  searching,
  published,
}: {
  tab: Tab;
  searching: boolean;
  published: ReturnType<typeof useExplore>;
}) {
  if (tab === "explore" && published.problem)
    return (
      <>
        <p>{published.problem}</p>
        <button type="button" className="tsp-button" onClick={published.retry}>
          Try again
        </button>
      </>
    );
  if (tab === "explore" && published.loading) return <p>Loading themes from ThemeSpace…</p>;
  const [title, hint] = searching
    ? ["No themes found", "Try another name or author."]
    : tab === "mine"
      ? ["No themes of your own yet", "Add one with its code, or go back and create one."]
      : ["Nothing published yet", "Publish the first on themespace.app."];
  return (
    <>
      <strong>{title}</strong>
      <p>{hint}</p>
    </>
  );
}

function readFile(text: string): Theme {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error("That JSON is incomplete or has a mistake in it.");
  }
  return parseTheme(value);
}

/** Searches what's published, once typing rests. Asks nothing until it's wanted. */
function useExplore(wanted: boolean, query: string, server: string) {
  type Answer = { query: string; found: Found[]; problem?: string };
  const [answer, setAnswer] = useState<Answer>(),
    [tries, setTries] = useState(0);
  const loaded = !!answer && answer.query === query;
  useEffect(() => {
    if (!wanted || loaded) return;
    const stop = new AbortController();
    const wait = setTimeout(
      () =>
        explore(query, server, stop.signal).then(
          (found) => setAnswer({ query, found }),
          (error: Error) =>
            !stop.signal.aborted && setAnswer({ query, found: [], problem: error.message }),
        ),
      answer ? 350 : 0,
    );
    return () => {
      clearTimeout(wait);
      stop.abort();
    };
    // `answer` only decides how long to wait.
  }, [wanted, loaded, query, server, tries]);
  return {
    // What was found before stays until the new answer is here.
    found: answer?.found ?? [],
    problem: loaded ? answer.problem : undefined,
    loading: !loaded,
    retry: () => {
      setAnswer(undefined);
      setTries(tries + 1);
    },
  };
}
