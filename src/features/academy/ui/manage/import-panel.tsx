"use client";

import { FileJson } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/shared/ui/button";
import { Card, CardBody, CardHeader } from "@/shared/ui/card";
import { Field, Textarea } from "@/shared/ui/input";
import { KvList } from "@/shared/ui/kv-list";

import { useImportManifest } from "../../hooks/use-manage";
import type { ImportResult } from "../../model/manage.schema";
import { useAcademyLabels } from "../use-labels";

/**
 * Ssenariylardan tayyorlangan ro'yxatni kiritish (183 B.5, 194 §7): hamma bo'lim va dars qoralama
 * bo'lib qo'shiladi; mavjud kod yangilanadi — holati va videosi tegilmaydi.
 */
export const ImportPanel = () => {
  const t = useTranslations("academy.manage.import");
  const labels = useAcademyLabels();
  const run = useImportManifest();
  const [text, setText] = useState("");
  const [invalid, setInvalid] = useState(false);
  const fileId = useId();

  const submit = () => {
    let manifest: unknown;
    try {
      manifest = JSON.parse(text);
    } catch {
      setInvalid(true);
      return;
    }
    run.mutate(manifest, {
      onSuccess: () => toast.success(t("done")),
      onError: (error) => toast.error(labels.error(error)),
    });
  };

  return (
    <div className="flex flex-col gap-3">
      <Card>
        <CardHeader title={t("title")} description={t("description")} />
        <CardBody className="flex flex-col gap-3">
          <input
            id={fileId}
            type="file"
            accept=".json,application/json"
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (!file) return;
              void file.text().then((content) => {
                setText(content);
                setInvalid(false);
              });
            }}
          />
          <Button asChild className="self-start">
            <label htmlFor={fileId}>
              <FileJson aria-hidden />
              {t("pick")}
            </label>
          </Button>
          <Field id="academy-import-text" label={t("paste")} error={invalid ? t("invalidJson") : undefined}>
            <Textarea
              id="academy-import-text"
              rows={8}
              value={text}
              aria-invalid={invalid}
              onChange={(event) => {
                setText(event.target.value);
                setInvalid(false);
              }}
              className="font-mono text-xs"
            />
          </Field>
          <Button
            intent="primary"
            className="self-start"
            disabled={text.trim() === "" || run.isPending}
            aria-busy={run.isPending}
            onClick={submit}
          >
            {run.isPending ? t("running") : t("run")}
          </Button>
        </CardBody>
      </Card>
      {run.data ? <ImportSummary result={run.data} /> : null}
    </div>
  );
};

const ImportSummary = ({ result }: { result: ImportResult }) => {
  const t = useTranslations("academy.manage.import");

  return (
    <Card>
      <CardHeader title={t("result")} />
      <CardBody className="flex flex-col gap-3">
        <KvList
          rows={[
            { key: "sections", label: t("sections"), value: t("sectionsValue", result.sections) },
            {
              key: "lessons",
              label: t("lessons"),
              value: t("lessonsValue", { created: result.lessons.created, updated: result.lessons.updated }),
            },
          ]}
        />
        {result.lessons.skipped.length > 0 ? (
          <div>
            <p className="text-ink-2 text-xs font-semibold">
              {t("skippedTitle", { count: result.lessons.skipped.length })}
            </p>
            <ul className="mt-1 flex flex-col gap-0.5 text-xs">
              {result.lessons.skipped.map((item, index) => (
                <li key={`${item.code}-${index}`}>{t("skippedRow", { code: item.code, reason: item.reason })}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </CardBody>
    </Card>
  );
};
