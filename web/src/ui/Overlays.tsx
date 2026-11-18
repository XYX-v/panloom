import { useEffect, useMemo, useRef, useState } from "react";
import { SOURCES } from "../model/catalog";
import { SHORTCUTS, buildCommands, filterCommands, type Command } from "../model/logic";
import type { MessageKey } from "../model/messages";
import { downloadSession } from "./sessionFile";
import { useUi } from "./useUi";

const sourceKey: Record<string, MessageKey> = {
  hprc: "source.hprc",
  sv: "source.sv",
  wave: "source.wave",
  gencode: "source.gencode",
};

export function Overlays() {
  const { state } = useUi();
  return (
    <>
      {state.demoOn ? <DemoBanner /> : null}
      {!state.guideDismissed && !state.paletteOpen && !state.aboutOpen && !state.helpOpen ? <GuideDialog /> : null}
      {state.paletteOpen ? <CommandPalette /> : null}
      {state.aboutOpen ? <AboutDialog /> : null}
      {state.helpOpen ? <HelpDialog /> : null}
    </>
  );
}

function DemoBanner() {
  const { tr, dispatch } = useUi();
  return (
    <div className="demo-banner" role="status">
      <span>{tr("demoPlaying")}</span>
      <button type="button" className="btn" onClick={() => dispatch({ type: "stopDemo" })}>
        {tr("demoStop")}
      </button>
    </div>
  );
}

function GuideDialog() {
  const { tr, dispatch } = useUi();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector("button")?.focus();
  }, []);
  return (
    <div className="backdrop" onMouseDown={() => dispatch({ type: "dismissGuide" })}>
      <div
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="guide-title"
        ref={ref}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <h2 id="guide-title">{tr("guideTitle")}</h2>
        <p>{tr("guideBody")}</p>
        <button type="button" className="btn-weft" onClick={() => dispatch({ type: "dismissGuide" })}>
          {tr("guideSkip")}
        </button>
      </div>
    </div>
  );
}

function CommandPalette() {
  const { state, tr, dispatch } = useUi();
  const commands = useMemo(() => buildCommands(), []);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const shown = filterCommands(commands, state.locale, query);
  useEffect(() => {
    inputRef.current?.focus();
  }, []);
  useEffect(() => {
    setActive(0);
  }, [query]);

  function pick(command: Command) {
    if (command.kind === "download") {
      downloadSession(state);
      dispatch({ type: "closeMenus" });
      return;
    }
    if (command.kind === "import") {
      document.getElementById("session-file")?.click();
      dispatch({ type: "closeMenus" });
      return;
    }
    if (command.kind === "focus-search") {
      dispatch({ type: "closeMenus" });
      document.getElementById("region-search")?.focus();
      return;
    }
    dispatch(command.action);
    if (command.action.type !== "openAbout" && command.action.type !== "openHelp") {
      dispatch({ type: "closePalette" });
    }
  }

  return (
    <div className="backdrop" onMouseDown={() => dispatch({ type: "closeMenus" })}>
      <div
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-label={tr("openPalette")}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <input
          ref={inputRef}
          className="palette-input"
          value={query}
          placeholder={tr("palettePlaceholder")}
          aria-label={tr("palettePlaceholder")}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setActive((index) => Math.min(index + 1, Math.max(shown.length - 1, 0)));
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              setActive((index) => Math.max(index - 1, 0));
            } else if (event.key === "Enter" && shown[active]) {
              event.preventDefault();
              pick(shown[active]);
            }
          }}
        />
        {shown.length === 0 ? <p>{tr("paletteEmpty")}</p> : (
          <ul className="palette-list">
            {shown.map((command, index) => (
              <li key={command.id}>
                <button type="button" aria-selected={index === active} onMouseEnter={() => setActive(index)} onClick={() => pick(command)}>
                  {tr(command.labelKey, command.vars)}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function AboutDialog() {
  const { tr, dispatch } = useUi();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector("button")?.focus();
  }, []);
  return (
    <div className="backdrop" onMouseDown={() => dispatch({ type: "closeMenus" })}>
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="about-title" ref={ref} onMouseDown={(event) => event.stopPropagation()}>
        <h2 id="about-title">{tr("aboutTitle")}</h2>
        <p>{tr("aboutM0")}</p>
        <p>{tr("aboutNoNumbers")}</p>
        <p>{tr("aboutWave")}</p>
        <p>{tr("aboutTools")}</p>
        <ul className="sources">
          {SOURCES.map((source) => (
            <li key={source.id}>
              <a href={source.url} target="_blank" rel="noreferrer">{tr(sourceKey[source.id])}</a>
            </li>
          ))}
        </ul>
        <p>{tr("disclaimer")}</p>
        <button type="button" className="btn" onClick={() => dispatch({ type: "closeMenus" })}>{tr("close")}</button>
      </div>
    </div>
  );
}

function HelpDialog() {
  const { tr, dispatch } = useUi();
  return (
    <div className="backdrop" onMouseDown={() => dispatch({ type: "closeMenus" })}>
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="help-title" onMouseDown={(event) => event.stopPropagation()}>
        <h2 id="help-title">{tr("helpTitle")}</h2>
        <table className="keys">
          <tbody>
            {SHORTCUTS.map((shortcut) => (
              <tr key={shortcut.keys}>
                <th scope="row"><kbd>{shortcut.keys}</kbd></th>
                <td>{tr(shortcut.labelKey)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <button type="button" className="btn" onClick={() => dispatch({ type: "closeMenus" })}>{tr("close")}</button>
      </div>
    </div>
  );
}
