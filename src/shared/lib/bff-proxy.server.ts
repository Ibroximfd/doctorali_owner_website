import "server-only";

import { type NextRequest } from "next/server";

import { LOCALE_COOKIE } from "@/i18n/locales";

import { serverEnv } from "@/shared/config/env.server";

import {
  backendFetch,
  clientInfoOf,
  errorResponse,
  refreshAccess,
  relay,
  relayFile,
  type RawBody,
} from "./backend.server";
import { clearSession, readSession, writeSession } from "./session.server";

/**
 * BFF: brauzer `/api/owner/…`, `/api/sklad/…` yoki `/api/academy/…` ga murojaat qiladi, bu yerda httpOnly
 * cookie dagi token `Authorization: Bearer` ga aylanadi va so'rov backendning o'sha yo'liga
 * uzatiladi (owner tokeni `/api/sklad/*` ga ham o'tadi — v2 §2.10; `/api/academy/*` ga ham — hujjat 194 §10.1). Token muddati tugagan
 * bo'lsa bir marta yangilanib, so'rov qayta yuboriladi.
 */

/** `path` yo'q — ixtiyoriy catch-all ildizi (`/api/academy/` — «Qo'llanma» bosh sahifasi). */
type RouteContext = { params: Promise<{ path?: string[] }> };

const SAFE_SEGMENT = /^[\w.~-]+$/;
/** `.` va `..` — `fetch` ularni yo'lga aylantiradi va so'rov prefiksdan chiqib ketadi. */
const DOT_SEGMENT = /^\.+$/;

const isMultipart = (request: NextRequest): boolean =>
  request.headers.get("content-type")?.startsWith("multipart/form-data") ?? false;

/**
 * Demo rejimda fayl backendga ketmaydi: namuna baza maydonlarni oddiy obyekt sifatida oladi
 * (fayl — faqat nomi, turi va hajmi).
 */
const formToObject = async (request: NextRequest): Promise<Record<string, unknown>> => {
  const form = await request.formData();
  const result: Record<string, unknown> = {};
  for (const [key, value] of form.entries())
    result[key] =
      typeof value === "string" ? value : { name: value.name, type: value.type, size: value.size };
  return result;
};

/** Fayl yuklash: tana baytlari va chegara (`boundary`) bilan asl `content-type` — o'zgarishsiz. */
const readRaw = async (request: NextRequest): Promise<RawBody> => ({
  bytes: await request.arrayBuffer(),
  contentType: request.headers.get("content-type") ?? "multipart/form-data",
});

const readBody = async (request: NextRequest): Promise<unknown> => {
  if (request.method === "GET" || request.method === "HEAD") return undefined;
  if (isMultipart(request)) return serverEnv.isDemo ? formToObject(request) : undefined;
  const text = await request.text();
  if (text === "") return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
};

export type ProxyPrefix = "/api/owner/" | "/api/sklad/" | "/api/academy/";

export const createProxy = (prefix: ProxyPrefix) =>
  async function handle(request: NextRequest, context: RouteContext): Promise<Response> {
    const { path = [] } = await context.params;
    if (!path.every((segment) => SAFE_SEGMENT.test(segment) && !DOT_SEGMENT.test(segment)))
      return errorResponse(400, "invalid_path");

    const session = await readSession();
    if (session.access === null && session.refresh === null) return errorResponse(401, "unauthorized");

    // Django yo'llari `/` bilan tugaydi — Next uni `params` dan olib tashlaydi; ildiz — prefiksning o'zi.
    const relativePath = path.length === 0 ? "" : `${path.join("/")}/`;
    const raw = isMultipart(request) && !serverEnv.isDemo ? await readRaw(request) : undefined;
    const body = raw ? undefined : await readBody(request);

    const forward = (access: string | null) =>
      backendFetch(`${prefix}${relativePath}`, {
        method: request.method,
        body,
        raw,
        access,
        search: request.nextUrl.search,
        lang: request.cookies.get(LOCALE_COOKIE)?.value,
        client: clientInfoOf(request),
      });

    try {
      let response = session.access === null ? null : await forward(session.access);

      if (response === null || response.status === 401) {
        if (session.refresh === null) {
          await clearSession();
          return errorResponse(401, "unauthorized");
        }
        const renewed = await refreshAccess(session.refresh);
        // Backend vaqtincha javob bermasa sessiya saqlanadi — faqat refresh yaroqsiz bo'lsa chiqariladi.
        if (renewed.kind === "unavailable") return errorResponse(502, "backend_unreachable");
        if (renewed.kind === "expired") {
          await clearSession();
          return errorResponse(401, "unauthorized");
        }
        await writeSession(renewed.tokens);
        response = await forward(renewed.tokens.access);
      }
      // Fayl (AI ilovasi) — JSON emas, ikkilik oqim.
      if (response.ok && relativePath.endsWith("/file/")) return relayFile(response);
      return await relay(response);
    } catch {
      return errorResponse(502, "backend_unreachable");
    }
  };
