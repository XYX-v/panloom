import { create } from "zustand";
import {
  STORAGE_KEY,
  hydrateState,
  initialState,
  pickPersistable,
  reduce,
  type Action,
  type State,
} from "../model/logic";

export type Store = State & { dispatch: (action: Action) => void };

function loadInitial(): State {
  let state = initialState();
  if (typeof localStorage === "undefined") return state;
  let persisted = false;
  try {
    const text = localStorage.getItem(STORAGE_KEY);
    if (text) {
      persisted = true;
      state = hydrateState(state, JSON.parse(text) as unknown);
    }
  } catch {
    persisted = false;
  }
  if (!persisted && typeof window !== "undefined") {
    state = reduce(state, { type: "fit", width: window.innerWidth, height: window.innerHeight });
  }
  if (typeof location !== "undefined" && location.search) {
    state = reduce(state, { type: "applySearch", search: location.search });
  }
  return state;
}

function strip(store: Store): State {
  const { dispatch, ...state } = store;
  void dispatch;
  return state;
}

export const useWorkspace = create<Store>((set) => ({
  ...loadInitial(),
  dispatch: (action) => {
    const stamped = { ...action, at: new Date().toISOString() } as Action;
    set((store) => ({ ...reduce(strip(store), stamped), dispatch: store.dispatch }));
  },
}));

useWorkspace.subscribe((store) => {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(pickPersistable(strip(store))));
  } catch {
    /* The workspace still runs if the browser refuses storage. */
  }
});
