import { createContext, useContext } from "react";
import type { Bilingual, Lang } from "../content/chapters";

interface I18nValue {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: (text: Bilingual) => string;
}

export const I18nContext = createContext<I18nValue | null>(null);

export function useI18n(): I18nValue {
  const value = useContext(I18nContext);
  if (!value) throw new Error("useI18n outside provider");
  return value;
}
