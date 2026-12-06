import { type NextRequest } from "next/server";

import { createProxy } from "@/shared/lib/bff-proxy.server";
import { errorResponse } from "@/shared/lib/backend.server";
import { streamUploadChunk } from "@/shared/lib/upload-proxy.server";

/**
 * Video bo'laklab yuklash (hujjat 194 §3.4, §7.1). `PUT uploads/{id}/` — alohida oqimli yo'l
 * (`streamUploadChunk`): tana xotiraga yig'ilmaydi, uzun taymaut. Qolgan amallar (yaratish,
 * holat, yakunlash, bekor qilish) — oddiy JSON, umumiy BFF orqali.
 */

type Context = { params: Promise<{ path?: string[] }> };

const UPLOADS_PATH = ["academy", "uploads"] as const;
const ownerProxy = createProxy("/api/owner/");

const delegate = (request: NextRequest, context: Context): Promise<Response> =>
  ownerProxy(request, {
    params: context.params.then(({ path = [] }) => ({ path: [...UPLOADS_PATH, ...path] })),
  });

export const GET = delegate;
export const POST = delegate;
export const DELETE = delegate;

export const PUT = async (request: NextRequest, context: Context): Promise<Response> => {
  const { path = [] } = await context.params;
  const [uploadId, ...rest] = path;
  if (uploadId === undefined || rest.length > 0) return errorResponse(400, "invalid_path");
  return streamUploadChunk(request, uploadId);
};

export const dynamic = "force-dynamic";
