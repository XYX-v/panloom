import { copyText } from "../../data/export";
import type { Lang } from "../../content/copy";
import type { IconName } from "../ui";
import { EmptyState, Icon, toast, useBenchUi, type Bookmark } from "../ui";
import { IX, tx } from "./copy";

const KIND_ICON: Record<Bookmark["kind"], IconName> = {
  node: "target",
  hap: "dna",
  gene: "flag",
  col: "grid",
};

export function BookmarksPanel({
  lang,
  onJumpNode,
  onJumpHap,
  onJumpGene,
  onJumpCol,
}: {
  lang: Lang;
  onJumpNode: (id: string) => void;
  onJumpHap?: (id: string) => void;
  onJumpGene?: (symbol: string) => void;
  onJumpCol: (id: string) => void;
}) {
  const marks = useBenchUi((s) => s.marks);
  const removeMark = useBenchUi((s) => s.removeMark);

  function jump(mark: Bookmark) {
    if (mark.kind === "node") onJumpNode(mark.id);
    else if (mark.kind === "hap") onJumpHap?.(mark.id);
    else if (mark.kind === "gene") onJumpGene?.(mark.id);
    else onJumpCol(mark.id);
  }

  async function exportList() {
    const text = marks.map((mark) => `${mark.kind}\t${mark.label}\t${mark.id}`).join("\n");
    const ok = await copyText(text || "");
    toast(ok ? tx(IX.copied, lang) : tx(IX.copyFail, lang), ok ? "ok" : "warn");
  }

  if (!marks.length) {
    return <EmptyState icon="bookmark" title={tx(IX.marksEmpty, lang)} />;
  }

  return (
    <>
      <div className="wb-inspect__actions">
        <button type="button" className="wb-inspect__btn" onClick={() => void exportList()}>
          <Icon name="copy" size={14} />
          {tx(IX.copyMarks, lang)}
        </button>
      </div>
      <div className="wb-inspect__card" data-surface="inspector-marks">
        {marks.map((mark) => (
          <div key={`${mark.kind}:${mark.id}`} className="wb-inspect__mark">
            <button type="button" className="wb-inspect__listbtn" onClick={() => jump(mark)}>
              <Icon name={KIND_ICON[mark.kind]} size={14} />
              <span>
                {mark.label}
                <span className="wb-inspect__meta"> · {mark.kind}</span>
              </span>
            </button>
            <button
              type="button"
              className="wb-inspect__x"
              aria-label={tx(IX.remove, lang)}
              onClick={() => removeMark(mark.kind, mark.id)}
            >
              <Icon name="x" size={12} />
            </button>
          </div>
        ))}
      </div>
    </>
  );
}
