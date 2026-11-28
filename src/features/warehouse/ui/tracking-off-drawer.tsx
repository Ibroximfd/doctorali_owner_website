"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { useForm } from "react-hook-form";
import { toast } from "sonner";

import { toAppError } from "@/shared/lib/app-error";
import { Button } from "@/shared/ui/button";
import { Drawer } from "@/shared/ui/drawer";
import { Field, Input } from "@/shared/ui/input";

import { useTrackingOff } from "../hooks/use-products";
import { fieldErrors } from "../model/products.rules";
import { trackingOffFormSchema, type Product, type TrackingOffFormValues } from "../model/products.schema";
import { SERVER_ERROR, useProductErrors } from "./product-errors";

type Mutation = ReturnType<typeof useTrackingOff>;

/**
 * «Nazoratni o'chirish» (hujjat 142 §2.3): sabab majburiy. Mahsulot logist ekranlaridan chiqadi,
 * filial dopuski bekor bo'ladi; qoldiq va daftar saqlanadi.
 */
export const TrackingOffDrawer = ({ product, onClose }: { product: Product | null; onClose: () => void }) => {
  const t = useTranslations("warehouse.products.off");
  const turnOff = useTrackingOff();
  return (
    <Drawer
      open={product !== null}
      onOpenChange={(open) => (open || turnOff.isPending ? undefined : onClose())}
      title={product ? t("title", { name: product.name }) : ""}
    >
      {product ? (
        <TrackingOffForm key={product.id} product={product} mutation={turnOff} onDone={onClose} />
      ) : null}
    </Drawer>
  );
};

const TrackingOffForm = ({
  product,
  mutation,
  onDone,
}: {
  product: Product;
  mutation: Mutation;
  onDone: () => void;
}) => {
  const t = useTranslations("warehouse.products.off");
  const tCommon = useTranslations("common");
  const { toastError, fieldText } = useProductErrors();
  const form = useForm<TrackingOffFormValues>({
    resolver: zodResolver(trackingOffFormSchema),
    mode: "onTouched",
    defaultValues: { reason: "" },
  });
  const reasonError = fieldText(form.formState.errors.reason);

  /** `reason_required` va `validation_error.fields.reason` — maydon ostida; qolgani toast. */
  const onError = (error: unknown) => {
    const appError = toAppError(error);
    const isReasonError = appError.code === "reason_required" || appError.code === "validation_error";
    const serverText = isReasonError ? fieldErrors(appError.fields).reason : undefined;
    if (serverText)
      form.setError("reason", { type: SERVER_ERROR, message: serverText }, { shouldFocus: true });
    else if (appError.code === "reason_required")
      form.setError("reason", { message: "reasonRequired" }, { shouldFocus: true });
    else toastError(error);
  };

  const submit = form.handleSubmit(({ reason }) => {
    if (mutation.isPending) return;
    mutation.mutate(
      { productId: product.id, reason },
      {
        onSuccess: () => {
          toast.success(t("saved", { name: product.name }));
          onDone();
        },
        onError,
      },
    );
  });

  const pending = mutation.isPending;
  return (
    <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-4">
      <p className="text-ink-2 text-sm">{t("intro")}</p>
      <Field id="tracking-reason" label={t("reason")} error={reasonError}>
        <Input
          id="tracking-reason"
          placeholder={t("reasonPlaceholder")}
          aria-invalid={Boolean(reasonError)}
          aria-describedby={reasonError ? "tracking-reason-error" : undefined}
          {...form.register("reason")}
        />
      </Field>
      <div className="flex flex-wrap justify-end gap-2 pt-2">
        <Button onClick={onDone} disabled={pending}>
          {tCommon("cancel")}
        </Button>
        <Button type="submit" intent="danger" disabled={pending} aria-busy={pending}>
          {pending ? t("pending") : t("submit")}
        </Button>
      </div>
    </form>
  );
};
