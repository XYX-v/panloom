import { viewModel } from "../model/logic";
import { t, type MessageKey } from "../model/messages";
import { useWorkspace } from "../state/store";

export function useUi() {
  const state = useWorkspace();
  return {
    state,
    vm: viewModel(state),
    tr: (key: MessageKey, vars?: Record<string, string>) => t(state.locale, key, vars),
    dispatch: state.dispatch,
  };
}
