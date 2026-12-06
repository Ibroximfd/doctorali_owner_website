import { createProxy } from "@/shared/lib/bff-proxy.server";

/**
 * BFF `/api/academy/*` — «Qo'llanma» o'qish yo'llari owner tokeni bilan (hujjat 194 §10.1).
 * Ixtiyoriy catch-all: bosh sahifa — `GET /api/academy/` (yo'lsiz ildiz).
 */
const handle = createProxy("/api/academy/");

export const GET = handle;
export const POST = handle;
export const PUT = handle;
export const PATCH = handle;
export const DELETE = handle;

export const dynamic = "force-dynamic";
