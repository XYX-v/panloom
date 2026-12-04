interface Props {
  bubbles: string[];
  selected: string | null;
  onSelect: (id: string | null) => void;
  onHover?: (id: string | null) => void;
  lang: "zh" | "en";
}

export function BubbleTrack({ bubbles, selected, onSelect, onHover, lang }: Props) {
  if (!bubbles.length) return null;
  return (
    <div
      className="bubble-track"
      data-surface="bubble-track"
      role="list"
      aria-label={lang === "zh" ? "气泡轨道" : "Bubble track"}
      onMouseLeave={() => onHover?.(null)}
    >
      {bubbles.map((id, index) => (
        <button
          key={id}
          type="button"
          role="listitem"
          className={id === selected ? "bubble-track__item is-on" : "bubble-track__item"}
          data-surface="track-bubble"
          data-bubble={id}
          title={id}
          aria-pressed={id === selected}
          onMouseEnter={() => onHover?.(id)}
          onClick={() => onSelect(id === selected ? null : id)}
        >
          <span className="bubble-track__mark" aria-hidden="true" />
          {index + 1}
        </button>
      ))}
    </div>
  );
}
