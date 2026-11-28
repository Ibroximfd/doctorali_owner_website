"use client";

import { useEffect, useState } from "react";

import { Field, Input } from "@/shared/ui/input";

/** Yozish to'xtagach URL ga yoziladi — har harfda so'rov ketmasin. */
const SEARCH_DEBOUNCE_MS = 400;

/**
 * Matn maydoni: yozilayotgan qiymat o'zida, URL ga kechikib (debounce) yoziladi; URL o'zgarsa
 * (tozalash, orqaga) — maydon ham yangilanadi. Tarix va mahsulot nazorati filtrlari uchun.
 */
export const SearchField = ({
  id,
  label,
  value,
  onCommit,
  placeholder,
  minLength = 1,
  error,
  hint,
  className,
}: {
  id: string;
  label: string;
  value: string | null;
  onCommit: (next: string | null) => void;
  placeholder?: string;
  minLength?: number;
  error?: string | null;
  hint?: string;
  className?: string;
}) => {
  const [draft, setDraft] = useState(value ?? "");
  const [synced, setSynced] = useState(value);
  if (synced !== value) {
    // URL dan kelgan o'zgarish (tozalash, orqaga) — maydon unga ergashadi
    setSynced(value);
    setDraft(value ?? "");
  }

  useEffect(() => {
    const trimmed = draft.trim();
    const next = trimmed.length >= minLength ? trimmed : null;
    if (next === (value ?? null)) return;
    const timer = setTimeout(() => onCommit(next), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [draft, minLength, onCommit, value]);

  return (
    <Field id={id} label={label} error={error ?? undefined} className={className}>
      <Input
        id={id}
        type="search"
        value={draft}
        placeholder={placeholder}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
        onChange={(event) => setDraft(event.target.value)}
      />
      {hint && !error ? (
        <p id={`${id}-hint`} className="text-2xs text-ink-3">
          {hint}
        </p>
      ) : null}
    </Field>
  );
};
