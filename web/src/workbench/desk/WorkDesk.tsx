import { useEffect, useLayoutEffect, useRef, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { useJson } from "../../data/useJson";
import { isDecisionRegion } from "../types";
import "../../styles/desk.css";
import type { DeskData, DeskLang, DeskTab, GenesDoc, PanelDoc, SitesDoc, SummaryDoc } from "./data";
import { SampleTab } from "./SampleTab";
import { SitesTab } from "./SitesTab";

export interface WorkDeskProps {
  lang: DeskLang;
  region: string;
  tab: DeskTab;
  onTab: (tab: DeskTab) => void;
  onClose: () => void;
  /** siteIndex is 0-based (the matrix column label is siteIndex + 1). The parent closes the desk. */
  onLocate: (siteIndex: number, hap?: string) => void;
}

const TABS: DeskTab[] = ["sites", "sample"];
const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

function DeskBody({ lang, region, tab, onLocate }: Pick<WorkDeskProps, "lang" | "region" | "tab" | "onLocate">) {
  const zh = lang === "zh";
  const on = isDecisionRegion(region);
  const base = `decision/${region}/${region}`;
  const sites = useJson<SitesDoc>(on ? `regions/${region}.sites.json` : "", true);
  const summary = useJson<SummaryDoc>(on ? `${base}.summary.json` : "", true);
  const panel = useJson<PanelDoc>(on ? `${base}.typing_panel.json` : "", true);
  const genes = useJson<GenesDoc>(on ? `${base}.genes.json` : "", true);
  const files = [sites, summary, panel, genes];

  let message: string | null = null;
  const error = files.find((f) => f.error)?.error;
  if (!on) {
    message = zh
      ? "这个区段没有位点清单和补全用的数据。请换到 C4、MHC-II、AMY1、LPA、KIR 或 CFH。"
      : "This region has no data for site lists or imputation. Switch to C4, MHC-II, AMY1, LPA, KIR or CFH.";
  } else if (error) {
    message = zh ? `数据读取失败：${error}。关掉后重新打开可以再试。` : `Could not load data: ${error}. Close and reopen to retry.`;
  } else if (files.some((f) => f.loading)) {
    message = zh ? "正在读取本区段数据（大区段需要几秒）…" : "Loading region data (large regions take a few seconds)…";
  } else if (!sites.data || !summary.data || !panel.data || !genes.data) {
    message = zh ? "这个区段的数据不完整，无法显示。" : "Data for this region is incomplete.";
  } else if (sites.data.sites.length !== summary.data.sites.length) {
    message = zh ? "位点数据和决策数据的位点数不一致，为避免给出错位结果，这里不显示。" : "Site and decision files disagree on the number of sites; nothing is shown to avoid misaligned results.";
  }

  const data: DeskData | null =
    message == null ? { region, sites: sites.data!, summary: summary.data!, panel: panel.data!, genes: genes.data! } : null;

  return (
    <>
      {TABS.map((id) => (
        <div key={id} role="tabpanel" id={`desk-panel-${id}`} aria-labelledby={`desk-tab-${id}`} hidden={tab !== id}>
          {!data ? (
            <p className="desk-empty" role="status">
              {message}
            </p>
          ) : id === "sites" ? (
            <SitesTab lang={lang} data={data} onLocate={onLocate} />
          ) : (
            <SampleTab lang={lang} data={data} onLocate={onLocate} />
          )}
        </div>
      ))}
    </>
  );
}

export function WorkDesk({ lang, region, tab, onTab, onClose, onLocate }: WorkDeskProps) {
  const zh = lang === "zh";
  const dialogRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  // Focus moves in on open and goes back to where it was on close.
  useLayoutEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const dialog = dialogRef.current;
    dialog?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = overflow;
      const now = document.activeElement;
      if (previous?.isConnected && (!now || now === document.body || dialog?.contains(now))) previous.focus();
    };
  }, []);

  // Keys pressed while focus has fallen outside the dialog (a focused control was removed).
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const dialog = dialogRef.current;
      if (!dialog || dialog.contains(event.target as Node)) return;
      if (event.key === "Escape") closeRef.current();
      else if (event.key === "Tab") dialog.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  useEffect(() => {
    bodyRef.current?.scrollTo({ top: 0 });
  }, [tab, region]);

  const onKeyDown = (event: ReactKeyboardEvent) => {
    // Keep workbench shortcuts from firing behind the dialog.
    event.stopPropagation();
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key !== "Tab") return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    const list = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.getClientRects().length > 0 && el.tabIndex >= 0);
    if (!list.length) return;
    const first = list[0]!;
    const last = list[list.length - 1]!;
    const active = document.activeElement;
    if (event.shiftKey && (active === first || active === dialog)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const onTabKey = (event: ReactKeyboardEvent) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const next = tab === "sites" ? "sample" : "sites";
    onTab(next);
    dialogRef.current?.querySelector<HTMLElement>(`#desk-tab-${next}`)?.focus();
  };

  const label: Record<DeskTab, string> = { sites: zh ? "位点清单" : "Site list", sample: zh ? "补全我的样本" : "Impute my sample" };

  return createPortal(
    <div className="desk-root" onKeyDown={onKeyDown}>
      <div className="desk-scrim" onClick={onClose} aria-hidden="true" />
      <div className="desk" role="dialog" aria-modal="true" aria-labelledby="desk-title" ref={dialogRef} tabIndex={-1}>
        <header className="desk-head">
          <div className="desk-head__row">
            <h2 id="desk-title">
              {label[tab]} · {region.toUpperCase()}
            </h2>
            <button type="button" className="desk-btn" onClick={onClose}>
              {zh ? "关闭（Esc）" : "Close (Esc)"}
            </button>
          </div>
          <div className="desk-tabs" role="tablist" aria-label={zh ? "功能" : "Sections"}>
            {TABS.map((id) => (
              <button
                key={id}
                type="button"
                role="tab"
                id={`desk-tab-${id}`}
                aria-controls={`desk-panel-${id}`}
                aria-selected={tab === id}
                tabIndex={tab === id ? 0 : -1}
                onClick={() => onTab(id)}
                onKeyDown={onTabKey}
              >
                {label[id]}
              </button>
            ))}
          </div>
        </header>
        <div className="desk-body" ref={bodyRef}>
          <DeskBody key={region} lang={lang} region={region} tab={tab} onLocate={onLocate} />
        </div>
      </div>
    </div>,
    document.body,
  );
}

export default WorkDesk;
