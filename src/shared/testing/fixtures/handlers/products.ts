import { tashkentDate } from "@/shared/lib/scope";

import type { MockContext } from "../engine";
import { locations } from "../sklad-state";
import {
  auditState,
  catalogProducts,
  filialsState,
  productGrant,
  productTracking,
  pushAudit,
  setProductGrant,
  setProductTracking,
} from "../structure-v2";
import { mockResponse, type MockHandler } from "../types";

/**
 * Mahsulot nazorati — hujjat 142 §2 (`/api/owner/structure/products/*`) shaklida, aynan. Holat
 * (nazorat, filial) server xotirasida (`structure-v2`): `items/`, AI va dopusk hisobi ham shuni ko'radi.
 * Xato kelishuvi: `{code, detail, fields?}`. Bitta mahsulot — bitta filial; asosiy filialga ham beriladi.
 */

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const fail = (status: number, code: string, detail: string, fields?: Record<string, unknown>) =>
  mockResponse(status, { code, detail, ...(fields ? { fields } : {}) });

const isCount = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 0;

const filialOf = (id: number | null) =>
  id === null ? undefined : filialsState().find((filial) => filial.id === id);

type Catalog = ReturnType<typeof catalogProducts>[number];

const productDto = (product: Catalog) => {
  const state = productTracking(product.id);
  const filial = state.tracking ? filialOf(productGrant(product.id)) : undefined;
  return {
    id: product.id,
    name: product.name,
    sku: `M-${product.id}`,
    is_active: true,
    tracking: state.tracking,
    tracking_since: state.tracking ? state.since : null,
    min_quantity: state.minQuantity,
    filial: filial ? { id: filial.id, name: filial.name } : null,
    grant_id: filial ? 1000 + product.id : null,
    unassigned: state.tracking && !filial,
  };
};
type ProductDto = ReturnType<typeof productDto>;

/** `items/` dagi shtrix-kod bilan bir xil (`handlers/sklad.ts`). */
const barcodeOf = (id: number) => `47800${id}`;

/** `q` (§2.1): nom bo'yicha qism, `M-<id>` yoki shtrix-kod — aniq. */
const matches = (row: ProductDto, q: string) => {
  const needle = q.trim().toLowerCase();
  return (
    needle === "" ||
    row.name.toLowerCase().includes(needle) ||
    row.sku.toLowerCase() === needle ||
    barcodeOf(row.id) === needle
  );
};

/** Nazoratdagilar oldin, keyin nom bo'yicha. */
const allRows = () =>
  catalogProducts()
    .map(productDto)
    .sort((a, b) => Number(b.tracking) - Number(a.tracking) || a.name.localeCompare(b.name));

const list = (ctx: MockContext) => {
  const tracked = ctx.searchParams.get("tracked");
  const filial = ctx.searchParams.get("filial");
  const q = ctx.searchParams.get("q") ?? "";
  if (tracked !== null && tracked !== "true" && tracked !== "false")
    return fail(400, "validation_error", "tracked — true yoki false", { tracked: ["true yoki false"] });
  if (filial !== null && filial !== "none" && !/^\d+$/.test(filial))
    return fail(400, "validation_error", "filial — son yoki none", { filial: ["Son yoki «none» bo'lsin"] });

  const rows = allRows();
  const trackedRows = rows.filter((row) => row.tracking);
  const unassigned = trackedRows.filter((row) => row.unassigned);
  return {
    items: rows.filter(
      (row) =>
        (tracked === null || String(row.tracking) === tracked) &&
        (filial === null || (filial === "none" ? row.filial === null : row.filial?.id === Number(filial))) &&
        matches(row, q),
    ),
    summary: {
      tracked: trackedRows.length,
      unassigned: unassigned.length,
      by_filial: filialsState().flatMap((item) => {
        const count = trackedRows.filter((row) => row.filial?.id === item.id).length;
        return count > 0 ? [{ filial_id: item.id, name: item.name, items: count }] : [];
      }),
    },
    unassigned_item_ids: unassigned.map((row) => row.id),
  };
};

const findProduct = (ctx: MockContext) =>
  catalogProducts().find((product) => product.id === Number(ctx.params.id));

const audit = (ctx: MockContext, action: string, endpoint: string, method: string, params: object) =>
  pushAudit({
    at: ctx.now.toISOString(),
    action,
    endpoint,
    method,
    status: 200,
    params: { ...params },
    user_id: 1,
    ip: "127.0.0.1",
  });

/** `opening` qatori: `{location_id, quantity}` yoki `{location_id, boxes, units}` — ikkalasi birga emas. */
const openingErrors = (opening: unknown): Record<string, unknown> | null => {
  if (opening === undefined) return null;
  if (!Array.isArray(opening)) return { opening: ["Massiv bo'lsin"] };
  for (const [index, row] of opening.entries()) {
    const at = (field: string, text: string) => ({ opening: { [index]: { [field]: [text] } } });
    if (!isRecord(row) || !locations().some((location) => location.id === row.location_id))
      return at("location_id", "Ombor topilmadi");
    const byQuantity = row.quantity !== undefined;
    const byBoxes = row.boxes !== undefined || row.units !== undefined;
    if (byQuantity === byBoxes) return at("quantity", "quantity yoki boxes/units — bittasi");
    const valid = byQuantity ? isCount(row.quantity) : isCount(row.boxes ?? 0) && isCount(row.units ?? 0);
    if (!valid) return at("quantity", "Butun musbat son bo'lsin");
  }
  return null;
};

/** Boshlang'ich qoldiq hujjati raqami: `BOSH-YYYYMMDD-NNN` (kun ichida tartib bilan). */
const openingDocument = (ctx: MockContext) => {
  const sequence = auditState().filter((row) => row.action === "structure.products.tracking_on").length;
  return {
    id: 900 + sequence,
    number: `BOSH-${tashkentDate(ctx.now).replaceAll("-", "")}-${String(sequence).padStart(3, "0")}`,
  };
};

/** §2.2: nazoratni yoqish va filialga berish — bitta tranzaksiya (xatoda hech narsa yozilmaydi). */
const turnOn = (ctx: MockContext) => {
  const product = findProduct(ctx);
  if (!product) return fail(404, "product_not_found", "Mahsulot topilmadi");
  const body = isRecord(ctx.body) ? ctx.body : {};
  const filialId = body.filial_id ?? null;
  if (filialId !== null && typeof filialId !== "number")
    return fail(400, "validation_error", "filial_id son bo'lsin", { filial_id: ["Son bo'lsin"] });
  if (body.min_quantity !== undefined && !isCount(body.min_quantity))
    return fail(400, "validation_error", "min_quantity noto'g'ri", {
      min_quantity: ["Butun musbat son bo'lsin"],
    });
  const opening = openingErrors(body.opening);
  if (opening) return fail(400, "validation_error", "opening noto'g'ri", opening);

  const current = productTracking(product.id);
  if (current.tracking) return fail(409, "tracking_on", "Nazorat allaqachon yoqilgan");
  const filial = filialOf(filialId);
  if (filialId !== null && (!filial || !filial.is_active))
    return fail(404, "filial_not_found", "Filial topilmadi yoki faol emas");
  const holder = productGrant(product.id);
  if (filial && holder !== null && holder !== filial.id)
    return fail(409, "grant_conflict", "Mahsulot boshqa filialda", { filial_id: holder });

  setProductTracking(product.id, {
    tracking: true,
    since: ctx.now.toISOString(),
    minQuantity: isCount(body.min_quantity) ? body.min_quantity : current.minQuantity,
  });
  if (filial) setProductGrant(product.id, filial.id);
  audit(
    ctx,
    "structure.products.tracking_on",
    `/api/owner/structure/products/${product.id}/tracking/on/`,
    "POST",
    {
      item_id: product.id,
      filial_id: filial?.id ?? null,
    },
  );
  return mockResponse(201, { ...productDto(product), document: openingDocument(ctx) });
};

/** §2.3: sabab majburiy; qoldiq va daftar qoladi, filial dopuski bekor bo'ladi. */
const turnOff = (ctx: MockContext) => {
  const product = findProduct(ctx);
  if (!product) return fail(404, "product_not_found", "Mahsulot topilmadi");
  const body = isRecord(ctx.body) ? ctx.body : {};
  const reason = typeof body.reason === "string" ? body.reason.trim() : "";
  if (reason === "") return fail(400, "reason_required", "Sababni yozing", { reason: ["Sabab majburiy"] });
  const current = productTracking(product.id);
  if (!current.tracking) return fail(409, "tracking_off", "Nazorat yoqilmagan");

  setProductTracking(product.id, { ...current, tracking: false, since: null });
  setProductGrant(product.id, null);
  audit(
    ctx,
    "structure.products.tracking_off",
    `/api/owner/structure/products/${product.id}/tracking/off/`,
    "POST",
    {
      item_id: product.id,
      reason,
    },
  );
  return productDto(product);
};

/** §2.4: berish, o'tkazish yoki bo'shatish (`null`) — mol qimirlamaydi, faqat kim ko'rishi o'zgaradi. */
const changeFilial = (ctx: MockContext) => {
  const product = findProduct(ctx);
  if (!product) return fail(404, "product_not_found", "Mahsulot topilmadi");
  const body = isRecord(ctx.body) ? ctx.body : {};
  const filialId = body.filial_id;
  if (filialId === undefined || (filialId !== null && typeof filialId !== "number"))
    return fail(400, "validation_error", "filial_id kaliti kerak", { filial_id: ["Son yoki null bo'lsin"] });
  if (!productTracking(product.id).tracking)
    return fail(409, "tracking_required_for_grant", "Mahsulot nazoratda emas");
  const filial = filialOf(filialId);
  if (filialId !== null && (!filial || !filial.is_active))
    return fail(404, "filial_not_found", "Filial topilmadi yoki faol emas");

  const from = productGrant(product.id);
  setProductGrant(product.id, filial?.id ?? null);
  audit(ctx, "structure.products.filial", `/api/owner/structure/products/${product.id}/filial/`, "PUT", {
    item_id: product.id,
    from,
    to: filial?.id ?? null,
  });
  return productDto(product);
};

export const productsHandlers: MockHandler[] = [
  { method: "GET", path: "structure/products/", resolve: list },
  { method: "POST", path: "structure/products/:id/tracking/on/", resolve: turnOn },
  { method: "POST", path: "structure/products/:id/tracking/off/", resolve: turnOff },
  { method: "PUT", path: "structure/products/:id/filial/", resolve: changeFilial },
];
