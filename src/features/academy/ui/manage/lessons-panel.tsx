"use client";

import { ArrowDown, ArrowUp, Plus, TriangleAlert } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useState } from "react";
import { toast } from "sonner";

import { Banner } from "@/shared/ui/banner";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { DataTable, type Column } from "@/shared/ui/data-table";
import { Field, Select } from "@/shared/ui/input";
import { Pill } from "@/shared/ui/pill";
import { EmptyState, NoResults, QueryState, TableSkeleton } from "@/shared/ui/states";

import {
  useBulkLessons,
  useEditedLesson,
  useManageFilters,
  useManageLessonsQuery,
  useReorderLessons,
  useSectionsQuery,
} from "../../hooks/use-manage";
import { formatClock, lessonStatusIntent, mediaStatusIntent, pickText } from "../../model/academy.rules";
import { ACADEMY_TRACKS } from "../../model/academy.schema";
import { currentMedia } from "../../model/lesson-form";
import {
  BULK_ACTIONS,
  LESSON_STATUSES,
  type BulkAction,
  type BulkResult,
  type ManageLesson,
  type ManageSection,
} from "../../model/manage.schema";
import { SearchBox } from "../search-box";
import { useAcademyLabels } from "../use-labels";

/** Darslar jadvali (194 §7): filtrlar, holat, video holati, ko'p tanlab amal, bo'lim ichida tartib. */
export const LessonsPanel = () => {
  const t = useTranslations("academy.manage");
  const { filters, setFilters } = useManageFilters();
  const sections = useSectionsQuery().data ?? [];
  const { open } = useEditedLesson();
  const params = {
    ...(filters.track ? { track: filters.track } : {}),
    ...(filters.section ? { section: filters.section } : {}),
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.q ? { q: filters.q } : {}),
  };
  const lessons = useManageLessonsQuery(params);
  const [selected, setSelected] = useState<readonly number[]>([]);
  const [skipped, setSkipped] = useState<BulkResult["skipped"]>([]);
  const isFiltered = Object.keys(params).length > 0;
  const commitSearch = useCallback((next: string) => void setFilters({ q: next || null }), [setFilters]);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-2">
        <Filters sections={sections} />
        <SearchBox
          id="academy-manage-search"
          label={t("filters.search")}
          placeholder={t("filters.searchPlaceholder")}
          value={filters.q}
          onCommit={commitSearch}
          className="min-w-0 flex-1 md:max-w-xs"
        />
        <Button intent="primary" className="md:ml-auto" onClick={() => open("new")}>
          <Plus aria-hidden />
          {t("newLesson")}
        </Button>
      </div>

      {selected.length > 0 ? (
        <BulkBar
          ids={selected}
          onDone={(result) => {
            setSelected([]);
            setSkipped(result.skipped);
          }}
          onClear={() => setSelected([])}
        />
      ) : null}
      {skipped.length > 0 ? <SkippedList skipped={skipped} onClose={() => setSkipped([])} /> : null}

      <Card>
        <QueryState
          query={lessons}
          skeleton={<TableSkeleton />}
          isEmpty={(rows) => rows.length === 0}
          empty={
            isFiltered ? (
              <NoResults
                query={filters.q || undefined}
                onClear={() => void setFilters({ track: null, section: null, status: null, q: null })}
              />
            ) : (
              <EmptyState title={t("emptyTitle")} description={t("emptyDescription")} />
            )
          }
        >
          {(rows) => (
            <LessonsTable
              rows={rows}
              sections={sections}
              selected={selected}
              onSelect={setSelected}
              reorderSection={filters.section && !filters.q && !filters.status ? filters.section : null}
            />
          )}
        </QueryState>
      </Card>
    </div>
  );
};

const Filters = ({ sections }: { sections: readonly ManageSection[] }) => {
  const t = useTranslations("academy.manage");
  const labels = useAcademyLabels();
  const locale = useLocale();
  const { filters, setFilters } = useManageFilters();
  // bo'lim tanlovi tanlangan yo'nalish ichida (ro'yxat tartibi — serverniki)
  const trackSections = filters.track ? sections.filter((section) => section.track === filters.track) : sections;

  return (
    <>
      <Field id="academy-filter-track" label={t("filters.track")} className="w-full md:w-48">
        <Select
          id="academy-filter-track"
          value={filters.track ?? ""}
          onChange={(event) => void setFilters({ track: event.target.value || null, section: null })}
        >
          <option value="">{t("filters.allTracks")}</option>
          {ACADEMY_TRACKS.map((track) => (
            <option key={track} value={track}>
              {labels.track(track)}
            </option>
          ))}
        </Select>
      </Field>
      <Field id="academy-filter-section" label={t("filters.section")} className="w-full md:w-56">
        <Select
          id="academy-filter-section"
          value={filters.section === null ? "" : String(filters.section)}
          onChange={(event) =>
            void setFilters({ section: event.target.value ? Number(event.target.value) : null })
          }
        >
          <option value="">{t("filters.allSections")}</option>
          {trackSections.map((section) => (
            <option key={section.id} value={section.id}>
              {pickText(locale, section.title, section.titleRu)}
            </option>
          ))}
        </Select>
      </Field>
      <Field id="academy-filter-status" label={t("filters.status")} className="w-full md:w-40">
        <Select
          id="academy-filter-status"
          value={filters.status ?? ""}
          onChange={(event) => {
            const value = LESSON_STATUSES.find((status) => status === event.target.value) ?? null;
            void setFilters({ status: value });
          }}
        >
          <option value="">{t("filters.allStatuses")}</option>
          {LESSON_STATUSES.map((status) => (
            <option key={status} value={status}>
              {labels.lessonStatus(status)}
            </option>
          ))}
        </Select>
      </Field>
    </>
  );
};

type LessonsTableProps = {
  rows: readonly ManageLesson[];
  sections: readonly ManageSection[];
  selected: readonly number[];
  onSelect: (ids: readonly number[]) => void;
  /** Bo'lim tanlangan va boshqa filtr yo'q — tartibni o'zgartirish mumkin. */
  reorderSection: number | null;
};

const LessonsTable = ({ rows, sections, selected, onSelect, reorderSection }: LessonsTableProps) => {
  const t = useTranslations("academy.manage");
  const labels = useAcademyLabels();
  const locale = useLocale();
  const { open } = useEditedLesson();
  const reorder = useReorderLessons();
  const allIds = rows.map((row) => row.id);
  const allSelected = allIds.length > 0 && allIds.every((id) => selected.includes(id));
  const sectionTitle = (id: number | null) => {
    const section = sections.find((item) => item.id === id);
    return section ? pickText(locale, section.title, section.titleRu) : "—";
  };
  const toggle = (id: number) =>
    onSelect(selected.includes(id) ? selected.filter((item) => item !== id) : [...selected, id]);

  /** Qo'shnisi bilan o'rin almashadi — yangi tartib serverga, ro'yxat qayta so'raladi. */
  const move = (index: number, delta: -1 | 1) => {
    if (reorderSection === null) return;
    const ids = [...allIds];
    const target = index + delta;
    const current = ids[index];
    const other = ids[target];
    if (current === undefined || other === undefined) return;
    ids[index] = other;
    ids[target] = current;
    reorder.mutate(
      { section: reorderSection, ids },
      { onError: (error) => toast.error(labels.error(error)) },
    );
  };

  const columns: Column<ManageLesson>[] = [
    {
      id: "select",
      header: t("columns.select"),
      cell: (row) => (
        <input
          type="checkbox"
          aria-label={t("selectRow", { code: row.code })}
          checked={selected.includes(row.id)}
          onChange={() => toggle(row.id)}
          // qator o'zi bosiladigan (dars oynasi) — belgilash uni ochmasin
          onClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => event.stopPropagation()}
          className="accent-accent size-4"
        />
      ),
    },
    ...(reorderSection === null
      ? []
      : [
          {
            id: "order",
            header: t("columns.order"),
            cell: (row: ManageLesson, index: number) => (
              <span className="inline-flex gap-1">
                <Button
                  size="icon"
                  intent="ghost"
                  className="size-7"
                  aria-label={t("moveUp", { code: row.code })}
                  disabled={index === 0 || reorder.isPending}
                  onKeyDown={(event) => event.stopPropagation()}
                  onClick={(event) => {
                    event.stopPropagation();
                    move(index, -1);
                  }}
                >
                  <ArrowUp aria-hidden />
                </Button>
                <Button
                  size="icon"
                  intent="ghost"
                  className="size-7"
                  aria-label={t("moveDown", { code: row.code })}
                  disabled={index === rows.length - 1 || reorder.isPending}
                  onKeyDown={(event) => event.stopPropagation()}
                  onClick={(event) => {
                    event.stopPropagation();
                    move(index, 1);
                  }}
                >
                  <ArrowDown aria-hidden />
                </Button>
              </span>
            ),
          } satisfies Column<ManageLesson>,
        ]),
    { id: "code", header: t("columns.code"), cell: (row) => <span className="num font-semibold">{row.code}</span> },
    {
      id: "title",
      header: t("columns.title"),
      primary: true,
      cell: (row) => <span className="whitespace-normal">{pickText(locale, row.title, row.titleRu) || "—"}</span>,
    },
    { id: "section", header: t("columns.section"), cell: (row) => sectionTitle(row.sectionId) },
    {
      id: "status",
      header: t("columns.status"),
      cell: (row) => <Pill intent={lessonStatusIntent(row.status)}>{labels.lessonStatus(row.status)}</Pill>,
    },
    { id: "video", header: t("columns.video"), cell: (row) => <MediaCell lesson={row} /> },
    {
      id: "duration",
      header: t("columns.duration"),
      align: "right",
      numeric: true,
      cell: (row) => formatClock(row.durationSec),
    },
  ];

  return (
    <>
      <label className="text-ink-3 flex items-center gap-2 px-5.5 pt-3 text-xs">
        <input
          type="checkbox"
          checked={allSelected}
          onChange={() => onSelect(allSelected ? [] : allIds)}
          className="accent-accent size-4"
        />
        {t("selectAll")}
      </label>
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(row) => String(row.id)}
        onRowClick={(row) => open(row.id)}
        rowLabel={(row) => row.code}
        isRowSelected={(row) => selected.includes(row.id)}
      />
    </>
  );
};

const MediaCell = ({ lesson }: { lesson: ManageLesson }) => {
  const t = useTranslations("academy.manage");
  const labels = useAcademyLabels();
  const media = currentMedia(lesson.media);
  if (!media) return <span className="text-ink-3 text-xs">{t("mediaStatus.none")}</span>;

  return (
    <span className="inline-flex flex-col items-start gap-0.5">
      <Pill intent={mediaStatusIntent(media.status)}>{labels.mediaStatus(media.status, media.progress)}</Pill>
      {media.status === "failed" ? (
        <span className="text-crit text-2xs whitespace-normal">{labels.mediaError(media.errorCode)}</span>
      ) : null}
    </span>
  );
};

const BulkBar = ({
  ids,
  onDone,
  onClear,
}: {
  ids: readonly number[];
  onDone: (result: BulkResult) => void;
  onClear: () => void;
}) => {
  const t = useTranslations("academy.manage");
  const labels = useAcademyLabels();
  const bulk = useBulkLessons();
  const run = (action: BulkAction) =>
    bulk.mutate(
      { action, ids },
      {
        onSuccess: (result) => {
          if (result.done.length > 0) toast.success(t("bulk.done", { count: result.done.length }));
          onDone(result);
        },
        onError: (error) => toast.error(labels.error(error)),
      },
    );

  return (
    <div
      role="region"
      aria-label={t("selected", { count: ids.length })}
      className="bg-accent-soft flex flex-wrap items-center gap-2 rounded-2xl px-4 py-2.5"
    >
      <span className="text-sm font-semibold">{t("selected", { count: ids.length })}</span>
      {BULK_ACTIONS.map((action) => (
        <Button
          key={action}
          size="sm"
          intent={action === "publish" ? "primary" : "outline"}
          disabled={bulk.isPending}
          onClick={() => run(action)}
        >
          {t(`bulk.${action}`)}
        </Button>
      ))}
      <Button size="sm" intent="ghost" className="ml-auto" onClick={onClear}>
        {t("bulk.clear")}
      </Button>
    </div>
  );
};

/** O'tkazib yuborilgan darslar — sababi matn bilan (194 §7). */
const SkippedList = ({ skipped, onClose }: { skipped: BulkResult["skipped"]; onClose: () => void }) => {
  const t = useTranslations("academy.manage");
  const labels = useAcademyLabels();

  return (
    <Banner
      icon={TriangleAlert}
      action={
        <Button size="sm" intent="ghost" onClick={onClose}>
          {t("bulk.dismiss")}
        </Button>
      }
    >
      <p className="font-semibold">{t("bulk.skippedTitle", { count: skipped.length })}</p>
      <ul className="mt-1 flex flex-col gap-0.5 text-xs">
        {skipped.map((item, index) => (
          <li key={`${item.id ?? "x"}-${index}`}>
            {t("skipRow", { code: item.lessonCode ?? `#${item.id ?? "?"}`, reason: labels.skipReason(item.code) })}
          </li>
        ))}
      </ul>
    </Banner>
  );
};
