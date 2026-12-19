import { useEffect, useId, useRef, type KeyboardEvent } from "react";
import { Dots } from "./pictures";

export type MenuItem = { label: string; run: () => void };

/** A button with a menu. The browser's popover keeps it above everything and closes it. */
export function Menu({ label, items }: { label: string; items: MenuItem[] }) {
  const id = useId(),
    button = useRef<HTMLButtonElement>(null),
    menu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const [trigger, list] = [button.current!, menu.current!];
    // React 18 and 19 spell this attribute differently.
    trigger.setAttribute("popovertarget", id);
    const place = () => {
      const at = trigger.getBoundingClientRect(),
        below = innerHeight - at.bottom > 240;
      Object.assign(list.style, {
        right: `${document.documentElement.clientWidth - at.right}px`,
        top: below ? `${at.bottom + 4}px` : "auto",
        bottom: below ? "auto" : `${innerHeight - at.top + 4}px`,
      });
    };
    const toggle = (event: Event) => {
      const open = (event as ToggleEvent).newState === "open";
      trigger.setAttribute("aria-expanded", String(open));
      for (const moved of ["scroll", "resize"])
        window[open ? "addEventListener" : "removeEventListener"](moved, place, true);
      if (open) place();
    };
    const focus = (event: Event) => {
      if ((event as ToggleEvent).newState === "open")
        list.querySelector("button")?.focus({ preventScroll: true });
    };
    list.addEventListener("beforetoggle", toggle);
    list.addEventListener("toggle", focus);
    return () => {
      list.removeEventListener("beforetoggle", toggle);
      list.removeEventListener("toggle", focus);
      for (const moved of ["scroll", "resize"]) window.removeEventListener(moved, place, true);
    };
  }, [id]);
  function move(event: KeyboardEvent) {
    const all = [...menu.current!.querySelectorAll("button")],
      now = all.indexOf(document.activeElement as HTMLButtonElement);
    const next = {
      ArrowDown: (now + 1) % all.length,
      ArrowUp: (now - 1 + all.length) % all.length,
      Home: 0,
      End: all.length - 1,
    }[event.key];
    if (next === undefined) {
      if (event.key === "Tab") menu.current!.hidePopover();
      return;
    }
    event.preventDefault();
    all[next].focus();
  }
  return (
    <>
      <button
        ref={button}
        type="button"
        className="tsp-dots"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded="false"
      >
        <Dots />
      </button>
      <div ref={menu} id={id} popover="auto" role="menu" aria-label={label} className="tsp-menu" onKeyDown={move}>
        {items.map((item) => (
          <button
            key={item.label}
            type="button"
            role="menuitem"
            tabIndex={-1}
            onClick={() => {
              menu.current!.hidePopover();
              item.run();
            }}
          >
            {item.label}
          </button>
        ))}
      </div>
    </>
  );
}
