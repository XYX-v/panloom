/** "n2" before "n10". One shared collator: localeCompare with options builds one per comparison. */
export const naturalOrder = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" }).compare;
