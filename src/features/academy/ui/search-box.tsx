"use client";

import { useEffect, useState } from "react";

import { Field, Input } from "@/shared/ui/input";

/** Yozish to'xtagach URL ga yoziladi — har harfda so'rov ketmasin. */
const SEARCH_DEBOUNCE_MS = 400;

type SearchBoxProps = {
  id: string;
  label: string;
  value: string;
  onCommit: (next: string) => void;
  placeholder?: string;
  className?: string;
};

/** Qidiruv maydoni: yozilayotgan qiymat o'zida, URL ga kechikib; URL o'zgarsa — maydon ham. */
export const SearchBox = ({ id, label, value, onCommit, placeholder, className }: SearchBoxProps) => {
  const [draft, setDraft] = useState(value);
  const [synced, setSynced] = useState(value);
  if (synced !== value) {
    // URL dan kelgan o'zgarish (tozalash, orqaga) — maydon unga ergashadi
    setSynced(value);
    setDraft(value);
  }

  useEffect(() => {
    const next = draft.trim();
    if (next === value) return;
    const timer = setTimeout(() => onCommit(next), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [draft, onCommit, value]);

  return (
    <Field id={id} label={label} className={className}>
      <Input
        id={id}
        type="search"
        value={draft}
        placeholder={placeholder}
        onChange={(event) => setDraft(event.target.value)}
      />
    </Field>
  );
};
