"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { useForm } from "react-hook-form";
import { toast } from "sonner";

import { toAppError } from "@/shared/lib/app-error";
import { useMetaQuery } from "@/shared/meta/use-meta-query";
import { Button } from "@/shared/ui/button";
import { Drawer } from "@/shared/ui/drawer";
import { Field, Input, Select } from "@/shared/ui/input";
import { ListSkeleton } from "@/shared/ui/states";

import { useTrackingOn } from "../hooks/use-products";
import { useSkladsQuery } from "../hooks/use-warehouse";
import {
  conflictHolder,
  fieldErrors,
  firstText,
  openingLocations,
  toTrackingOnRequest,
  type OpeningLocation,
} from "../model/products.rules";
import { trackingOnFormSchema, type Product, type TrackingOnFormValues } from "../model/products.schema";
import { SERVER_ERROR, useProductErrors } from "./product-errors";

type Mutation = ReturnType<typeof useTrackingOn>;

/**
 * «Nazoratni yoqish» (hujjat 142 §2.2): filial majburiy (har doim `filial_id` yuboriladi — aks holda
 * mahsulot egasiz qoladi), minimal, izoh va har sklad omboriga boshlang'ich qoldiq. So'rov ketayotganda
 * oyna yopilmaydi — natija toast'i yo'qolmasin.
 */
export const TrackingOnDrawer = ({ product, onClose }: { product: Product | null; onClose: () => void }) => {
  const t = useTranslations("warehouse.products.on");
  const turnOn = useTrackingOn();
  return (
    <Drawer
      open={product !== null}
      onOpenChange={(open) => (open || turnOn.isPending ? undefined : onClose())}
      title={product ? t("title", { name: product.name }) : ""}
    >
      {product ? <FormGate key={product.id} product={product} mutation={turnOn} onDone={onClose} /> : null}
    </Drawer>
  );
};

/** Omborlar ro'yxati (sklad `location_id`) forma ochilishidan oldin kerak — qatorlar shundan quriladi. */
const FormGate = (props: { product: Product; mutation: Mutation; onDone: () => void }) => {
  const sklads = useSkladsQuery();
  if (sklads.isPending) return <ListSkeleton rows={5} />;
  return <TrackingOnForm {...props} locations={openingLocations(sklads.data ?? [])} />;
};

const TrackingOnForm = ({
  product,
  mutation,
  onDone,
  locations,
}: {
  product: Product;
  mutation: Mutation;
  onDone: () => void;
  locations: readonly OpeningLocation[];
}) => {
  const t = useTranslations("warehouse.products");
  const tCommon = useTranslations("common");
  const { toastError, fieldText } = useProductErrors();
  const filials = useMetaQuery().data?.filials ?? [];
  const form = useForm<TrackingOnFormValues>({
    resolver: zodResolver(trackingOnFormSchema),
    mode: "onTouched",
    defaultValues: {
      filialId: "",
      minQuantity: product.minQuantity > 0 ? String(product.minQuantity) : "",
      note: "",
      opening: locations.map((location) => ({ locationId: location.locationId, quantity: "" })),
    },
  });
  const { errors } = form.formState;
  const filialName = (id: number | null) => filials.find((filial) => filial.id === id)?.name ?? "";

  /** `grant_conflict` va `validation_error` — maydon ostida; qolgani toast. */
  const onError = (error: unknown) => {
    const appError = toAppError(error);
    if (appError.code === "grant_conflict") {
      const holder = filialName(conflictHolder(appError.fields));
      const message = holder
        ? t("errors.grantConflictAt", { filial: holder })
        : (firstText(appError.fields.filial_id) ?? t("errors.grantConflict"));
      form.setError("filialId", { type: SERVER_ERROR, message }, { shouldFocus: true });
      return;
    }
    const fields = appError.code === "validation_error" ? fieldErrors(appError.fields) : {};
    const own = (["filialId", "minQuantity", "note"] as const).filter((field) => fields[field]);
    if (own.length === 0 && !fields.opening) return toastError(error);
    for (const field of own) form.setError(field, { type: SERVER_ERROR, message: fields[field] });
    // `fields.opening[i]…` — qaysi qator ekani har doim aniq emas: xato bo'lim ostida
    if (fields.opening) form.setError("root.opening", { type: SERVER_ERROR, message: fields.opening });
  };

  const submit = form.handleSubmit((values) => {
    if (mutation.isPending) return;
    mutation.mutate(
      { productId: product.id, request: toTrackingOnRequest(values) },
      {
        onSuccess: (result) => {
          toast.success(
            t("on.saved", {
              name: result.name,
              filial: result.filial?.name ?? filialName(Number(values.filialId)),
            }),
            {
              description: result.document ? t("on.document", { number: result.document.number }) : undefined,
            },
          );
          onDone();
        },
        onError,
      },
    );
  });

  const pending = mutation.isPending;
  const filialError = fieldText(errors.filialId);
  const minError = fieldText(errors.minQuantity);
  const openingError = fieldText(errors.root?.opening);

  return (
    <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-4">
      <p className="text-ink-2 text-sm">{t("on.intro")}</p>
      <Field id="tracking-filial" label={t("on.filial")} error={filialError}>
        <Select
          id="tracking-filial"
          aria-invalid={Boolean(filialError)}
          aria-describedby={filialError ? "tracking-filial-error" : undefined}
          {...form.register("filialId")}
        >
          <option value="">{t("on.filialPlaceholder")}</option>
          {filials.map((filial) => (
            <option key={filial.id} value={filial.id}>
              {filial.name}
            </option>
          ))}
        </Select>
      </Field>

      <Field id="tracking-min" label={t("on.minQuantity")} error={minError}>
        <Input
          id="tracking-min"
          inputMode="numeric"
          autoComplete="off"
          placeholder="0"
          aria-invalid={Boolean(minError)}
          aria-describedby={minError ? "tracking-min-error" : "tracking-min-hint"}
          {...form.register("minQuantity")}
        />
        <p id="tracking-min-hint" className="text-2xs text-ink-3">
          {t("on.minQuantityHint")}
        </p>
      </Field>

      <fieldset className="flex flex-col gap-2.5 rounded-2xl border px-3.5 py-3">
        <legend className="font-mid text-ink-2 px-1 text-xs">{t("on.opening")}</legend>
        {locations.length === 0 ? (
          <p className="text-ink-3 text-xs">{t("on.openingNone")}</p>
        ) : (
          <>
            <p className="text-2xs text-ink-3">{t("on.openingHint")}</p>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {locations.map((location, index) => {
                const id = `opening-${location.locationId}`;
                const error = fieldText(errors.opening?.[index]?.quantity);
                return (
                  <Field key={location.locationId} id={id} label={location.skladName} error={error}>
                    <Input
                      id={id}
                      inputMode="numeric"
                      autoComplete="off"
                      placeholder="0"
                      aria-invalid={Boolean(error)}
                      aria-describedby={error ? `${id}-error` : undefined}
                      {...form.register(`opening.${index}.quantity`)}
                    />
                  </Field>
                );
              })}
            </div>
          </>
        )}
        {openingError ? (
          <p role="alert" className="text-crit text-xs">
            {openingError}
          </p>
        ) : null}
      </fieldset>

      <Field id="tracking-note" label={t("on.note")} error={fieldText(errors.note)}>
        <Input id="tracking-note" placeholder={t("on.notePlaceholder")} {...form.register("note")} />
      </Field>

      <div className="flex flex-wrap justify-end gap-2 pt-2">
        <Button onClick={onDone} disabled={pending}>
          {tCommon("cancel")}
        </Button>
        <Button type="submit" intent="primary" disabled={pending} aria-busy={pending}>
          {pending ? t("on.pending") : t("on.submit")}
        </Button>
      </div>
    </form>
  );
};
