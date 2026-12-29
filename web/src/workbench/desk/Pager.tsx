import type { ReactNode } from "react";
import { int, type DeskLang } from "./data";

/** Wide tables scroll inside their own box; focusable so the keyboard can scroll them. */
export function TableScroll({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="desk-scroll" role="region" aria-label={label} tabIndex={0}>
      {children}
    </div>
  );
}

export function Pager({ lang, page, pages, onPage }: { lang: DeskLang; page: number; pages: number; onPage: (page: number) => void }) {
  const zh = lang === "zh";
  if (pages <= 1) return null;
  return (
    <div className="desk-pager">
      <button type="button" className="desk-btn" disabled={page <= 0} onClick={() => onPage(0)}>
        {zh ? "首页" : "First"}
      </button>
      <button type="button" className="desk-btn" disabled={page <= 0} onClick={() => onPage(page - 1)}>
        {zh ? "上一页" : "Previous"}
      </button>
      <label className="desk-pager__jump">
        {zh ? "第" : "Page"}
        <input
          type="number"
          min={1}
          max={pages}
          value={page + 1}
          onChange={(event) => {
            const value = Number(event.target.value);
            if (value >= 1 && value <= pages) onPage(Math.floor(value) - 1);
          }}
        />
        {zh ? `页，共 ${int(pages)} 页` : `of ${int(pages)}`}
      </label>
      <button type="button" className="desk-btn" disabled={page >= pages - 1} onClick={() => onPage(page + 1)}>
        {zh ? "下一页" : "Next"}
      </button>
      <button type="button" className="desk-btn" disabled={page >= pages - 1} onClick={() => onPage(pages - 1)}>
        {zh ? "末页" : "Last"}
      </button>
    </div>
  );
}
