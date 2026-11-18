import { sessionDocument, type State } from "../model/logic";

export function downloadSession(state: State) {
  const body = JSON.stringify(sessionDocument(state, new Date().toISOString()), null, 2);
  const blob = new Blob([body], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "session.panloom.json";
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
