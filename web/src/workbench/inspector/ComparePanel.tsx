import { useEffect, useMemo, useRef, useState } from "react";
import { HAP_COLORS } from "../../model/demo";
import { compareObserved } from "../../model/compare";
import { acc } from "../../data/format";
import type { Lang } from "../../content/copy";
import { Chip, EmptyState, Field, Icon } from "../ui";
import { IX, tx } from "./copy";

function HapCombobox({
  slot,
  label,
  value,
  options,
  color,
  lang,
  onChange,
}: {
  slot: "a" | "b";
  label: string;
  value: string | null;
  options: readonly string[];
  color: string;
  lang: Lang;
  onChange: (id: string | null) => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [q, setQ] = useState(value ?? "");
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setQ(value ?? "");
  }, [value]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = needle ? options.filter((id) => id.toLowerCase().includes(needle)) : options;
    return list.slice(0, 80);
  }, [options, q]);

  return (
    <Field label={label}>
      <div className="wb-inspect__combo" ref={rootRef} data-surface="compare-picker" data-slot={slot}>
        <span className="wb-inspect__dot" style={{ background: color }} />
        <input
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          aria-label={label}
          placeholder={tx(IX.searchPair, lang)}
          value={q}
          onChange={(event) => {
            setQ(event.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              setOpen(false);
              return;
            }
            if (event.key === "Enter") {
              event.preventDefault();
              const hit = filtered[0];
              if (hit) {
                onChange(hit);
                setQ(hit);
                setOpen(false);
              }
            }
          }}
        />
        {value ? (
          <button type="button" className="wb-inspect__x" aria-label={tx(IX.clear, lang)} onClick={() => onChange(null)}>
            <Icon name="x" size={12} />
          </button>
        ) : null}
        {open ? (
          <ul className="wb-inspect__list" role="listbox">
            {filtered.length ? (
              filtered.map((id) => (
                <li key={id}>
                  <button
                    type="button"
                    className="wb-inspect__opt"
                    role="option"
                    aria-selected={id === value}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                      onChange(id);
                      setQ(id);
                      setOpen(false);
                    }}
                  >
                    {id}
                  </button>
                </li>
              ))
            ) : (
              <li className="wb-inspect__hint" style={{ padding: "8px" }}>
                {tx(IX.noneFiltered, lang)}
              </li>
            )}
          </ul>
        ) : null}
      </div>
    </Field>
  );
}

export function ComparePanel({
  options,
  a,
  b,
  observedA,
  observedB,
  columnIds,
  usingGbz,
  lang,
  onChangeA,
  onChangeB,
  onSwap,
  onClear,
  onJumpCol,
}: {
  options: readonly string[];
  a: string | null;
  b: string | null;
  observedA?: string;
  observedB?: string;
  columnIds?: readonly string[];
  usingGbz?: boolean;
  lang: Lang;
  onChangeA?: (id: string | null) => void;
  onChangeB?: (id: string | null) => void;
  onSwap?: () => void;
  onClear?: () => void;
  onJumpCol: (bubble: string) => void;
}) {
  const stats = useMemo(
    () => compareObserved(observedA ?? "", observedB ?? "", columnIds ?? []),
    [observedA, observedB, columnIds],
  );
  const hasPair = Boolean(a && b);
  const hasCalls = Boolean((observedA ?? "").length && (observedB ?? "").length);

  return (
    <>
      <div className="wb-inspect__card">
        <HapCombobox
          slot="a"
          label={tx(IX.pickerA, lang)}
          value={a}
          options={options}
          color={HAP_COLORS[0]}
          lang={lang}
          onChange={(id) => onChangeA?.(id)}
        />
        <HapCombobox
          slot="b"
          label={tx(IX.pickerB, lang)}
          value={b}
          options={options}
          color={HAP_COLORS[1]}
          lang={lang}
          onChange={(id) => onChangeB?.(id)}
        />
        <div className="wb-inspect__chips">
          {a ? (
            <Chip variant="pair-a" color={HAP_COLORS[0]} onRemove={() => onChangeA?.(null)}>
              {a}
            </Chip>
          ) : null}
          {b ? (
            <Chip variant="pair-b" color={HAP_COLORS[1]} onRemove={() => onChangeB?.(null)}>
              {b}
            </Chip>
          ) : null}
        </div>
        <div className="wb-inspect__actions">
          <button type="button" className="wb-inspect__btn" disabled={!a && !b} onClick={() => onSwap?.()}>
            <Icon name="swap" size={14} />
            {tx(IX.swap, lang)}
          </button>
          <button type="button" className="wb-inspect__btn" disabled={!a && !b} onClick={() => onClear?.()}>
            {tx(IX.clear, lang)}
          </button>
        </div>
      </div>

      {hasPair ? (
        <p className="wb-inspect__compare-banner">
          {lang === "zh" ? "正在对照" : "Comparing"}{" "}
          <b>{a}</b>
          {" vs "}
          <b>{b}</b>
          {hasCalls
            ? lang === "zh"
              ? ` · ${stats.differing} 列不同`
              : ` · ${stats.differing} columns differ`
            : ""}
        </p>
      ) : null}
      {!hasPair ? (
        <EmptyState icon="swap" title={tx(usingGbz ? IX.pickPairGbz : IX.pickPair, lang)} />
      ) : !hasCalls ? (
        <p className="wb-inspect__hint">{tx(IX.noCalls, lang)}</p>
      ) : (
        <>
          <div className="wb-inspect__stats" data-surface="compare-stats">
            <div className="wb-inspect__stat">
              <span className="wb-inspect__k">{tx(IX.columns, lang)}</span>
              <b>{stats.columns}</b>
            </div>
            <div className="wb-inspect__stat">
              <span className="wb-inspect__k">{tx(IX.identical, lang)}</span>
              <b>{stats.identical}</b>
            </div>
            <div className="wb-inspect__stat">
              <span className="wb-inspect__k">{tx(IX.differing, lang)}</span>
              <b>{stats.differing}</b>
            </div>
            <div className="wb-inspect__stat">
              <span className="wb-inspect__k">{tx(IX.missingEither, lang)}</span>
              <b>{stats.missing}</b>
            </div>
            <div className="wb-inspect__stat">
              <span className="wb-inspect__k">{tx(IX.identity, lang)}</span>
              <b>{stats.identity == null ? "—" : `${acc(stats.identity * 100, 1)}%`}</b>
            </div>
          </div>
          {stats.mismatches.length ? (
            <div className="wb-inspect__card">
              <p className="wb-inspect__k">{tx(IX.mismatches, lang)}</p>
              <ul className="wb-inspect__mismatch">
                {stats.mismatches.slice(0, 80).map((row) => (
                  <li key={`${row.bubble}-${row.col}`}>
                    <button type="button" data-surface="compare-mismatch" onClick={() => onJumpCol(row.bubble)}>
                      <span>{row.bubble}</span>
                      <span>
                        <span className="wb-inspect__dot" style={{ background: HAP_COLORS[0], display: "inline-block", marginRight: 6 }} />
                        {row.a}
                      </span>
                      <span>
                        <span className="wb-inspect__dot" style={{ background: HAP_COLORS[1], display: "inline-block", marginRight: 6 }} />
                        {row.b}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="wb-inspect__hint">{tx(IX.noDiff, lang)}</p>
          )}
        </>
      )}
    </>
  );
}
