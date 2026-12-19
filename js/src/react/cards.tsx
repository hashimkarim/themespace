import type { Appearance, Theme } from "../../../web/lib/theme";
import { circle } from "../core/preview";
import {
  appearances,
  choose,
  has,
  insert,
  loadThemes,
  uses,
  type Settings,
} from "../core/settings";
import { Menu, type MenuItem } from "./menu";
import { Moon, Sun } from "./pictures";
import { useThemeSpace } from "./provider";

/** A theme to show. One that isn't in the app yet comes with its code. */
export type Card = { theme: Theme; code?: string };

export function Cards({
  list,
  browsing = false,
  menu,
  onChange,
}: {
  list: Card[];
  browsing?: boolean;
  menu?: (theme: Theme) => MenuItem[];
  onChange: (next: Settings) => void;
}) {
  const { settings } = useThemeSpace();
  async function use({ theme, code }: Card, only?: Appearance) {
    if (!code) return onChange(choose(settings, theme, only));
    const kept = insert(settings, theme, code, await loadThemes().catch(() => []));
    onChange(choose(kept.settings, kept.theme, only));
  }
  return (
    <ul className="tsp-cards">
      {list.map((card) => {
        const { theme, code } = card;
        const halves = appearances.filter((a) => has(theme, a));
        return (
          <li key={code ?? theme.id} className="tsp-card">
            <div className="tsp-circles">
              {halves.map((appearance) => {
                const on = uses(settings, theme.id, appearance);
                return (
                  <button
                    key={appearance}
                    type="button"
                    className="tsp-circle"
                    aria-label={`Use ${theme.name} for ${appearance}`}
                    title={`Use for ${appearance} only`}
                    aria-pressed={on}
                    onClick={() => void use(card, appearance)}
                  >
                    <span style={circle(theme, appearance)} />
                    {on && <i>{appearance === "light" ? <Sun /> : <Moon />}</i>}
                  </button>
                );
              })}
            </div>
            <div className="tsp-name">
              <button
                type="button"
                className="tsp-use"
                aria-pressed={halves.every((a) => uses(settings, theme.id, a))}
                onClick={() => void use(card)}
              >
                {theme.name}
              </button>
              {browsing && <p>By {theme.author}</p>}
            </div>
            {code && !settings.added.some((a) => a.code === code) && (
              <span className="tsp-add" aria-hidden>
                Add
              </span>
            )}
            {menu && !code && <Menu label={`More for ${theme.name}`} items={menu(theme)} />}
          </li>
        );
      })}
    </ul>
  );
}
