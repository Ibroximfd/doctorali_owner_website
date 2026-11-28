"use client";

import { AlertTriangle, CheckCircle2, PackageOpen } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";

import { useMetaQuery } from "@/shared/meta/use-meta-query";
import { Banner } from "@/shared/ui/banner";
import { Button } from "@/shared/ui/button";
import { Card, CardBody, CardHeader } from "@/shared/ui/card";
import { ConfirmDialog } from "@/shared/ui/confirm-dialog";
import { Field, Select } from "@/shared/ui/input";
import { Pill } from "@/shared/ui/pill";
import { Segmented } from "@/shared/ui/segmented";
import { EmptyState, NoResults, QueryState, TableSkeleton } from "@/shared/ui/states";

import { useChangeProductFilial, useProductFilters, useProductsQuery } from "../hooks/use-products";
import {
  NO_PRODUCT_FILTERS,
  PRODUCT_VIEWS,
  filialChangeKind,
  isFilialFilterOff,
  type FilialChangeKind,
} from "../model/products.rules";
import type { ProductSummary } from "../model/products.schema";
import { useProductErrors } from "./product-errors";
import { ProductRow, type ProductAction } from "./product-row";
import { SearchField } from "./search-field";
import { TrackingOffDrawer } from "./tracking-off-drawer";
import { TrackingOnDrawer } from "./tracking-on-drawer";

const ALL = "all";

/**
 * Mahsulot nazorati (hujjat 142): Owner nazoratni yoqadi/o'chiradi va mahsulotni filialga beradi —
 * logist endi faqat o'z filialiga berilganini ko'radi (asosiy filial ham). Yagona manba —
 * `GET owner/structure/products/`; xulosa va «egasiz» ogohlantirishi filtrsiz ro'yxatdan.
 */
export const ProductsCard = ({ className }: { className?: string }) => {
  const t = useTranslations("warehouse.products");
  return (
    <Card className={className}>
      <CardHeader title={t("title")} description={t("description")} />
      <CardBody flush>
        <p className="text-ink-3 px-4 pb-3 text-xs md:px-5.5">{t("logistNote")}</p>
        <ProductsBody />
      </CardBody>
    </Card>
  );
};

const ProductsBody = () => {
  const t = useTranslations("warehouse.products");
  const overview = useProductsQuery(NO_PRODUCT_FILTERS);
  const { filters, isFiltered, clear, setView } = useProductFilters();
  const list = useProductsQuery(filters);
  const change = useChangeProductFilial();
  const [action, setAction] = useState<ProductAction | null>(null);

  return (
    <QueryState query={overview} skeleton={<TableSkeleton rows={8} className="px-5" />}>
      {(all) => (
        <div className="flex flex-col gap-3 pb-2">
          <SummaryRow summary={all.summary} />
          {all.summary.unassigned > 0 ? (
            <Banner
              icon={AlertTriangle}
              className="bg-warn-soft text-warn border-warn/30 mx-4 md:mx-5.5"
              action={
                filters.view === "unassigned" ? undefined : (
                  <Button size="sm" onClick={() => setView("unassigned")}>
                    {t("showUnassigned")}
                  </Button>
                )
              }
            >
              {t("unassignedWarning", { count: all.summary.unassigned })}
            </Banner>
          ) : null}
          <FiltersBar />
          <QueryState
            query={list}
            skeleton={<TableSkeleton rows={8} className="px-5" />}
            isEmpty={(data) => data.items.length === 0}
            empty={
              isFiltered ? (
                <NoResults query={filters.q ?? undefined} onClear={clear} />
              ) : (
                <EmptyState title={t("emptyTitle")} description={t("emptyDescription")} />
              )
            }
          >
            {(data) => (
              <ul aria-label={t("title")} className="flex flex-col divide-y px-4 md:px-5.5">
                {data.items.map((product) => (
                  <ProductRow
                    key={product.id}
                    product={product}
                    filialBusy={change.isPending}
                    onAction={setAction}
                  />
                ))}
              </ul>
            )}
          </QueryState>
          <FilialChangeDialog
            action={action?.kind === "filial" ? action : null}
            mutation={change}
            onClose={() => setAction(null)}
          />
          <TrackingOnDrawer
            product={action?.kind === "on" ? action.product : null}
            onClose={() => setAction(null)}
          />
          <TrackingOffDrawer
            product={action?.kind === "off" ? action.product : null}
            onClose={() => setAction(null)}
          />
        </div>
      )}
    </QueryState>
  );
};

/** Xulosa (§2.1 `summary`): nazoratdagilar, egasizlar va filiallar bo'yicha. */
const SummaryRow = ({ summary }: { summary: ProductSummary }) => {
  const t = useTranslations("warehouse.products");
  return (
    <ul aria-label={t("summaryLabel")} className="flex flex-wrap gap-1.5 px-4 md:px-5.5">
      <li>
        <Pill intent="info" icon={CheckCircle2}>
          {t("trackedCount", { count: summary.tracked })}
        </Pill>
      </li>
      <li>
        <Pill
          intent={summary.unassigned > 0 ? "warn" : "good"}
          icon={summary.unassigned > 0 ? AlertTriangle : PackageOpen}
        >
          {t("unassignedCount", { count: summary.unassigned })}
        </Pill>
      </li>
      {summary.byFilial.map((row) => (
        <li key={row.filialId}>
          <Pill intent="neutral">{t("filialCount", { name: row.name, count: row.items })}</Pill>
        </li>
      ))}
    </ul>
  );
};

/** Qidiruv (`q`), holat va filial — URL da (`pQ`, `pView`, `pFilial`). */
const FiltersBar = () => {
  const t = useTranslations("warehouse.products");
  const filials = useMetaQuery().data?.filials ?? [];
  const { filters, setView, setFilial, setQ } = useProductFilters();
  const filialOff = isFilialFilterOff(filters.view);

  return (
    <div
      role="search"
      aria-label={t("filters")}
      className="grid grid-cols-1 items-end gap-2.5 px-4 sm:grid-cols-2 md:px-5.5"
    >
      <SearchField
        id="p-q"
        className="sm:col-span-2"
        label={t("q")}
        placeholder={t("qPlaceholder")}
        value={filters.q}
        onCommit={setQ}
      />
      <div className="flex min-w-0 flex-col gap-1.5">
        <span className="font-mid text-ink-2 text-xs">{t("view")}</span>
        <Segmented
          className="max-w-full flex-wrap"
          ariaLabel={t("view")}
          value={filters.view}
          onChange={setView}
          options={PRODUCT_VIEWS.map((view) => ({ value: view, label: t(`views.${view}`) }))}
        />
      </div>
      <Field id="p-filial" label={t("filial")}>
        <Select
          id="p-filial"
          value={filialOff || filters.filial === null ? ALL : String(filters.filial)}
          disabled={filialOff}
          onChange={(event) => setFilial(event.target.value === ALL ? null : Number(event.target.value))}
        >
          <option value={ALL}>{t("allFilials")}</option>
          {filials.map((filial) => (
            <option key={filial.id} value={filial.id}>
              {filial.name}
            </option>
          ))}
        </Select>
      </Field>
    </div>
  );
};

type FilialAction = Extract<ProductAction, { kind: "filial" }>;

const CHANGE_TEXT: Record<FilialChangeKind, { title: string; description: string; confirm: string }> = {
  assign: { title: "assignTitle", description: "assignDescription", confirm: "assignConfirm" },
  move: { title: "moveTitle", description: "moveDescription", confirm: "moveConfirm" },
  release: { title: "releaseTitle", description: "releaseDescription", confirm: "releaseConfirm" },
};

/**
 * Filial o'zgarishi (§2.4) faqat tasdiq bilan: mol joyidan qimirlamaydi, faqat kim yuritishi
 * o'zgaradi. Bo'shatish (`filial_id: null`) — mahsulotni hech kim ko'rmay qolishi aytiladi.
 */
const FilialChangeDialog = ({
  action,
  mutation,
  onClose,
}: {
  action: FilialAction | null;
  mutation: ReturnType<typeof useChangeProductFilial>;
  onClose: () => void;
}) => {
  const t = useTranslations("warehouse.products.change");
  const { toastError } = useProductErrors();
  const filials = useMetaQuery().data?.filials ?? [];
  const from = action?.product.filial ?? null;
  const kind = action ? filialChangeKind(from?.id ?? null, action.to) : null;
  const toName = filials.find((filial) => filial.id === action?.to)?.name ?? "";
  const values = { name: action?.product.name ?? "", from: from?.name ?? "", to: toName };
  const text = kind ? CHANGE_TEXT[kind] : null;

  const confirm = () => {
    if (!action || mutation.isPending) return;
    const { product, to } = action;
    mutation.mutate(
      { productId: product.id, filialId: to },
      {
        onSuccess: (result) => {
          onClose();
          toast.success(
            to === null
              ? t("released", { name: product.name })
              : t("assigned", { name: product.name, to: result.filial?.name ?? toName }),
          );
        },
        onError: (error) => {
          onClose();
          toastError(error);
        },
      },
    );
  };

  return (
    <ConfirmDialog
      open={text !== null}
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={text ? t(text.title, values) : ""}
      description={text ? t(text.description, values) : ""}
      confirmLabel={text ? t(text.confirm) : ""}
      pendingLabel={t("pending")}
      isPending={mutation.isPending}
      onConfirm={confirm}
    />
  );
};
