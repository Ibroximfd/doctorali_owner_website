"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { formatNumber } from "@/shared/lib/format";
import { Card } from "@/shared/ui/card";
import { DataTable, type Column } from "@/shared/ui/data-table";
import { Field, Input, Select } from "@/shared/ui/input";
import { EmptyState, QueryState, TableSkeleton } from "@/shared/ui/states";

import type { ReportParams } from "../../api/manage.api";
import { useReportQuery } from "../../hooks/use-manage";
import { pickText } from "../../model/academy.rules";
import { ACADEMY_TRACKS } from "../../model/academy.schema";
import type { ReportRow } from "../../model/manage.schema";
import { useAcademyLabels } from "../use-labels";

/** Hisobot (194 §7): faqat dars kesimida — kim ko'rgani ko'rsatilmaydi (183 G-6). */
export const ReportPanel = () => {
  const t = useTranslations("academy.manage.report");
  const labels = useAcademyLabels();
  const locale = useLocale();
  const [track, setTrack] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const params: ReportParams = {
    ...(track ? { track } : {}),
    ...(from ? { from } : {}),
    ...(to ? { to } : {}),
  };
  const report = useReportQuery(params);

  const columns: Column<ReportRow>[] = [
    { id: "code", header: t("columns.code"), cell: (row) => <span className="num font-semibold">{row.code}</span> },
    {
      id: "title",
      header: t("columns.title"),
      primary: true,
      cell: (row) => <span className="whitespace-normal">{pickText(locale, row.title, row.titleRu)}</span>,
    },
    { id: "viewers", header: t("columns.viewers"), align: "right", numeric: true, cell: (row) => formatNumber(row.viewers) },
    {
      id: "completed",
      header: t("columns.completed"),
      align: "right",
      numeric: true,
      cell: (row) => formatNumber(row.completed),
    },
    {
      id: "avg",
      header: t("columns.avg"),
      align: "right",
      numeric: true,
      cell: (row) => (row.avgWatchedPercent === null ? "—" : `${row.avgWatchedPercent}%`),
    },
    {
      id: "helpfulYes",
      header: t("columns.helpfulYes"),
      align: "right",
      numeric: true,
      cell: (row) => formatNumber(row.helpfulYes),
    },
    {
      id: "helpfulNo",
      header: t("columns.helpfulNo"),
      align: "right",
      numeric: true,
      cell: (row) => formatNumber(row.helpfulNo),
    },
  ];

  return (
    <div className="flex flex-col gap-3">
      <p className="text-ink-3 text-sm">{t("description")}</p>
      <div className="flex flex-wrap items-end gap-2">
        <Field id="academy-report-track" label={t("track")} className="w-full md:w-48">
          <Select id="academy-report-track" value={track} onChange={(event) => setTrack(event.target.value)}>
            <option value="">{t("allTracks")}</option>
            {ACADEMY_TRACKS.map((key) => (
              <option key={key} value={key}>
                {labels.track(key)}
              </option>
            ))}
          </Select>
        </Field>
        <Field id="academy-report-from" label={t("from")} className="w-full md:w-44">
          <Input id="academy-report-from" type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
        </Field>
        <Field id="academy-report-to" label={t("to")} className="w-full md:w-44">
          <Input id="academy-report-to" type="date" value={to} onChange={(event) => setTo(event.target.value)} />
        </Field>
      </div>
      <Card>
        <QueryState
          query={report}
          skeleton={<TableSkeleton />}
          isEmpty={(data) => data.lessons.length === 0}
          empty={<EmptyState title={t("emptyTitle")} description={t("emptyDescription")} />}
        >
          {(data) => <DataTable columns={columns} rows={data.lessons} rowKey={(row) => String(row.id)} />}
        </QueryState>
      </Card>
    </div>
  );
};
