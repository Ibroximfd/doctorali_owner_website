"use client";

import { ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Button } from "@/shared/ui/button";
import { Card, CardBody, CardHeader } from "@/shared/ui/card";
import { ConfirmDialog } from "@/shared/ui/confirm-dialog";
import { Field, Input, Select, Textarea } from "@/shared/ui/input";
import { EmptyState, ListSkeleton, QueryState } from "@/shared/ui/states";

import {
  useCreateSection,
  useDeleteSection,
  useManageFilters,
  useReorderSections,
  useSectionsQuery,
  useUpdateSection,
} from "../../hooks/use-manage";
import { pickText } from "../../model/academy.rules";
import { ACADEMY_TRACKS, isAcademyTrack, type AcademyTrack } from "../../model/academy.schema";
import type { ManageSection } from "../../model/manage.schema";
import { useAcademyLabels } from "../use-labels";

/** Bo'limlar (194 §7): yo'nalish bo'yicha, yaratish/tahrir/o'chirish va tartib. */
export const SectionsPanel = () => {
  const t = useTranslations("academy.manage.sections");
  const labels = useAcademyLabels();
  const { filters } = useManageFilters();
  const [track, setTrack] = useState<AcademyTrack>(
    filters.track && isAcademyTrack(filters.track) ? filters.track : "courier",
  );
  const sections = useSectionsQuery();

  return (
    <div className="flex flex-col gap-3">
      <Field id="academy-sections-track" label={t("track")} className="w-full md:w-56">
        <Select
          id="academy-sections-track"
          value={track}
          onChange={(event) => setTrack(isAcademyTrack(event.target.value) ? event.target.value : "courier")}
        >
          {ACADEMY_TRACKS.map((key) => (
            <option key={key} value={key}>
              {labels.track(key)}
            </option>
          ))}
        </Select>
      </Field>
      <Card>
        <QueryState query={sections} skeleton={<ListSkeleton rows={4} />}>
          {(all) => {
            // ro'yxat bitta — tanlangan yo'nalishdagilari, serverdagi tartibda
            const inTrack = all.filter((section) => section.track === track);
            return inTrack.length === 0 ? (
              <EmptyState title={t("empty")} description={t("emptyDescription")} />
            ) : (
              <SectionList sections={inTrack} />
            );
          }}
        </QueryState>
      </Card>
      <NewSection track={track} />
    </div>
  );
};

const SectionList = ({ sections }: { sections: readonly ManageSection[] }) => {
  const t = useTranslations("academy.manage.sections");
  const labels = useAcademyLabels();
  const locale = useLocale();
  const reorder = useReorderSections();
  const [editing, setEditing] = useState<number | null>(null);

  const move = (index: number, delta: -1 | 1) => {
    const ids = sections.map((section) => section.id);
    const current = ids[index];
    const other = ids[index + delta];
    if (current === undefined || other === undefined) return;
    ids[index] = other;
    ids[index + delta] = current;
    reorder.mutate(ids, { onError: (error) => toast.error(labels.error(error)) });
  };

  return (
    <ul className="flex flex-col divide-y">
      {sections.map((section, index) => (
        <li key={section.id} className="flex flex-col gap-2 px-4 py-3 md:px-5.5">
          {editing === section.id ? (
            <SectionForm section={section} track={section.track} onDone={() => setEditing(null)} />
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex gap-1">
                <Button
                  size="icon"
                  intent="ghost"
                  className="size-7"
                  aria-label={t("moveUp", { title: section.title })}
                  disabled={index === 0 || reorder.isPending}
                  onClick={() => move(index, -1)}
                >
                  <ArrowUp aria-hidden />
                </Button>
                <Button
                  size="icon"
                  intent="ghost"
                  className="size-7"
                  aria-label={t("moveDown", { title: section.title })}
                  disabled={index === sections.length - 1 || reorder.isPending}
                  onClick={() => move(index, 1)}
                >
                  <ArrowDown aria-hidden />
                </Button>
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">{pickText(locale, section.title, section.titleRu)}</span>
                {section.lessonsTotal !== null ? (
                  <span className="text-ink-3 text-xs">{t("lessons", { count: section.lessonsTotal })}</span>
                ) : null}
              </span>
              <Button size="sm" intent="ghost" onClick={() => setEditing(section.id)}>
                <Pencil aria-hidden />
                {t("edit")}
              </Button>
              <DeleteSection section={section} />
            </div>
          )}
        </li>
      ))}
    </ul>
  );
};

const DeleteSection = ({ section }: { section: ManageSection }) => {
  const t = useTranslations("academy.manage.sections");
  const labels = useAcademyLabels();
  const remove = useDeleteSection();
  const [isOpen, setOpen] = useState(false);

  return (
    <>
      <Button size="icon" intent="ghost" className="size-8" aria-label={t("deleteNamed", { title: section.title })} onClick={() => setOpen(true)}>
        <Trash2 aria-hidden />
      </Button>
      <ConfirmDialog
        open={isOpen}
        onOpenChange={setOpen}
        title={t("deleteTitle", { title: section.title })}
        description={t("deleteDescription")}
        confirmLabel={t("delete")}
        pendingLabel={t("deleting")}
        isPending={remove.isPending}
        error={remove.error ? labels.error(remove.error) : undefined}
        onConfirm={() =>
          remove.mutate(section.id, {
            onSuccess: () => {
              setOpen(false);
              toast.success(t("deleted"));
            },
          })
        }
      />
    </>
  );
};

const NewSection = ({ track }: { track: AcademyTrack }) => {
  const t = useTranslations("academy.manage.sections");
  const [isOpen, setOpen] = useState(false);

  return isOpen ? (
    <Card>
      <CardHeader title={t("new")} />
      <CardBody>
        <SectionForm section={null} track={track} onDone={() => setOpen(false)} />
      </CardBody>
    </Card>
  ) : (
    <Button className="self-start" onClick={() => setOpen(true)}>
      <Plus aria-hidden />
      {t("new")}
    </Button>
  );
};

/** Bo'lim formasi: nomi (uz/ru) va tavsif. Yangisi tanlangan yo'nalishga qo'shiladi. */
const SectionForm = ({
  section,
  track,
  onDone,
}: {
  section: ManageSection | null;
  track: string;
  onDone: () => void;
}) => {
  const t = useTranslations("academy.manage.sections");
  const tCommon = useTranslations("common");
  const labels = useAcademyLabels();
  const create = useCreateSection();
  const update = useUpdateSection();
  const [title, setTitle] = useState(section?.title ?? "");
  const [titleRu, setTitleRu] = useState(section?.titleRu ?? "");
  const [description, setDescription] = useState(section?.description ?? "");
  const [missing, setMissing] = useState(false);
  const isPending = create.isPending || update.isPending;
  const prefix = `section-${section?.id ?? "new"}`;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (title.trim() === "") {
      setMissing(true);
      return;
    }
    const body = { title: title.trim(), title_ru: titleRu.trim(), description: description.trim() };
    const options = {
      onSuccess: () => {
        toast.success(t(section ? "saved" : "created"));
        onDone();
      },
      onError: (error: unknown) => toast.error(labels.error(error)),
    };
    if (section) update.mutate({ id: section.id, body }, options);
    else create.mutate({ track, ...body }, options);
  };

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-3">
      <div className="grid gap-3 md:grid-cols-2">
        <Field id={`${prefix}-title`} label={t("name")} error={missing ? t("required") : undefined}>
          <Input
            id={`${prefix}-title`}
            value={title}
            aria-invalid={missing}
            onChange={(event) => {
              setTitle(event.target.value);
              setMissing(false);
            }}
          />
        </Field>
        <Field id={`${prefix}-titleRu`} label={t("nameRu")}>
          <Input id={`${prefix}-titleRu`} value={titleRu} onChange={(event) => setTitleRu(event.target.value)} />
        </Field>
      </div>
      <Field id={`${prefix}-description`} label={t("description")}>
        <Textarea
          id={`${prefix}-description`}
          rows={2}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
        />
      </Field>
      <div className="flex gap-2">
        <Button type="submit" intent="primary" disabled={isPending} aria-busy={isPending}>
          {isPending ? t("saving") : t(section ? "save" : "create")}
        </Button>
        <Button onClick={onDone} disabled={isPending}>
          {tCommon("cancel")}
        </Button>
      </div>
    </form>
  );
};
