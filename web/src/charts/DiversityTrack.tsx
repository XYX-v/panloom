import { useEffect, useRef } from "react";

export interface ColumnStat {
  id: string;
  entropy: number;
  missing: number;
}

export function DiversityTrack({
  columns,
  selected,
  onSelect,
  onHover,
  lang,
}: {
  columns: readonly ColumnStat[];
  selected?: string | null;
  onSelect: (id: string | null) => void;
  onHover?: (id: string | null) => void;
  lang: "zh" | "en";
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hover = useRef(-1);

  useEffect(() => {
    const canvas = canvasRef.current;
    const parent = canvas?.parentElement;
    if (!canvas || !parent) return;
    const draw = () => {
      const width = parent.clientWidth;
      const height = parent.clientHeight;
      if (width < 2 || height < 2) return;
      const dpr = window.devicePixelRatio || 1;
      const pxW = Math.round(width * dpr);
      const pxH = Math.round(height * dpr);
      if (canvas.width !== pxW || canvas.height !== pxH) {
        canvas.width = pxW;
        canvas.height = pxH;
      }
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      if (!columns.length) return;
      const style = getComputedStyle(canvas);
      const navy = style.getPropertyValue("--navy").trim() || "#1d3f66";
      const gold = style.getPropertyValue("--gold").trim() || "#e5a50a";
      let maxH = 1e-6;
      for (const col of columns) if (col.entropy > maxH) maxH = col.entropy;
      const slot = width / columns.length;
      const gap = columns.length > 240 ? 0 : 1;
      const pad = 2;
      for (let i = 0; i < columns.length; i += 1) {
        const col = columns[i];
        if (!col) continue;
        const h = Math.max(3, ((col.entropy / maxH) * (height - pad * 2)));
        ctx.globalAlpha = 0.35 + 0.65 * (1 - col.missing);
        ctx.fillStyle = col.id === selected ? gold : navy;
        ctx.fillRect(i * slot, height - pad - h, Math.max(slot - gap, 0.4), h);
      }
      ctx.globalAlpha = 1;
    };
    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(parent);
    return () => observer.disconnect();
  }, [columns, selected]);

  function indexAt(clientX: number, target: HTMLCanvasElement): number {
    if (!columns.length) return -1;
    const rect = target.getBoundingClientRect();
    if (rect.width <= 0) return -1;
    const index = Math.floor(((clientX - rect.left) / rect.width) * columns.length);
    return index >= 0 && index < columns.length ? index : -1;
  }

  return (
    <div className="div-track" data-surface="div-track" data-n={String(columns.length)}>
      <canvas
        ref={canvasRef}
        aria-label={lang === "zh" ? "多样性轨道" : "Diversity track"}
        onPointerLeave={() => {
          hover.current = -1;
          onHover?.(null);
        }}
        onPointerMove={(event) => {
          const index = indexAt(event.clientX, event.currentTarget);
          if (index === hover.current) return;
          hover.current = index;
          onHover?.(index < 0 ? null : (columns[index]?.id ?? null));
        }}
        onClick={(event) => {
          const index = indexAt(event.clientX, event.currentTarget);
          const id = index < 0 ? null : (columns[index]?.id ?? null);
          if (!id) return;
          onSelect(id === selected ? null : id);
        }}
      />
    </div>
  );
}
