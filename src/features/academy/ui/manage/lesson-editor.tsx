"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";

import { toAppError } from "@/shared/lib/app-error";
import { Button } from "@/shared/ui/button";
import { ConfirmDialog } from "@/shared/ui/confirm-dialog";
import { Drawer, DrawerSection } from "@/shared/ui/drawer";
import { Field, Input, Select, Textarea } from "@/shared/ui/input";
import { Pill } from "@/shared/ui/pill";
import { BlockSkeleton, QueryState } from "@/shared/ui/states";
import { Switch } from "@/shared/ui/switch";

import {
  useBulkLessons,
  useCreateLesson,
  useDeleteLesson,
  useEditedLesson,
  useManageFilters,
  useManageLessonQuery,
  useSectionsQuery,
  useUpdateLesson,
} from "../../hooks/use-manage";
import { lessonStatusIntent, pickText } from "../../model/academy.rules";
import { ACADEMY_TRACKS } from "../../model/academy.schema";
import {
  FORM_FIELD_OF,
  defaultAspectFor,
  emptyLessonForm,
  formToPayload,
  lessonCreateSchema,
  lessonFormSchema,
  lessonToForm,
  type LessonFormValues,
} from "../../model/lesson-form";
import type { ManageLesson, ManageSection } from "../../model/manage.schema";
import { useAcademyLabels } from "../use-labels";
import { LessonFiles } from "./lesson-files";

/** Dars oynasi (`?tahrir=new` yoki `?tahrir=118`, hujjat 194 §7): yaratish, tahrir, fayllar. */
export const LessonEditor = () => {
  const t = useTranslations("academy.manage.editor");
  const { editing, close } = useEditedLesson();

  return (
    <Drawer
      open={editing !== null}
      onOpenChange={(open) => (open ? undefined : close())}
      title={editing === "new" ? t("createTitle") : t("editTitle")}
      className="md:w-160"
    >
      {editing === "new" ? <CreateLesson /> : null}
      {typeof editing === "number" ? <EditLesson key={editing} lessonId={editing} /> : null}
    </Drawer>
  );
};

const CreateLesson = () => {
  const t = useTranslations("academy.manage.editor");
  const { filters } = useManageFilters();
  const { open } = useEditedLesson();
  const create = useCreateLesson();
  const sections = useSectionsQuery().data ?? [];
  const track = sections.find((section) => section.id === filters.section)?.track;

  return (
    <LessonForm
      isCreating
      defaults={emptyLessonForm(filters.section, track)}
      isPending={create.isPending}
      onSubmit={(values, onError) =>
        create.mutate(formToPayload(values, true), {
          onSuccess: (lesson) => {
            toast.success(t("created"));
            // yaratildi — o'sha oynada video yuklash davom etadi
            open(lesson.id);
          },
          onError,
        })
      }
    />
  );
};

const EditLesson = ({ lessonId }: { lessonId: number }) => {
  const lesson = useManageLessonQuery(lessonId);
  return (
    <QueryState query={lesson} skeleton={<BlockSkeleton className="h-96" />}>
      {(data) => <EditContent lesson={data} />}
    </QueryState>
  );
};

const EditContent = ({ lesson }: { lesson: ManageLesson }) => {
  const t = useTranslations("academy.manage.editor");
  const labels = useAcademyLabels();
  const update = useUpdateLesson();

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <span className="num text-lg font-semibold">{lesson.code}</span>
        <Pill intent={lessonStatusIntent(lesson.status)}>{labels.lessonStatus(lesson.status)}</Pill>
        <span className="text-ink-3 num text-xs">{t("revision", { revision: lesson.revision })}</span>
        <PublishToggle lesson={lesson} />
      </div>
      <LessonForm
        key={`${lesson.id}-${lesson.revision}`}
        isCreating={false}
        defaults={lessonToForm(lesson)}
        isPending={update.isPending}
        onSubmit={(values, onError) =>
          update.mutate(
            { id: lesson.id, body: formToPayload(values, false) },
            { onSuccess: () => toast.success(t("saved")), onError },
          )
        }
      />
      <LessonFiles lesson={lesson} />
      <DeleteLesson lesson={lesson} />
    </>
  );
};

type LessonFormProps = {
  isCreating: boolean;
  defaults: LessonFormValues;
  isPending: boolean;
  onSubmit: (values: LessonFormValues, onError: (error: unknown) => void) => void;
};

const ERROR_KEYS = new Set(["required", "codeFormat", "chapterFormat", "buildFormat", "codeExists"]);

const LessonForm = ({ isCreating, defaults, isPending, onSubmit }: LessonFormProps) => {
  const t = useTranslations("academy.manage.editor");
  const labels = useAcademyLabels();
  const locale = useLocale();
  const sections = useSectionsQuery().data ?? [];
  const form = useForm<LessonFormValues>({
    resolver: zodResolver(isCreating ? lessonCreateSchema : lessonFormSchema),
    defaultValues: defaults,
  });
  const { register, handleSubmit, control, setError, setValue, formState } = form;
  const errors = formState.errors;
  const sectionId = useWatch({ control, name: "section" });
  const trackOf = (id: string) => sections.find((section) => String(section.id) === id)?.track;
  const sectionTrack = trackOf(sectionId);
  const isSectionsLoaded = useSectionsQuery().isSuccess;

  /** Mijoz tekshiruvi — tarjima kaliti; server matni (`fields`) — o'zi (server tilida keladi). */
  const errorText = (name: keyof LessonFormValues): string | undefined => {
    const message = errors[name]?.message;
    if (!message) return undefined;
    return ERROR_KEYS.has(message) ? t(`errors.${message}`) : message;
  };

  const onServerError = (raw: unknown) => {
    const error = toAppError(raw);
    if (error.code === "code_exists") {
      setError("code", { message: "codeExists" });
      return;
    }
    const fields = Object.entries(error.fields).flatMap(([field, value]) => {
      const name = FORM_FIELD_OF[field];
      const message = Array.isArray(value) ? value.map(String).join(" ") : String(value);
      return name ? [{ name, message }] : [];
    });
    for (const field of fields) setError(field.name, { message: field.message });
    if (fields.length === 0) toast.error(labels.error(error));
  };

  const fieldProps = (name: keyof LessonFormValues) => ({
    id: `lesson-${name}`,
    "aria-invalid": Boolean(errors[name]),
    "aria-describedby": errors[name] ? `lesson-${name}-error` : undefined,
  });

  return (
    <form
      noValidate
      onSubmit={handleSubmit((values) => onSubmit(values, onServerError))}
      className="flex flex-col gap-4"
    >
      <DrawerSection title={t("main")}>
        <div className="grid gap-3 md:grid-cols-2">
          {isCreating ? (
            <Field id="lesson-code" label={t("code")} error={errorText("code")}>
              <Input
                {...fieldProps("code")}
                {...register("code")}
                autoCapitalize="characters"
                placeholder="KUR-02-03"
              />
              <p className="text-ink-3 text-2xs">{t("codeHint")}</p>
            </Field>
          ) : null}
          <Field id="lesson-section" label={t("section")} error={errorText("section")}>
            <Select
              {...fieldProps("section")}
              {...register("section", {
                // yangi darsda format yo'nalishdan (kuryer — 9:16), egasi qo'lda tanlamagan bo'lsa
                onChange: (event: { target: { value: string } }) => {
                  if (isCreating && !formState.dirtyFields.aspect)
                    setValue("aspect", defaultAspectFor(trackOf(event.target.value)));
                },
              })}
            >
              <option value="">{t("sectionPlaceholder")}</option>
              <SectionOptions sections={sections} locale={locale} />
            </Select>
            {isSectionsLoaded && sections.length === 0 ? (
              <p className="text-warn text-xs">{t("noSections")}</p>
            ) : null}
          </Field>
          <Field id="lesson-title" label={t("title")} error={errorText("title")}>
            <Input {...fieldProps("title")} {...register("title")} />
          </Field>
          <Field id="lesson-titleRu" label={t("titleRu")} error={errorText("titleRu")}>
            <Input {...fieldProps("titleRu")} {...register("titleRu")} />
          </Field>
          <Field id="lesson-summary" label={t("summary")} error={errorText("summary")}>
            <Textarea rows={3} {...fieldProps("summary")} {...register("summary")} />
          </Field>
          <Field id="lesson-summaryRu" label={t("summaryRu")} error={errorText("summaryRu")}>
            <Textarea rows={3} {...fieldProps("summaryRu")} {...register("summaryRu")} />
          </Field>
          <Field id="lesson-aspect" label={t("aspect")}>
            <Select {...fieldProps("aspect")} {...register("aspect")}>
              <option value="16:9">{t("aspectWide")}</option>
              <option value="9:16">{t("aspectTall")}</option>
            </Select>
          </Field>
          <Field id="lesson-recordedFor" label={t("recordedFor")} error={errorText("recordedFor")}>
            <Input {...fieldProps("recordedFor")} {...register("recordedFor")} placeholder="1.4" />
          </Field>
        </div>
      </DrawerSection>

      <DrawerSection title={t("chapters")}>
        <Field id="lesson-chapters" label={t("chaptersLabel")} error={errorText("chapters")}>
          <Textarea
            rows={4}
            {...fieldProps("chapters")}
            {...register("chapters")}
            placeholder={t("chaptersHint")}
            className="font-mono text-sm"
          />
        </Field>
      </DrawerSection>

      <DrawerSection title={t("access")}>
        <div className="grid gap-3 md:grid-cols-2">
          <Field id="lesson-tags" label={t("tags")}>
            <Input {...fieldProps("tags")} {...register("tags")} placeholder={t("listHint")} />
          </Field>
          <Field id="lesson-contexts" label={t("contexts")}>
            <Input {...fieldProps("contexts")} {...register("contexts")} placeholder={t("listHint")} />
          </Field>
          <Field id="lesson-permissions" label={t("permissions")} error={errorText("permissions")}>
            <Input {...fieldProps("permissions")} {...register("permissions")} placeholder={t("listHint")} />
          </Field>
          <Field id="lesson-sections" label={t("sections")}>
            <Input {...fieldProps("sections")} {...register("sections")} placeholder={t("listHint")} />
          </Field>
          {sectionTrack === "courier" ? (
            <>
              <Field id="lesson-minBuild" label={t("minBuild")} error={errorText("minBuild")}>
                <Input inputMode="numeric" {...fieldProps("minBuild")} {...register("minBuild")} />
              </Field>
              <Field id="lesson-maxBuild" label={t("maxBuild")} error={errorText("maxBuild")}>
                <Input inputMode="numeric" {...fieldProps("maxBuild")} {...register("maxBuild")} />
              </Field>
            </>
          ) : null}
        </div>
        <div className="mt-3 flex flex-col gap-2.5">
          <SwitchRow control={control} name="isPublic" label={t("isPublic")} />
          <SwitchRow control={control} name="isOutdated" label={t("isOutdated")} />
        </div>
      </DrawerSection>

      <Button type="submit" intent="primary" className="self-start" disabled={isPending} aria-busy={isPending}>
        {isCreating ? (isPending ? t("creating") : t("create")) : isPending ? t("saving") : t("save")}
      </Button>
    </form>
  );
};

/** Bo'limlar yo'nalish bo'yicha guruhlangan (tartib — serverniki). */
const SectionOptions = ({ sections, locale }: { sections: readonly ManageSection[]; locale: string }) => {
  const labels = useAcademyLabels();
  return (
    <>
      {ACADEMY_TRACKS.map((track) => {
        const inTrack = sections.filter((section) => section.track === track);
        if (inTrack.length === 0) return null;
        return (
          <optgroup key={track} label={labels.track(track)}>
            {inTrack.map((section) => (
              <option key={section.id} value={section.id}>
                {pickText(locale, section.title, section.titleRu)}
              </option>
            ))}
          </optgroup>
        );
      })}
    </>
  );
};

const SwitchRow = ({
  control,
  name,
  label,
}: {
  control: ReturnType<typeof useForm<LessonFormValues>>["control"];
  name: "isPublic" | "isOutdated";
  label: string;
}) => (
  <Controller
    control={control}
    name={name}
    render={({ field }) => (
      <label className="flex items-center gap-3 text-sm">
        <Switch checked={field.value} onCheckedChange={field.onChange} />
        {label}
      </label>
    )}
  />
);

/**
 * Shu darsni chop etish / qoralamaga qaytarish — ommaviy amal bitta `id` bilan (194 §7). Server rad
 * etsa (video tayyor emas, dars to'liq emas) — sababi matn bilan.
 */
const PublishToggle = ({ lesson }: { lesson: ManageLesson }) => {
  const t = useTranslations("academy.manage.editor");
  const labels = useAcademyLabels();
  const bulk = useBulkLessons();
  if (lesson.status === "archived") return null;
  const action = lesson.status === "published" ? "unpublish" : "publish";

  return (
    <Button
      size="sm"
      intent={action === "publish" ? "primary" : "outline"}
      className="ml-auto"
      disabled={bulk.isPending}
      aria-busy={bulk.isPending}
      onClick={() =>
        bulk.mutate(
          { action, ids: [lesson.id] },
          {
            onSuccess: (result) => {
              const skipped = result.skipped[0];
              if (skipped) toast.error(t("publishSkipped", { reason: labels.skipReason(skipped.code) }));
              else toast.success(t(action === "publish" ? "published" : "unpublished"));
            },
            onError: (error) => toast.error(labels.error(error)),
          },
        )
      }
    >
      {t(action)}
    </Button>
  );
};

/** Qoralama fayllari bilan o'chadi; chop etilgan yoki arxiv — arxivlanadi (194 §7). */
const DeleteLesson = ({ lesson }: { lesson: ManageLesson }) => {
  const t = useTranslations("academy.manage.editor");
  const labels = useAcademyLabels();
  const { close } = useEditedLesson();
  const remove = useDeleteLesson();
  const [isOpen, setOpen] = useState(false);
  const isDraft = lesson.status === "draft";
  if (lesson.status === "archived") return null;

  return (
    <div className="border-t pt-4">
      <Button intent="ghost" className="text-crit" onClick={() => setOpen(true)}>
        {t(isDraft ? "delete" : "archive")}
      </Button>
      <ConfirmDialog
        open={isOpen}
        onOpenChange={setOpen}
        title={t(isDraft ? "deleteTitle" : "archiveTitle", { code: lesson.code })}
        description={t(isDraft ? "deleteDraft" : "deletePublished")}
        confirmLabel={t(isDraft ? "delete" : "archive")}
        pendingLabel={t("deleting")}
        isPending={remove.isPending}
        error={remove.error ? labels.error(remove.error) : undefined}
        onConfirm={() =>
          remove.mutate(lesson.id, {
            onSuccess: () => {
              setOpen(false);
              toast.success(t(isDraft ? "deleted" : "archived"));
              close();
            },
          })
        }
      />
    </div>
  );
};
