/**
 * Frontend backenddan chaqiradigan BARCHA `GET /api/owner/*` endpointlar — yagona
 * ro'yxat. Shartnoma tekshirgichi (`npm run contract:check`) va hujjat shundan
 * foydalanadi; test har namuna endpoint shu yerda borligini kafolatlaydi.
 *
 * Sxemalar — ilovadagining o'zi: backend javobi shu yerda o'tsa, ekranda ham o'tadi.
 * Backend v2 (2026-10-31) jonli javoblari bilan solishtirilgan: `live.test.ts`.
 */
import type { z } from "zod";

import {
  academyHomeSchema,
  lessonDetailSchema,
  lessonListSchema,
} from "@/features/academy/model/academy.schema";
import {
  manageLessonListSchema,
  manageLessonSchema,
  manageSectionListSchema,
  mediaListSchema,
  mediaSchema,
  reportSchema,
  storageSchema,
  uploadStatusSchema,
} from "@/features/academy/model/manage.schema";
import {
  aiChatsSchema,
  aiMessagesPageSchema,
  aiStatusSchema,
  analysisSchema,
  draftsSchema,
  usageSchema,
} from "@/features/ai/model/ai.schema";
import { analyticsSchema } from "@/features/analytics/model/analytics.schema";
import { userSchema } from "@/features/auth/model/auth.schema";
import { channelsSchema, messagesPageSchema } from "@/features/chats/model/chats.schema";
import { districtChangesSchema } from "@/features/districts/model/districts.schema";
import {
  auditSchema,
  catalogSchema,
  performanceSchema,
  seatsSchema,
  structureSchema,
} from "@/features/filials/model/filials.schema";
import { financeSchema } from "@/features/finance/model/finance.schema";
import { appV2Schema } from "@/features/mobile-app/model/mobile-app.schema";
import { overviewSchema } from "@/features/overview/model/overview.schema";
import {
  couriersDataSchema,
  logistsDataSchema,
  operatorsDataSchema,
} from "@/features/ratings/model/ratings.schema";
import { sessionsResponseSchema } from "@/features/settings/model/settings.schema";
import { salesOperatorsSchema } from "@/features/staff/model/sales-operators";
import { productsSchema } from "@/features/warehouse/model/products.schema";
import {
  documentSchema,
  itemsSchema,
  ledgerSchema,
  ledgerSummarySchema,
  overviewSchema as skladOverviewSchema,
  skladSchema,
  skladsSchema,
  stockSchema,
} from "@/features/warehouse/model/warehouse.schema";
import { metaSchema } from "@/shared/meta/meta.schema";

export type Query = Record<string, string>;

/** Yo'ldagi `:id` qayerdan olinadi: boshqa endpoint javobidan birinchi yozuv. */
type IdSource = { path: string; query: Query; pick: (json: unknown) => string[] };

export type ContractEndpoint = {
  section: string;
  /** `/api/owner/` ga nisbatan, `/` bilan tugaydi. */
  path: string;
  /** `envelope` — `{period, compare, filials, generated_at, freshness, data}`; `plain` — konvertsiz. */
  shape: "envelope" | "plain";
  schema: z.ZodTypeAny;
  /** Global filtr (`period`, `date_from`, `date_to`, `compare`, `filial`) qabul qiladimi. */
  scoped: boolean;
  /** Filtrdan tashqari doimiy parametrlar (frontend aynan shularni yuboradi). */
  query?: Query;
  /** Bir nechta qiymat bilan chaqiriladigan parametr (har biri alohida tekshiriladi). */
  variants?: Query[];
  idSource?: IdSource;
  /**
   * Yozuv faqat amal davomida bor (masalan, yuklash sessiyasi) — ro'yxati yo'q, `id` topilmaydi va
   * tekshiruv ataylab o'tkazib yuboriladi.
   */
  transient?: boolean;
  note?: string;
};

const SCOPED = { shape: "envelope", scoped: true } as const;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

/** Kartalar bitta yozuvda emas, bir nechtasida tekshiriladi — bo'sh maydonlar har yozuvda boshqacha. */
export const DETAIL_SAMPLE_SIZE = 25;

/** Konvert ichidagi ro'yxat yoki `{results}` dagi yozuvlarning `id` lari (ko'pi bilan `DETAIL_SAMPLE_SIZE`). */
const firstId =
  (field = "id") =>
  (json: unknown): string[] => {
    const holder = isRecord(json) && "data" in json ? json.data : json;
    const list: unknown = Array.isArray(holder) ? holder : isRecord(holder) ? holder.results : undefined;
    if (!Array.isArray(list)) return [];
    return list.slice(0, DETAIL_SAMPLE_SIZE).flatMap((item: unknown) => {
      const id = isRecord(item) ? item[field] : undefined;
      return typeof id === "string" || typeof id === "number" ? [String(id)] : [];
    });
  };

/** `{<key>: [{id}]}` ko'rinishidagi ro'yxat (`chats/`, `ai/chats/`) yozuvlarining `id` lari. */
const idsUnder =
  (key: string) =>
  (json: unknown): string[] => {
    const list: unknown = isRecord(json) ? json[key] : undefined;
    if (!Array.isArray(list)) return [];
    return list.slice(0, DETAIL_SAMPLE_SIZE).flatMap((item: unknown) => {
      const id = isRecord(item) ? item.id : undefined;
      return typeof id === "number" ? [String(id)] : [];
    });
  };

/** Sklad API yo'llari ro'yxatda `sklad-api/` bilan (namuna bazadagi nom) — haqiqiy URL `/api/sklad/…`. */
export const SKLAD_PREFIX = "sklad-api/";

/** «Qo'llanma» o'qish yo'llari `academy-api/` bilan — haqiqiy URL `/api/academy/…` (194 §3). */
export const ACADEMY_PREFIX = "academy-api/";

/** Ro'yxatdagi yo'l → backend URL yo'li. */
export const apiUrlOf = (path: string): string => {
  if (path.startsWith(SKLAD_PREFIX)) return `/api/sklad/${path.slice(SKLAD_PREFIX.length)}`;
  if (path.startsWith(ACADEMY_PREFIX)) return `/api/academy/${path.slice(ACADEMY_PREFIX.length)}`;
  return `/api/owner/${path}`;
};

/** Boshqaruv ro'yxatidagi darslarning video `id` lari (`media[]`, 194 §7). */
const mediaIdsOfLessons = (json: unknown): string[] => {
  const list: unknown = isRecord(json) && Array.isArray(json.results) ? json.results : json;
  if (!Array.isArray(list)) return [];
  return list
    .flatMap((lesson: unknown) => (isRecord(lesson) && Array.isArray(lesson.media) ? lesson.media : []))
    .flatMap((media: unknown) => {
      const id = isRecord(media) ? media.id : undefined;
      return typeof id === "number" ? [String(id)] : [];
    })
    .slice(0, DETAIL_SAMPLE_SIZE);
};

const SOURCE_VARIANTS: Query[] = [{}, { source: "app" }, { source: "operator" }];

export const CONTRACT_ENDPOINTS: readonly ContractEndpoint[] = [
  /* ---------- umumiy ---------- */
  { section: "Umumiy", path: "meta/", shape: "plain", schema: metaSchema, scoped: false },
  { section: "Umumiy", path: "me/", shape: "plain", schema: userSchema, scoped: false },
  { section: "Umumiy", path: "overview/v2/", ...SCOPED, schema: overviewSchema, note: "B-11" },

  /* ---------- tuzilma (v2 §2) ---------- */
  {
    section: "Filiallar",
    path: "structure/",
    shape: "plain",
    scoped: false,
    schema: structureSchema,
    note: "v2 §2.1",
  },
  {
    section: "Filiallar",
    path: "structure/audit/",
    shape: "plain",
    scoped: false,
    schema: auditSchema,
    query: { limit: "50" },
    note: "v2 §2.8",
  },
  {
    section: "Filiallar",
    path: "structure/products/",
    shape: "plain",
    scoped: false,
    schema: productsSchema,
    variants: [{}, { tracked: "true" }, { tracked: "false" }, { tracked: "true", filial: "none" }],
    note: "hujjat 142 §2.1 — mahsulot nazorati; `filial=<id>` yoki `none`, `q`",
  },
  {
    section: "Filiallar",
    path: "structure/permissions/",
    shape: "plain",
    scoped: false,
    schema: catalogSchema,
    note: "B-4",
  },
  {
    section: "Filiallar",
    path: "structure/filials/:id/seats/",
    shape: "plain",
    scoped: false,
    schema: seatsSchema,
    note: "B-5; `q` — qidiruv",
    idSource: { path: "structure/", query: {}, pick: firstId() },
  },
  { section: "Filiallar", path: "filials/performance/", ...SCOPED, schema: performanceSchema, note: "B-6" },

  /* ---------- moliya, analitika, ilova (v2) ---------- */
  {
    section: "Moliya",
    path: "finance/v2/",
    ...SCOPED,
    schema: financeSchema,
    note: "B-12; `source` pul zanjiriga qo'llanmaydi",
    variants: SOURCE_VARIANTS,
  },
  {
    section: "Analitika",
    path: "analytics/v2/",
    ...SCOPED,
    schema: analyticsSchema,
    note: "B-13; `source=app|operator`",
    variants: SOURCE_VARIANTS,
  },
  { section: "Ilova", path: "app/v2/", ...SCOPED, schema: appV2Schema, note: "B-14" },

  /* ---------- xodimlar (B-15: `staff/*` backendda yo'q) ---------- */
  {
    section: "Xodimlar",
    path: "sales/operators/",
    ...SCOPED,
    schema: salesOperatorsSchema,
    note: "B-15 — logistlar uchun manba yo'q",
  },

  /* ---------- sklad (`/api/sklad/*`, v2 §2.10) ---------- */
  { section: "Sklad", path: `${SKLAD_PREFIX}sklads/`, shape: "plain", scoped: false, schema: skladsSchema },
  {
    section: "Sklad",
    path: `${SKLAD_PREFIX}sklads/:id/`,
    shape: "plain",
    scoped: false,
    schema: skladSchema,
    note: "TZ 32 §S-3.2",
    idSource: { path: `${SKLAD_PREFIX}sklads/`, query: {}, pick: firstId() },
  },
  {
    section: "Sklad",
    path: `${SKLAD_PREFIX}items/`,
    shape: "plain",
    scoped: false,
    schema: itemsSchema,
    query: { pagination: "false" },
  },
  {
    section: "Sklad",
    path: `${SKLAD_PREFIX}stock/`,
    shape: "plain",
    scoped: false,
    schema: stockSchema,
    query: { pagination: "false" },
  },
  {
    section: "Sklad",
    path: `${SKLAD_PREFIX}overview/`,
    shape: "plain",
    scoped: false,
    schema: skladOverviewSchema,
  },
  {
    section: "Sklad",
    path: `${SKLAD_PREFIX}ledger/`,
    shape: "plain",
    scoped: false,
    schema: ledgerSchema,
    variants: [{}, { movement_type: "receipt" }, { page: "2", page_size: "20" }],
  },
  {
    section: "Sklad",
    path: `${SKLAD_PREFIX}ledger/summary/`,
    shape: "plain",
    scoped: false,
    schema: ledgerSummarySchema,
  },
  {
    section: "Sklad",
    path: `${SKLAD_PREFIX}documents/:id/`,
    shape: "plain",
    scoped: false,
    schema: documentSchema,
    idSource: {
      path: `${SKLAD_PREFIX}ledger/`,
      query: { movement_type: "receipt" },
      pick: (json) => {
        const results = isRecord(json) && Array.isArray(json.results) ? json.results : [];
        return results
          .flatMap((row: unknown) => {
            const source = isRecord(row) ? row.source : undefined;
            const id = isRecord(source) ? source.id : undefined;
            return typeof id === "number" ? [String(id)] : [];
          })
          .slice(0, DETAIL_SAMPLE_SIZE);
      },
    },
  },

  /* ---------- AI (v2 §8) ---------- */
  {
    section: "AI",
    path: "ai/status/",
    shape: "plain",
    scoped: false,
    schema: aiStatusSchema,
    note: "B-10",
  },
  { section: "AI", path: "ai/analysis/", shape: "plain", scoped: false, schema: analysisSchema },
  {
    section: "AI",
    path: "ai/chats/",
    shape: "plain",
    scoped: false,
    schema: aiChatsSchema,
    note: "TZ 32 §I-3",
  },
  {
    section: "AI",
    path: "ai/chats/:id/messages/",
    shape: "plain",
    scoped: false,
    schema: aiMessagesPageSchema,
    idSource: { path: "ai/chats/", query: {}, pick: idsUnder("chats") },
  },
  {
    section: "AI",
    path: "ai/drafts/",
    shape: "plain",
    scoped: false,
    schema: draftsSchema,
    note: "TZ 32 §C-2",
  },
  {
    section: "AI",
    path: "ai/usage/",
    shape: "plain",
    scoped: false,
    schema: usageSchema,
    note: "TZ 32 §I-4",
  },

  /* ---------- reytinglar (TZ 32 §A-3a) ---------- */
  { section: "Reytinglar", path: "ratings/couriers/", ...SCOPED, schema: couriersDataSchema },
  { section: "Reytinglar", path: "ratings/operators/", ...SCOPED, schema: operatorsDataSchema },
  { section: "Reytinglar", path: "ratings/logists/", ...SCOPED, schema: logistsDataSchema },
  // Bosh kuryerlar — logistlar bilan bir shakl (hujjat 58).
  { section: "Reytinglar", path: "ratings/chief-couriers/", ...SCOPED, schema: logistsDataSchema },

  /* ---------- tumanlar tarixi (bo'lim `logistics`) ---------- */
  {
    section: "Tumanlar tarixi",
    path: "logistics/district-changes/",
    shape: "plain",
    scoped: false,
    query: { page: "1", page_size: "50" },
    schema: districtChangesSchema,
  },

  /* ---------- rahbarlar bilan yozishma (TZ 32 §C-1) ---------- */
  { section: "Chatlar", path: "chats/", shape: "plain", scoped: false, schema: channelsSchema },
  {
    section: "Chatlar",
    path: "chats/:id/messages/",
    shape: "plain",
    scoped: false,
    schema: messagesPageSchema,
    idSource: { path: "chats/", query: {}, pick: idsUnder("chats") },
  },

  /* ---------- Qo'llanma — o'qish (`/api/academy/*`, 194 §3) ---------- */
  { section: "Qo'llanma", path: ACADEMY_PREFIX, shape: "plain", scoped: false, schema: academyHomeSchema },
  {
    section: "Qo'llanma",
    path: `${ACADEMY_PREFIX}lessons/`,
    shape: "plain",
    scoped: false,
    query: { limit: "500" },
    schema: lessonListSchema,
  },
  {
    section: "Qo'llanma",
    path: `${ACADEMY_PREFIX}lessons/:id/`,
    shape: "plain",
    scoped: false,
    schema: lessonDetailSchema,
    idSource: { path: `${ACADEMY_PREFIX}lessons/`, query: { limit: "500" }, pick: firstId() },
  },

  /* ---------- Qo'llanma — boshqaruv (`/api/owner/academy/*`, 194 §7) ---------- */
  { section: "Qo'llanma", path: "academy/sections/", shape: "plain", scoped: false, schema: manageSectionListSchema },
  { section: "Qo'llanma", path: "academy/lessons/", shape: "plain", scoped: false, schema: manageLessonListSchema },
  {
    section: "Qo'llanma",
    path: "academy/lessons/:id/",
    shape: "plain",
    scoped: false,
    schema: manageLessonSchema,
    idSource: { path: "academy/lessons/", query: {}, pick: firstId() },
  },
  {
    section: "Qo'llanma",
    path: "academy/lessons/:id/media/",
    shape: "plain",
    scoped: false,
    schema: mediaListSchema,
    idSource: { path: "academy/lessons/", query: {}, pick: firstId() },
  },
  {
    section: "Qo'llanma",
    path: "academy/media/:id/",
    shape: "plain",
    scoped: false,
    schema: mediaSchema,
    idSource: { path: "academy/lessons/", query: {}, pick: mediaIdsOfLessons },
  },
  { section: "Qo'llanma", path: "academy/report/", shape: "plain", scoped: false, schema: reportSchema },
  { section: "Qo'llanma", path: "academy/storage/", shape: "plain", scoped: false, schema: storageSchema },
  {
    section: "Qo'llanma",
    path: "academy/uploads/:id/",
    shape: "plain",
    scoped: false,
    schema: uploadStatusSchema,
    // yuklash sessiyasi faqat yuklash paytida bor — ro'yxati yo'q, tekshiruv o'tkazib yuboriladi
    idSource: { path: "academy/storage/", query: {}, pick: () => [] },
    transient: true,
    note: "faqat yuklash davomida (194 §7.1)",
  },

  /* ---------- sozlamalar ---------- */
  { section: "Sozlamalar", path: "sessions/", shape: "plain", scoped: false, schema: sessionsResponseSchema },
];

/** Global filtrning frontend yuboradigan tipik holatlari (`npm run contract:check -- --full`). */
export const SCOPE_MATRIX: readonly Query[] = [
  { period: "today", compare: "previous" },
  { period: "yesterday", compare: "previous" },
  { period: "7d", compare: "previous" },
  { period: "30d", compare: "previous" },
  { period: "month", compare: "previous" },
  { period: "prev_month", compare: "yoy" },
  { period: "year", compare: "none" },
  { period: "custom", date_from: "2026-07-01", date_to: "2026-09-28", compare: "previous" },
  { period: "30d", compare: "previous", filial: "1" },
  { period: "30d", compare: "previous", filial: "1,2" },
];

export const DEFAULT_SCOPE: Query = { period: "30d", compare: "previous" };
