"use client";

import { AlertTriangle, CheckCircle2, CircleSlash } from "lucide-react";
import { useTranslations } from "next-intl";

import { useFormat } from "@/shared/hooks/use-format";
import { formatNumber } from "@/shared/lib/format";
import { useMetaQuery } from "@/shared/meta/use-meta-query";
import { useCanAct } from "@/shared/stores/session-store";
import { Button } from "@/shared/ui/button";
import { Select } from "@/shared/ui/input";
import { Pill } from "@/shared/ui/pill";
import { ProductThumb } from "@/shared/ui/product-thumb";

import { useItemImages } from "../hooks/use-warehouse";
import { productState } from "../model/products.rules";
import type { Product } from "../model/products.schema";

/** Qatordan ochiladigan amal — oyna va tasdiq `ProductsCard` da. */
export type ProductAction =
  | { kind: "on"; product: Product }
  | { kind: "off"; product: Product }
  | { kind: "filial"; product: Product; to: number | null };

const NONE = "none";

/**
 * Mahsulot qatori: nom, belgi (nazoratda · nazoratsiz · egasiz · nofaol), qachondan nazoratda va
 * minimal; filial tanlovi va nazorat tugmasi — faqat amal qila oladiganga (`useCanAct`).
 */
export const ProductRow = ({
  product,
  filialBusy,
  onAction,
}: {
  product: Product;
  /** Filial almashtirish ketmoqda — tanlovlar qulf (ikki so'rov ustma-ust ketmasin). */
  filialBusy: boolean;
  onAction: (action: ProductAction) => void;
}) => {
  const t = useTranslations("warehouse.products");
  const { date } = useFormat();
  const canAct = useCanAct();
  const imageOf = useItemImages();
  const state = productState(product);
  const details = [
    product.sku,
    product.tracking && product.trackingSince ? t("since", { date: date(product.trackingSince) }) : "",
    product.tracking ? t("minQty", { count: formatNumber(product.minQuantity) }) : "",
  ].filter(Boolean);

  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5">
      <ProductThumb name={product.name} src={imageOf(product.id)} />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold">
          {product.name}
          <StatePill state={state} />
          {product.isActive ? null : <Pill intent="neutral">{t("state.inactive")}</Pill>}
        </p>
        {details.length > 0 ? <p className="text-ink-3 text-xs">{details.join(" · ")}</p> : null}
      </div>
      {product.tracking ? (
        <FilialControl product={product} disabled={filialBusy} onAction={onAction} />
      ) : null}
      {canAct ? (
        product.tracking ? (
          <Button
            size="sm"
            intent="ghost"
            aria-label={t("turnOffLabel", { name: product.name })}
            onClick={() => onAction({ kind: "off", product })}
          >
            {t("turnOff")}
          </Button>
        ) : (
          <Button
            size="sm"
            intent="primary"
            aria-label={t("turnOnLabel", { name: product.name })}
            onClick={() => onAction({ kind: "on", product })}
          >
            {t("turnOn")}
          </Button>
        )
      ) : null}
    </li>
  );
};

const StatePill = ({ state }: { state: ReturnType<typeof productState> }) => {
  const t = useTranslations("warehouse.products.state");
  if (state === "untracked")
    return (
      <Pill intent="neutral" icon={CircleSlash}>
        {t("untracked")}
      </Pill>
    );
  if (state === "unassigned")
    return (
      <Pill intent="warn" icon={AlertTriangle}>
        {t("unassigned")}
      </Pill>
    );
  return (
    <Pill intent="good" icon={CheckCircle2}>
      {t("assigned")}
    </Pill>
  );
};

/** Kim yuritadi: Owner — tanlov (har o'zgarish tasdiq bilan), ko'ruvchi — matn. */
const FilialControl = ({
  product,
  disabled,
  onAction,
}: {
  product: Product;
  disabled: boolean;
  onAction: (action: ProductAction) => void;
}) => {
  const t = useTranslations("warehouse.products");
  const canAct = useCanAct();
  const meta = useMetaQuery().data?.filials ?? [];
  const current = product.filial;

  if (!canAct)
    return current ? (
      <span className="text-ink-2 text-xs">{current.name}</span>
    ) : (
      <span className="text-warn text-xs font-semibold">{t("nobody")}</span>
    );

  // meta da yo'q (masalan, nofaol) filialdagi mahsulot ham o'z filialini ko'rsatsin
  const filials = current && !meta.some((filial) => filial.id === current.id) ? [...meta, current] : meta;
  const id = `product-${product.id}-filial`;
  return (
    <>
      <label className="sr-only" htmlFor={id}>
        {t("filialLabel", { name: product.name })}
      </label>
      <Select
        id={id}
        className="h-9 w-full text-sm sm:w-48"
        value={current ? String(current.id) : NONE}
        disabled={disabled}
        onChange={(event) =>
          onAction({
            kind: "filial",
            product,
            to: event.target.value === NONE ? null : Number(event.target.value),
          })
        }
      >
        <option value={NONE}>{t("noFilial")}</option>
        {filials.map((filial) => (
          <option key={filial.id} value={filial.id}>
            {filial.name}
          </option>
        ))}
      </Select>
    </>
  );
};
