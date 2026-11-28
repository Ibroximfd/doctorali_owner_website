import { afterEach, describe, expect, it } from "vitest";

import { parseJson } from "@/shared/lib/envelope";
import { resetStructure } from "@/shared/testing/fixtures/structure-v2";
import { mockGet, mockSend } from "@/shared/testing/mock-api";

import {
  NO_PRODUCT_FILTERS,
  conflictHolder,
  fieldErrors,
  filialChangeKind,
  firstText,
  isProductFiltered,
  openingLocations,
  productQuery,
  productState,
  productToastCode,
  toTrackingOnRequest,
} from "./products.rules";
import {
  productSchema,
  productsSchema,
  trackingOffFormSchema,
  trackingOnFormSchema,
  trackingOnResultSchema,
} from "./products.schema";
import { itemsSchema, skladsSchema } from "./warehouse.schema";

const PATH = "structure/products/";
const list = (query: Record<string, string> = {}) => parseJson(productsSchema, mockGet(PATH, query));
const send = (method: "POST" | "PUT", path: string, body: unknown) =>
  mockSend(method, `${PATH}${path}`, body);

describe("hujjat 142 §2.1 — products list contract", () => {
  it("reads the documented sample: a granted row and an unassigned one", () => {
    const parsed = parseJson(productsSchema, {
      items: [
        {
          id: 5,
          name: "Qora sedana yog'i",
          sku: "M-5",
          is_active: true,
          tracking: true,
          tracking_since: "2026-11-21T00:00:00+05:00",
          min_quantity: 10,
          filial: { id: 2, name: "Qo'qon 1" },
          grant_id: 41,
          unassigned: false,
        },
        {
          id: 77,
          name: "Yangi krem",
          sku: "M-77",
          is_active: true,
          tracking: true,
          tracking_since: "2026-11-28T14:00:00+05:00",
          min_quantity: 0,
          filial: null,
          grant_id: null,
          unassigned: true,
        },
      ],
      summary: { tracked: 10, unassigned: 1, by_filial: [{ filial_id: 2, name: "Qo'qon 1", items: 9 }] },
      unassigned_item_ids: [77],
    });
    expect(parsed.items[0]).toMatchObject({ trackingSince: "2026-11-21T00:00:00+05:00", minQuantity: 10 });
    expect(parsed.items.map(productState)).toEqual(["assigned", "unassigned"]);
    expect(parsed.summary.byFilial[0]).toEqual({ filialId: 2, name: "Qo'qon 1", items: 9 });
    expect(parsed.unassignedItemIds).toEqual([77]);
  });

  it("reads the tracking/on answer with or without the opening document", () => {
    const row = { id: 77, name: "Yangi krem", tracking: true, filial: { id: 2, name: "Qo'qon 1" } };
    expect(
      parseJson(trackingOnResultSchema, { ...row, document: { id: 901, number: "BOSH-20261128-001" } })
        .document,
    ).toEqual({ id: 901, number: "BOSH-20261128-001" });
    expect(parseJson(trackingOnResultSchema, row).document).toBeNull();
    expect(parseJson(productSchema, { id: 1, name: "X", tracking: false })).toMatchObject({
      filial: null,
      unassigned: false,
      minQuantity: 0,
    });
  });

  it("the sample backend answers every filter and keeps tracked products first", () => {
    const all = list();
    expect(all.items.at(-1)?.tracking).toBe(false);
    expect(all.items.findIndex((item) => !item.tracking)).toBe(all.summary.tracked);
    expect(list({ tracked: "false" }).items.every((item) => !item.tracking)).toBe(true);
    expect(list({ tracked: "true", filial: "none" }).items.map((item) => item.name)).toEqual(["Prostavit"]);
    expect(list({ filial: "1" }).items.every((item) => item.filial?.id === 1)).toBe(true);
    expect(list({ q: "M-15" }).items.map((item) => item.name)).toEqual(["Immunoxit"]);
    expect(list({ q: "4780012" }).items.map((item) => item.name)).toEqual(["Kardiomed"]);
    expect(() => mockGet(PATH, { filial: "abc" })).toThrow(/400/);
  });

  it("summary adds up: per filial + unassigned = tracked", () => {
    const { summary, unassignedItemIds } = list();
    const perFilial = summary.byFilial.reduce((sum, row) => sum + row.items, 0);
    expect(perFilial + summary.unassigned).toBe(summary.tracked);
    expect(unassignedItemIds).toHaveLength(summary.unassigned);
  });
});

describe("hujjat 142 §2.2–§2.4 — sample backend writes", () => {
  afterEach(resetStructure);

  it("turns tracking on and gives the product to a filial in one step, main filial included", () => {
    const created = send("POST", "21/tracking/on/", {
      filial_id: 1,
      min_quantity: 12,
      opening: [{ location_id: 100, quantity: 40 }],
    });
    expect(created.status).toBe(201);
    expect(parseJson(trackingOnResultSchema, created.json)).toMatchObject({
      tracking: true,
      minQuantity: 12,
      filial: { id: 1 },
      unassigned: false,
      document: { number: expect.stringMatching(/^BOSH-\d{8}-001$/) },
    });
    const item = parseJson(itemsSchema, mockGet("sklad-api/items/")).find((row) => row.id === 21);
    expect(item?.name).toBe("Omega-3 kapsula");
    expect(mockGet("sklad-api/items/")).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: 21, stock_tracking: true })]),
    );
  });

  it("refuses with the documented codes", () => {
    expect(send("POST", "999/tracking/on/", {}).json).toMatchObject({ code: "product_not_found" });
    expect(send("POST", "11/tracking/on/", { filial_id: 1 }).json).toMatchObject({ code: "tracking_on" });
    expect(send("POST", "21/tracking/on/", { filial_id: 99 }).json).toMatchObject({
      code: "filial_not_found",
    });
    expect(send("POST", "21/tracking/on/", { filial_id: "2" })).toMatchObject({
      status: 400,
      json: { code: "validation_error", fields: { filial_id: expect.any(Array) } },
    });
    expect(
      send("POST", "21/tracking/on/", {
        filial_id: 1,
        opening: [{ location_id: 100, quantity: 1, boxes: 1 }],
      }).status,
    ).toBe(400);
    expect(send("POST", "21/tracking/off/", { reason: "x" }).json).toMatchObject({ code: "tracking_off" });
    expect(send("POST", "11/tracking/off/", { reason: " " }).json).toMatchObject({ code: "reason_required" });
    expect(send("PUT", "21/filial/", { filial_id: 1 }).json).toMatchObject({
      code: "tracking_required_for_grant",
    });
    expect(send("PUT", "11/filial/", {}).json).toMatchObject({ code: "validation_error" });
  });

  it("moves, releases and turns off — the list follows", () => {
    expect(parseJson(productSchema, send("PUT", "11/filial/", { filial_id: 2 }).json).filial?.id).toBe(2);
    expect(list({ filial: "2" }).items.map((item) => item.id)).toContain(11);

    const released = parseJson(productSchema, send("PUT", "11/filial/", { filial_id: null }).json);
    expect(released).toMatchObject({ filial: null, unassigned: true });
    expect(list().unassignedItemIds).toEqual(expect.arrayContaining([11, 18]));

    const off = parseJson(productSchema, send("POST", "18/tracking/off/", { reason: "to'xtadi" }).json);
    expect(off).toMatchObject({ tracking: false, filial: null, unassigned: false });
    expect(list().unassignedItemIds).toEqual([11]);
    const audit = mockGet("structure/audit/", { limit: "5" }) as { results: { action: string }[] };
    expect(audit.results.map((row) => row.action)).toEqual(
      expect.arrayContaining(["structure.products.filial", "structure.products.tracking_off"]),
    );
  });
});

describe("products rules", () => {
  it("maps the view to the query: unassigned = tracked + filial none, untracked has no filial", () => {
    expect(productQuery(NO_PRODUCT_FILTERS)).toEqual({ tracked: undefined, filial: undefined, q: undefined });
    expect(productQuery({ view: "unassigned", filial: 3, q: null })).toMatchObject({
      tracked: "true",
      filial: "none",
    });
    expect(productQuery({ view: "untracked", filial: 3, q: " " })).toEqual({
      tracked: "false",
      filial: undefined,
      q: undefined,
    });
    expect(productQuery({ view: "all", filial: 2, q: " M-5 " })).toMatchObject({ filial: "2", q: "M-5" });
    expect(isProductFiltered(NO_PRODUCT_FILTERS)).toBe(false);
    expect(isProductFiltered({ view: "all", filial: null, q: "krem" })).toBe(true);
  });

  it("names the filial change", () => {
    expect(filialChangeKind(null, 2)).toBe("assign");
    expect(filialChangeKind(1, 2)).toBe("move");
    expect(filialChangeKind(1, null)).toBe("release");
    expect(filialChangeKind(2, 2)).toBeNull();
  });

  it("takes one stock location per active sklad for the opening balance", () => {
    const sklads = parseJson(skladsSchema, [
      { id: 1, name: "Vodiy", regions: [], chiefs: [], location_id: 5 },
      { id: 2, name: "Yopiq", regions: [], chiefs: [], is_active: false, location_id: 6 },
      { id: 3, name: "Bog'lanmagan", regions: [], chiefs: [], location_id: null },
      { id: 4, name: "Eski server", regions: [], chiefs: [] },
    ]);
    expect(openingLocations(sklads)).toEqual([{ locationId: 5, skladName: "Vodiy" }]);
    expect(openingLocations(parseJson(skladsSchema, mockGet("sklad-api/sklads/")))).toHaveLength(5);
  });

  it("builds the tracking/on request: zero rows dropped, empty fields become 0 / null", () => {
    const values = trackingOnFormSchema.parse({
      filialId: "2",
      minQuantity: "",
      note: "  ",
      opening: [
        { locationId: 5, quantity: "120" },
        { locationId: 6, quantity: "" },
        { locationId: 7, quantity: "0" },
      ],
    });
    expect(toTrackingOnRequest(values)).toEqual({
      filialId: 2,
      minQuantity: 0,
      note: null,
      opening: [{ locationId: 5, quantity: 120 }],
    });
  });

  it("form schemas: filial and reason are required, quantities are whole numbers", () => {
    const base = { filialId: "", minQuantity: "1.5", note: "", opening: [{ locationId: 5, quantity: "-3" }] };
    const issues = trackingOnFormSchema.safeParse(base).error?.issues.map((issue) => issue.message);
    expect(issues).toEqual(["filialRequired", "quantityInvalid", "quantityInvalid"]);
    expect(trackingOffFormSchema.safeParse({ reason: "  " }).error?.issues[0]?.message).toBe(
      "reasonRequired",
    );
  });

  it("maps server errors: toast codes, field texts and the grant_conflict holder", () => {
    expect(productToastCode("tracking_on")).toBe("tracking_on");
    expect(productToastCode("owner_only")).toBe("owner_only");
    expect(productToastCode("grant_conflict")).toBeNull();
    expect(productToastCode(undefined)).toBeNull();
    expect(
      fieldErrors({
        filial_id: ["Son bo'lsin"],
        opening: { 0: { quantity: ["Musbat bo'lsin"] } },
        unknown: ["x"],
      }),
    ).toEqual({ filialId: "Son bo'lsin", opening: "Musbat bo'lsin" });
    expect(firstText([{}, "", ["ichki"]])).toBe("ichki");
    expect(firstText(null)).toBeNull();
    expect(conflictHolder({ filial_id: 1 })).toBe(1);
    expect(conflictHolder({ filial_id: ["boshqa filialda"] })).toBeNull();
  });
});
