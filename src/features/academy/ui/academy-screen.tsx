"use client";

import { useSelectedLesson } from "../hooks/use-academy";
import { AcademyHome } from "./academy-home";
import { AcademyTabs } from "./academy-tabs";
import { LessonView } from "./lesson-view";

/** «Qo'llanma» → «Darslar»: bosh sahifa yoki ochiq dars (`?dars=`, havola ulashiladi). */
export const AcademyScreen = () => {
  const [lessonId, setLessonId] = useSelectedLesson();
  // dars ochilganda sahifa boshidan ko'rinsin; «orqaga» bosh sahifaga qaytaradi
  const open = (id: number) => {
    void setLessonId(id, { history: "push" });
    window.scrollTo({ top: 0 });
  };

  return (
    <>
      <AcademyTabs active="lessons" />
      {lessonId === null ? (
        <AcademyHome onOpen={open} />
      ) : (
        <LessonView key={lessonId} lessonId={lessonId} onOpen={open} onBack={() => void setLessonId(null)} />
      )}
    </>
  );
};
