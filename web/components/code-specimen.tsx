"use client";
import { useMemo, useRef, useState, type CSSProperties } from "react";
import { codeLanguages, tokenize } from "@/lib/code-samples";

/** An editor to judge a code font in: real languages, in the theme's own colors. */
export function CodeSpecimen({
  style,
  onFocus,
}: {
  style: CSSProperties;
  onFocus: () => void;
}) {
  const [current, setCurrent] = useState(codeLanguages[0].id),
    [edits, setEdits] = useState<Record<string, string>>({});
  const tabs = useRef<HTMLDivElement>(null);
  const language = codeLanguages.find((l) => l.id === current)!;
  const code = edits[current] ?? language.code;
  const tokens = useMemo(() => tokenize(language, code), [language, code]);
  const lines = code.split("\n").length;
  const go = (by: number) => {
    const n = codeLanguages.length;
    const next =
      codeLanguages[(codeLanguages.indexOf(language) + by + n) % n].id;
    setCurrent(next);
    tabs.current?.querySelector<HTMLElement>(`#code-tab-${next}`)?.focus();
  };
  return (
    <div className="fit-editor" onFocus={onFocus}>
      <div
        ref={tabs}
        className="fit-code-tabs"
        role="tablist"
        aria-label="Code examples"
        onKeyDown={(e) => {
          const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
          if (!by) return;
          e.preventDefault();
          go(by);
        }}
      >
        {codeLanguages.map((l) => (
          <button
            key={l.id}
            id={`code-tab-${l.id}`}
            type="button"
            role="tab"
            aria-selected={l.id === current}
            aria-controls="code-panel"
            tabIndex={l.id === current ? 0 : -1}
            onClick={() => setCurrent(l.id)}
          >
            {l.name}
          </button>
        ))}
      </div>
      <div
        id="code-panel"
        className="fit-code"
        role="tabpanel"
        aria-labelledby={`code-tab-${current}`}
        style={style}
      >
        <pre className="fit-lines" aria-hidden>
          {Array.from({ length: lines }, (_, i) => i + 1).join("\n")}
        </pre>
        <div className="fit-source">
          {/* The colors sit under a see-through field, so typing stays native. */}
          <pre aria-hidden>
            {tokens.map(({ kind, text }, i) => (
              <span key={i} data-token={kind}>
                {text}
              </span>
            ))}
            {"\n"}
          </pre>
          <textarea
            aria-label="Code sample, editable"
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            maxLength={20_000}
            value={code}
            onChange={(e) =>
              setEdits((all) => ({ ...all, [current]: e.target.value }))
            }
          />
        </div>
      </div>
    </div>
  );
}
