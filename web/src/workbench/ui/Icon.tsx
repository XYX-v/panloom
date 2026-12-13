import type { ReactNode, SVGProps } from "react";

export type IconName =
  | "database"
  | "layers"
  | "dna"
  | "model"
  | "shield"
  | "download"
  | "flag"
  | "search"
  | "play"
  | "pause"
  | "share"
  | "link"
  | "copy"
  | "check"
  | "x"
  | "chevron-down"
  | "chevron-right"
  | "chevron-up"
  | "plus"
  | "minus"
  | "fit"
  | "target"
  | "swap"
  | "bookmark"
  | "bookmark-fill"
  | "help"
  | "settings"
  | "sun"
  | "moon"
  | "globe"
  | "panel-left"
  | "panel-right"
  | "panel-bottom"
  | "maximize"
  | "restore"
  | "filter"
  | "sort"
  | "cluster"
  | "eye"
  | "eye-off"
  | "info"
  | "warn"
  | "undo"
  | "grid"
  | "list"
  | "drag"
  | "more";

const svgProps: SVGProps<SVGSVGElement> = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.5,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
  focusable: "false",
};

function glyph(name: IconName): ReactNode {
  switch (name) {
    case "database":
      return (
        <>
          <ellipse cx="12" cy="5" rx="9" ry="3" />
          <path d="M3 5v14c0 1.66 4.03 3 9 3s9-1.34 9-3V5" />
          <path d="M3 12c0 1.66 4.03 3 9 3s9-1.34 9-3" />
        </>
      );
    case "layers":
      return (
        <>
          <path d="M12 3 3 8l9 5 9-5-9-5Z" />
          <path d="M3 12.5 12 17.5 21 12.5" />
          <path d="M3 17 12 22l9-5" />
        </>
      );
    case "dna":
      return (
        <>
          <path d="M6 3c4 4 8 4 12 0" />
          <path d="M6 21c4-4 8-4 12 0" />
          <path d="M7 8c3.2 2.4 6.8 2.4 10 0" />
          <path d="M7 16c3.2-2.4 6.8-2.4 10 0" />
          <path d="M8 7.5 9.5 16.5" />
          <path d="M16 7.5 14.5 16.5" />
        </>
      );
    case "model":
      return (
        <>
          <path d="M12 3 21 8.2 12 13.4 3 8.2 12 3Z" />
          <path d="M3 8.2V15.8L12 21V13.4" />
          <path d="M21 8.2V15.8L12 21" />
        </>
      );
    case "shield":
      return <path d="M12 3 20 6.5v5.2c0 4.6-3.2 8.2-8 9.3-4.8-1.1-8-4.7-8-9.3V6.5L12 3Z" />;
    case "download":
      return (
        <>
          <path d="M12 4v11" />
          <path d="m7 11 5 5 5-5" />
          <path d="M5 20h14" />
        </>
      );
    case "flag":
      return (
        <>
          <path d="M5 21V4" />
          <path d="M5 4h12l-2.2 3.8L17 11.5H5" />
        </>
      );
    case "search":
      return (
        <>
          <circle cx="11" cy="11" r="6.5" />
          <path d="m16.5 16.5 4 4" />
        </>
      );
    case "play":
      return <path d="M7 5.2v13.6L19 12 7 5.2Z" />;
    case "pause":
      return (
        <>
          <path d="M7 5h3.2v14H7z" />
          <path d="M13.8 5H17v14h-3.2z" />
        </>
      );
    case "share":
      return (
        <>
          <circle cx="18" cy="5.5" r="2.5" />
          <circle cx="6" cy="12" r="2.5" />
          <circle cx="18" cy="18.5" r="2.5" />
          <path d="m8.2 10.7 7.6-3.4" />
          <path d="m8.2 13.3 7.6 3.4" />
        </>
      );
    case "link":
      return (
        <>
          <path d="M9.5 14.5a4.2 4.2 0 0 0 6 0l2-2a4.2 4.2 0 1 0-6-6l-1.1 1.1" />
          <path d="M14.5 9.5a4.2 4.2 0 0 0-6 0l-2 2a4.2 4.2 0 1 0 6 6l1.1-1.1" />
        </>
      );
    case "copy":
      return (
        <>
          <rect x="8.5" y="8.5" width="11" height="11" rx="1.8" />
          <path d="M6 15.5V6.8A1.8 1.8 0 0 1 7.8 5h8.7" />
        </>
      );
    case "check":
      return <path d="m5 12.5 5 5 9-11" />;
    case "x":
      return (
        <>
          <path d="M6 6l12 12" />
          <path d="M18 6 6 18" />
        </>
      );
    case "chevron-down":
      return <path d="m6 9 6 6 6-6" />;
    case "chevron-right":
      return <path d="m9 6 6 6-6 6" />;
    case "chevron-up":
      return <path d="m6 15 6-6 6 6" />;
    case "plus":
      return (
        <>
          <path d="M12 5v14" />
          <path d="M5 12h14" />
        </>
      );
    case "minus":
      return <path d="M5 12h14" />;
    case "fit":
      return (
        <>
          <path d="M9 4v5H4" />
          <path d="M15 4v5h5" />
          <path d="M9 20v-5H4" />
          <path d="M15 20v-5h5" />
        </>
      );
    case "target":
      return (
        <>
          <circle cx="12" cy="12" r="8" />
          <circle cx="12" cy="12" r="3" />
          <path d="M12 2v3" />
          <path d="M12 19v3" />
          <path d="M2 12h3" />
          <path d="M19 12h3" />
        </>
      );
    case "swap":
      return (
        <>
          <path d="M16 4h6" />
          <path d="m18.5 1.5 3.5 2.5-3.5 2.5" />
          <path d="M22 7.5H9" />
          <path d="M8 20H2" />
          <path d="M5.5 22.5 2 20l3.5-2.5" />
          <path d="M2 16.5h13" />
        </>
      );
    case "bookmark":
      return <path d="M7 4.5h10v15.2l-5-3.2-5 3.2V4.5Z" />;
    case "bookmark-fill":
      return <path fill="currentColor" stroke="none" d="M7 4.5h10v15.2l-5-3.2-5 3.2V4.5Z" />;
    case "help":
      return (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M9.4 9.4a2.6 2.6 0 1 1 4.3 2c-.8.6-1.3 1.1-1.3 2.2" />
          <path d="M12 16.8v.2" />
        </>
      );
    case "settings":
      return (
        <>
          <circle cx="12" cy="12" r="3" />
          <path d="M12 3.5v2.2M12 18.3v2.2M4.9 6.6l1.6 1.6M17.5 15.8l1.6 1.6M4.9 17.4l1.6-1.6M17.5 8.2l1.6-1.6M3.5 12h2.2M18.3 12h2.2" />
        </>
      );
    case "sun":
      return (
        <>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2.8v2.2M12 19v2.2M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M2.8 12h2.2M19 12h2.2M4.9 19.1l1.6-1.6M17.5 6.5l1.6-1.6" />
        </>
      );
    case "moon":
      return <path d="M20 14.2A7.8 7.8 0 1 1 9.8 4 6.4 6.4 0 0 0 20 14.2Z" />;
    case "globe":
      return (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M3 12h18" />
          <ellipse cx="12" cy="12" rx="4" ry="9" />
        </>
      );
    case "panel-left":
      return (
        <>
          <rect x="3.5" y="4.5" width="17" height="15" rx="1.8" />
          <path d="M9.5 4.5v15" />
        </>
      );
    case "panel-right":
      return (
        <>
          <rect x="3.5" y="4.5" width="17" height="15" rx="1.8" />
          <path d="M14.5 4.5v15" />
        </>
      );
    case "panel-bottom":
      return (
        <>
          <rect x="3.5" y="4.5" width="17" height="15" rx="1.8" />
          <path d="M3.5 14h17" />
        </>
      );
    case "maximize":
      return (
        <>
          <path d="M4 9.5V4h5.5" />
          <path d="M20 9.5V4h-5.5" />
          <path d="M4 14.5V20h5.5" />
          <path d="M20 14.5V20h-5.5" />
        </>
      );
    case "restore":
      return (
        <>
          <rect x="8" y="4.5" width="11.5" height="11.5" rx="1.4" />
          <path d="M6.2 8.8H5A1.5 1.5 0 0 0 3.5 10.3v8.2A1.5 1.5 0 0 0 5 20h8.2a1.5 1.5 0 0 0 1.5-1.5v-1.2" />
        </>
      );
    case "filter":
      return <path d="M4 5h16l-6.2 7.4V19l-3.6 1.6V12.4L4 5Z" />;
    case "sort":
      return (
        <>
          <path d="m8 8 4-4 4 4" />
          <path d="M12 4.5v7" />
          <path d="m16 16-4 4-4-4" />
          <path d="M12 12.5v7" />
        </>
      );
    case "cluster":
      return (
        <>
          <circle cx="8.5" cy="10" r="3.2" />
          <circle cx="15.5" cy="10" r="3.2" />
          <circle cx="12" cy="16.2" r="3.2" />
        </>
      );
    case "eye":
      return (
        <>
          <path d="M2.5 12S6.2 6 12 6s9.5 6 9.5 6-3.7 6-9.5 6S2.5 12 2.5 12Z" />
          <circle cx="12" cy="12" r="2.6" />
        </>
      );
    case "eye-off":
      return (
        <>
          <path d="m4 4 16 16" />
          <path d="M10.6 6.2A9 9 0 0 1 12 6c5.8 0 9.5 6 9.5 6a16 16 0 0 1-3.4 3.8" />
          <path d="M6.6 6.8C4.1 8.5 2.5 12 2.5 12S6.2 18 12 18c1.6 0 3-.3 4.3-.9" />
          <path d="M10.2 10.4A2.6 2.6 0 0 0 13.5 13.7" />
        </>
      );
    case "info":
      return (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 11v6" />
          <path d="M12 7.5v.2" />
        </>
      );
    case "warn":
      return (
        <>
          <path d="M12 4 21.5 20h-19L12 4Z" />
          <path d="M12 10v5" />
          <path d="M12 17.5v.2" />
        </>
      );
    case "undo":
      return (
        <>
          <path d="M4 8h9.2a5.8 5.8 0 1 1 0 11.6H8" />
          <path d="M8 4 4 8l4 4" />
        </>
      );
    case "grid":
      return (
        <>
          <rect x="3.5" y="3.5" width="7" height="7" rx="1" />
          <rect x="13.5" y="3.5" width="7" height="7" rx="1" />
          <rect x="3.5" y="13.5" width="7" height="7" rx="1" />
          <rect x="13.5" y="13.5" width="7" height="7" rx="1" />
        </>
      );
    case "list":
      return (
        <>
          <path d="M9 7h11" />
          <path d="M9 12h11" />
          <path d="M9 17h11" />
          <path d="M5 7h.01" />
          <path d="M5 12h.01" />
          <path d="M5 17h.01" />
        </>
      );
    case "more":
      return (
        <>
          <circle cx="6" cy="12" r="1.35" fill="currentColor" stroke="none" />
          <circle cx="12" cy="12" r="1.35" fill="currentColor" stroke="none" />
          <circle cx="18" cy="12" r="1.35" fill="currentColor" stroke="none" />
        </>
      );
    case "drag":
      return (
        <>
          <circle cx="9" cy="6" r="1.15" fill="currentColor" stroke="none" />
          <circle cx="15" cy="6" r="1.15" fill="currentColor" stroke="none" />
          <circle cx="9" cy="12" r="1.15" fill="currentColor" stroke="none" />
          <circle cx="15" cy="12" r="1.15" fill="currentColor" stroke="none" />
          <circle cx="9" cy="18" r="1.15" fill="currentColor" stroke="none" />
          <circle cx="15" cy="18" r="1.15" fill="currentColor" stroke="none" />
        </>
      );
    default: {
      const never: never = name;
      return never;
    }
  }
}

export function Icon({ name, size = 16 }: { name: IconName; size?: number }) {
  return (
    <svg {...svgProps} width={size} height={size} className="wb-icon">
      {glyph(name)}
    </svg>
  );
}
