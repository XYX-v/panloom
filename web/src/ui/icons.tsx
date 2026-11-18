export function IconSearch() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className="ico">
      <circle cx="7" cy="7" r="4" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <path d="M10.3 10.3 L13.2 13.2" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

export function IconSun() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className="ico">
      <circle cx="8" cy="8" r="2.4" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <path d="M8 1.6v1.6M8 12.8V14.4M1.6 8h1.6M12.8 8H14.4M3.3 3.3l1.1 1.1M11.6 11.6l1.1 1.1M12.7 3.3l-1.1 1.1M4.4 11.6l-1.1 1.1" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

export function IconMoon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className="ico">
      <path d="M10 2.3a5 5 0 1 0 3.6 8.4A5.6 5.6 0 0 1 10 2.3z" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
    </svg>
  );
}

export function IconGrip() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className="ico">
      <path fill="currentColor" d="M5 3h1.6v1.6H5zm4.4 0H11v1.6H9.4zM5 7.2h1.6v1.6H5zm4.4 0H11v1.6H9.4zM5 11.4h1.6V13H5zm4.4 0H11V13H9.4z" />
    </svg>
  );
}

export function IconStar({ filled }: { filled: boolean }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className="ico">
      <path
        d="M8 2.2 9.6 5.7l3.8.4-2.8 2.6.8 3.8L8 10.6 4.6 12.5l.8-3.8L2.6 6.1l3.8-.4z"
        fill={filled ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function IconMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="mark">
      <path d="M5 3.5v17M9 3.5v17M13 3.5v17M17 3.5v17M21 3.5v17" fill="none" stroke="currentColor" strokeWidth="1.2" />
      <path d="M2 12h20" fill="none" stroke="var(--weft-canvas)" strokeWidth="2" />
    </svg>
  );
}
