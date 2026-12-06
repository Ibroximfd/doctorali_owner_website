"use client";

import { ThumbsDown, ThumbsUp } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/shared/ui/button";
import { Card, CardBody, CardHeader } from "@/shared/ui/card";
import { Field, Textarea } from "@/shared/ui/input";

import { useLessonFeedback } from "../hooks/use-academy";

/** 194 §3: izoh 500 belgigacha. */
const COMMENT_MAX = 500;

/** «Bu dars foydali bo'ldimi?» — odam boshiga har darsga bitta, qayta yuborilsa almashadi. */
export const LessonFeedback = ({ lessonId }: { lessonId: number }) => {
  const t = useTranslations("academy.lesson");
  const feedback = useLessonFeedback();
  const [helpful, setHelpful] = useState<boolean | null>(null);
  const [comment, setComment] = useState("");
  const [sent, setSent] = useState(false);
  const commentId = `lesson-${lessonId}-comment`;

  const submit = () => {
    if (helpful === null) return;
    feedback.mutate(
      { lessonId, helpful, comment },
      {
        onSuccess: () => {
          setSent(true);
          toast.success(t("feedbackThanks"));
        },
        onError: () => toast.error(t("feedbackError")),
      },
    );
  };

  return (
    <Card>
      <CardHeader title={t("feedbackTitle")} />
      <CardBody className="flex flex-col gap-3">
        <div role="group" aria-label={t("feedbackTitle")} className="flex gap-2">
          <Button
            aria-pressed={helpful === true}
            intent={helpful === true ? "primary" : "outline"}
            onClick={() => {
              setHelpful(true);
              setSent(false);
            }}
          >
            <ThumbsUp aria-hidden />
            {t("feedbackYes")}
          </Button>
          <Button
            aria-pressed={helpful === false}
            intent={helpful === false ? "primary" : "outline"}
            onClick={() => {
              setHelpful(false);
              setSent(false);
            }}
          >
            <ThumbsDown aria-hidden />
            {t("feedbackNo")}
          </Button>
        </div>
        {helpful !== null ? (
          <>
            <Field id={commentId} label={t("feedbackComment")}>
              <Textarea
                id={commentId}
                rows={3}
                maxLength={COMMENT_MAX}
                value={comment}
                placeholder={t("feedbackCommentPlaceholder")}
                onChange={(event) => {
                  setComment(event.target.value);
                  setSent(false);
                }}
              />
            </Field>
            <Button
              intent="primary"
              className="self-start"
              disabled={feedback.isPending || sent}
              aria-busy={feedback.isPending}
              onClick={submit}
            >
              {feedback.isPending ? t("feedbackSending") : sent ? t("feedbackSent") : t("feedbackSend")}
            </Button>
          </>
        ) : null}
      </CardBody>
    </Card>
  );
};
