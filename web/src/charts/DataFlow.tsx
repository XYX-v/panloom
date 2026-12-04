interface Props {
  lang: "zh" | "en";
}

export function DataFlow({ lang }: Props) {
  const steps =
    lang === "zh"
      ? [
          { id: "M0", title: "建图", body: "组装体进入同一张图。坐标是参考上的 SO。" },
          { id: "M1", title: "盲区", body: "哪些位点图覆盖不到。分数必须过审计才部署。" },
          { id: "M2", title: "补全", body: "挡住一段等位，用邻近单倍型补回来。" },
        ]
      : [
          { id: "M0", title: "Build", body: "Assemblies enter one graph. Coordinates are reference SO." },
          { id: "M1", title: "Blind spots", body: "Where the graph cannot cover. Scores deploy only after audit." },
          { id: "M2", title: "Impute", body: "Mask a stretch of alleles and fill it from nearby haplotypes." },
        ];

  return (
    <ol className="flow">
      {steps.map((step) => (
        <li key={step.id}>
          <span className="mono">{step.id}</span>
          <strong>{step.title}</strong>
          <p>{step.body}</p>
        </li>
      ))}
    </ol>
  );
}
