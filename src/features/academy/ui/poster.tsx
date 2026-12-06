"use client";

import { Clapperboard } from "lucide-react";
import Image from "next/image";
import { useState, type ReactNode } from "react";

import { cn } from "@/shared/lib/cn";
import { mediaUrl } from "@/shared/ui/product-thumb";

import type { Aspect } from "../model/academy.schema";

type PosterProps = {
  src: string | null;
  /** Tik (9:16) video kartada yon tomonlari bo'sh qoladi — kesilmaydi. */
  aspect: Aspect;
  className?: string;
  /** Ustidagi belgilar (davomiylik, «Yangi»). */
  children?: ReactNode;
};

/** Dars muqovasi kartada doim 16:9 ramkada; rasm yo'q yoki yuklanmasa — tokenli zaxira. */
export const Poster = ({ src, aspect, className, children }: PosterProps) => {
  const url = mediaUrl(src);
  const [failed, setFailed] = useState<string | null>(null);

  return (
    <div className={cn("bg-surface-3 relative aspect-video overflow-hidden rounded-xl", className)}>
      {url && failed !== url ? (
        <Image
          src={url}
          alt=""
          fill
          unoptimized
          sizes="(min-width: 768px) 320px, 100vw"
          onError={() => setFailed(url)}
          className={aspect === "9:16" ? "object-contain" : "object-cover"}
        />
      ) : (
        <span aria-hidden className="text-ink-3 absolute inset-0 grid place-items-center">
          <Clapperboard className="size-6" strokeWidth={1.5} />
        </span>
      )}
      {children}
    </div>
  );
};
