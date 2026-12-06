"use client";

import { Check, ChevronLeft, ChevronRight, Settings } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

import { cn } from "@/shared/lib/cn";

import { PLAYBACK_RATES, rateLabel, renditionLabel, type Rendition } from "../../model/player-logic";

type PlayerMenuProps = {
  renditions: readonly Rendition[];
  quality: string;
  /** Avto rejimda hozir o'ynayotgan sifat. */
  levelLabel: string | null;
  rate: number;
  onQuality: (quality: string) => void;
  onRate: (rate: number) => void;
  buttonClass: string;
};

type Page = "root" | "quality" | "rate";

/**
 * Sozlamalar oynasi (sifat va tezlik) — pleyer ichida, PORTALSIZ: to'liq ekranda ham ko'rinadi
 * (portal `body` ga chiqsa to'liq ekran ustida chizilmaydi). CRM pleyeridan ko'chirilgan.
 */
export const PlayerMenu = ({
  renditions,
  quality,
  levelLabel,
  rate,
  onQuality,
  onRate,
  buttonClass,
}: PlayerMenuProps) => {
  const t = useTranslations("academy.player");
  const [isOpen, setOpen] = useState(false);
  const [page, setPage] = useState<Page>("root");
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    // Esc avval menyuni yopadi — pleyer (darsdan chiqish) unga yetib bormaydi
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    };
    window.addEventListener("pointerdown", onPointer);
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [isOpen]);

  const selected = renditions.find((item) => item.id === quality) ?? null;
  const autoLabel = levelLabel ? t("qualityAutoWith", { level: levelLabel }) : t("qualityAuto");
  const qualityText = selected ? renditionLabel(selected) : autoLabel;
  const speedText = (value: number) => (value === 1 ? t("speedNormal") : rateLabel(value));

  const choose = (action: () => void) => {
    action();
    setPage("root");
    setOpen(false);
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-label={t("settings")}
        title={t("settings")}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        onClick={() => {
          setPage("root");
          setOpen((value) => !value);
        }}
        className={buttonClass}
      >
        <Settings aria-hidden className={cn("size-5 transition-transform", isOpen && "rotate-45")} />
      </button>

      {isOpen ? (
        <div
          role="menu"
          aria-label={t("settings")}
          className="bg-player/95 text-player-ink shadow-pop absolute right-0 bottom-full mb-2 w-60 rounded-xl p-1.5"
        >
          {page === "root" ? (
            <>
              {renditions.length > 0 ? (
                <MenuRow label={t("quality")} value={qualityText} onClick={() => setPage("quality")} />
              ) : null}
              <MenuRow label={t("speed")} value={speedText(rate)} onClick={() => setPage("rate")} />
            </>
          ) : null}

          {page === "quality" ? (
            <>
              <MenuBack label={t("quality")} onClick={() => setPage("root")} />
              <MenuOption label={autoLabel} checked={!selected} onClick={() => choose(() => onQuality("auto"))} />
              {renditions.map((rendition) => (
                <MenuOption
                  key={rendition.id}
                  label={renditionLabel(rendition)}
                  checked={selected?.id === rendition.id}
                  onClick={() => choose(() => onQuality(rendition.id))}
                />
              ))}
            </>
          ) : null}

          {page === "rate" ? (
            <>
              <MenuBack label={t("speed")} onClick={() => setPage("root")} />
              {PLAYBACK_RATES.map((value) => (
                <MenuOption
                  key={value}
                  label={speedText(value)}
                  checked={value === rate}
                  onClick={() => choose(() => onRate(value))}
                />
              ))}
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
};

const ROW =
  "flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm outline-none transition-colors hover:bg-player-ink/10 focus-visible:bg-player-ink/10";

const MenuRow = ({ label, value, onClick }: { label: string; value: string; onClick: () => void }) => (
  <button type="button" role="menuitem" onClick={onClick} className={ROW}>
    <span className="flex-1">{label}</span>
    <span className="text-player-ink-2 tabular-nums">{value}</span>
    <ChevronRight aria-hidden className="text-player-ink-2 size-4" />
  </button>
);

const MenuBack = ({ label, onClick }: { label: string; onClick: () => void }) => (
  <button
    type="button"
    role="menuitem"
    onClick={onClick}
    className={cn(ROW, "border-player-ink/15 mb-1 rounded-b-none border-b font-semibold")}
  >
    <ChevronLeft aria-hidden className="size-4" />
    {label}
  </button>
);

const MenuOption = ({ label, checked, onClick }: { label: string; checked: boolean; onClick: () => void }) => (
  <button type="button" role="menuitemradio" aria-checked={checked} onClick={onClick} className={ROW}>
    <Check aria-hidden className={cn("size-4 shrink-0", checked ? "opacity-100" : "opacity-0")} />
    <span className="flex-1 tabular-nums">{label}</span>
  </button>
);
