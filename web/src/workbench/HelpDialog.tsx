import type { Lang } from "../content/copy";
import { BENCH } from "../content/copy";
import { HELP } from "./constants";

type TFn = (text: Record<Lang, string>) => string;

export function HelpDialog({ lang, t, onClose }: { lang: Lang; t: TFn; onClose: () => void }) {
  return (
    <div className="help" data-surface="help" role="dialog" aria-label={t(BENCH.help)}>
      <div className="help__panel">
        <h2>{t(BENCH.help)}</h2>
        <dl>
          {HELP.map((item) => (
            <div key={item.key}>
              <dt className="mono">{item.key}</dt>
              <dd>{lang === "zh" ? item.zh : item.en}</dd>
            </div>
          ))}
        </dl>
        <button type="button" className="btn" onClick={onClose}>
          {lang === "zh" ? "关闭" : "Close"}
        </button>
      </div>
    </div>
  );
}
