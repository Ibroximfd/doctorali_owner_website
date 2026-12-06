import "server-only";

import { type NextRequest } from "next/server";

import { LOCALE_COOKIE } from "@/i18n/locales";

import { serverEnv } from "@/shared/config/env.server";
import { demoFetch } from "@/shared/demo/demo-backend.server";

import { clientInfoOf, errorResponse, refreshAccess, relay } from "./backend.server";
import { clearSession, readSession, writeSession } from "./session.server";

/**
 * Video bo'lagi (`PUT /api/owner/academy/uploads/{id}/`, hujjat 194 §3.4, §7.1) — oddiy BFF dan
 * farqli, tana xotiraga yig'ilmaydi: brauzerdan kelgan oqim backendga to'g'ridan uzatiladi va
 * sekin internetga uzun kutish beriladi. Oqim bir marta o'qiladi, shuning uchun token muddati
 * o'tgan bo'lsa (401) tana qayta yuborilmaydi: sessiya yangilanadi va klientga `503 upload_retry`
 * qaytadi — klient shu bo'lakni o'zi qayta yuboradi (takror bo'lak serverda xavfsiz).
 */

/** Bo'lak 8 MB — 3G da ham sig'sin. Klient taymauti ham shuncha (`CHUNK_TIMEOUT_MS`). */
export const UPLOAD_CHUNK_TIMEOUT_MS = 120_000;

const SAFE_SEGMENT = /^[\w-]+$/;

/** Uzatiladigan sarlavhalar — `content-length` saqlanadi (backend bo'lak hajmini tekshiradi). */
const FORWARDED_HEADERS = ["content-type", "content-length", "content-range"] as const;

/** Oqimli tana bilan `fetch` (Node/undici) `duplex: "half"` ni talab qiladi — `lib.dom` da bu maydon yo'q. */
type StreamingInit = RequestInit & { duplex: "half" };

const forwardHeaders = (request: NextRequest, access: string): Headers => {
  const headers = new Headers({ accept: "application/json", authorization: `Bearer ${access}` });
  for (const name of FORWARDED_HEADERS) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  const lang = request.cookies.get(LOCALE_COOKIE)?.value;
  if (lang) headers.set("x-lang", lang);
  const client = clientInfoOf(request);
  if (client.ip) headers.set("x-forwarded-for", client.ip);
  if (client.userAgent) headers.set("user-agent", client.userAgent);
  return headers;
};

/**
 * Namuna rejimi: fayl hech qayerga ketmaydi — bo'lak hajmi va `Content-Range` namuna bazaga
 * oddiy obyekt bo'lib boradi.
 */
const demoChunk = async (request: NextRequest, path: string): Promise<Response> => {
  const bytes = (await request.arrayBuffer()).byteLength;
  return relay(
    await demoFetch(path, {
      method: "PUT",
      body: { bytes, content_range: request.headers.get("content-range") ?? "" },
    }),
  );
};

/** Yaroqli token: yo'q bo'lsa yoki `force` — refresh bilan yangilanadi. */
const accessToken = async (force: boolean): Promise<string | Response> => {
  const session = await readSession();
  if (session.access !== null && !force) return session.access;
  if (session.refresh === null) {
    await clearSession();
    return errorResponse(401, "unauthorized");
  }
  const renewed = await refreshAccess(session.refresh);
  if (renewed.kind === "unavailable") return errorResponse(502, "backend_unreachable");
  if (renewed.kind === "expired") {
    await clearSession();
    return errorResponse(401, "unauthorized");
  }
  await writeSession(renewed.tokens);
  return renewed.tokens.access;
};

export const streamUploadChunk = async (request: NextRequest, uploadId: string): Promise<Response> => {
  if (!SAFE_SEGMENT.test(uploadId)) return errorResponse(400, "invalid_path");
  const path = `/api/owner/academy/uploads/${uploadId}/`;
  if (serverEnv.isDemo) return demoChunk(request, path);
  if (request.body === null) return errorResponse(400, "validation_error");

  const access = await accessToken(false);
  if (access instanceof Response) return access;

  const init: StreamingInit = {
    method: "PUT",
    headers: forwardHeaders(request, access),
    body: request.body,
    duplex: "half",
    cache: "no-store",
    signal: AbortSignal.timeout(UPLOAD_CHUNK_TIMEOUT_MS),
  };

  try {
    const response = await fetch(`${serverEnv.backendOrigin}${path}`, init);
    if (response.status !== 401) return await relay(response);
    // tana sarflandi — sessiya yangilanadi, bo'lakni klient qayta yuboradi
    const renewed = await accessToken(true);
    if (renewed instanceof Response) return renewed;
    return errorResponse(503, "upload_retry");
  } catch {
    return errorResponse(502, "backend_unreachable");
  }
};
