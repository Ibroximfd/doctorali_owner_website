import { describe, expect, it } from "vitest";

import { parseEnvelope } from "@/shared/lib/envelope";
import { SCOPE_CASES, mockGet } from "@/shared/testing/mock-api";

import {
  chiefRows,
  feeDue,
  hasChiefKassa,
  hasFilialKassa,
  lastHandovers,
  regionSteps,
} from "./finance.rules";
import { financeSchema } from "./finance.schema";

const finance = (query: Record<string, string>) =>
  parseEnvelope(financeSchema, mockGet("finance/v2/", query)).data;

describe("TZ 32 §R — region rates", () => {
  const raw = {
    address_rate: "25000",
    address_rates: { fargona: "23000", andijon: null },
    chiefs: [
      {
        seat_id: 7,
        full_name: "Vodiy",
        by_filial: [
          { filial: { id: 1, name: "Q" }, addresses: 4, fee: "92000", missing_rate: false },
          {
            filial: { id: 2, name: "T1" },
            addresses: 2,
            fee: null,
            missing_rate: true,
            missing_rates: ["andijon"],
          },
        ],
      },
    ],
    by_filial: [{ filial: { id: 1, name: "Q" } }, { filial: { id: 2, name: "T1" } }],
  };

  it("keeps a missing rate as null (not 0) and flags the sums as incomplete", () => {
    const data = financeSchema.parse(raw) as unknown as {
      address_rates: { region: string; rate: number | null }[];
      totals: { chief_fee: number; missing_rate: boolean };
      filials: { id: number; missing_rate: boolean; chief_fee: number }[];
      chiefs: { by_filial: { fee: number | null; missing_rates: string[] }[] }[];
    };
    expect(data.address_rates).toEqual([
      { region: "fargona", rate: 23000 },
      { region: "andijon", rate: null },
    ]);
    expect(data.chiefs[0]?.by_filial[1]).toMatchObject({ fee: null, missing_rates: ["andijon"] });
    expect(data.totals).toMatchObject({ chief_fee: 92000, missing_rate: true });
    expect(data.filials.map((row) => [row.id, row.missing_rate])).toEqual([
      [1, false],
      [2, true],
    ]);
  });

  it("old backend: no `address_rates` → null, single rate stays", () => {
    const parsed = financeSchema.parse({ address_rate: 25000 }) as unknown as { address_rates: unknown };
    expect(parsed.address_rates).toBeNull();
  });
});

describe("finance contract", () => {
  it.each(SCOPE_CASES)("matches its schema for %o", (query) => {
    expect(() => finance(query)).not.toThrow();
  });

  it("totals are the sum of filials; money in the chain adds up to the revenue", () => {
    const data = finance({ period: "30d" });
    const sum = (key: "revenue" | "atCouriers" | "atChiefs" | "handed" | "addresses") =>
      data.filials.reduce((total, row) => total + row[key], 0);
    expect(sum("revenue")).toBe(data.totals.revenue);
    expect(sum("addresses")).toBe(data.totals.addresses);
    expect(data.totals.atCouriers + data.totals.atChiefs + data.totals.handed).toBe(data.totals.revenue);
  });

  it("pays every chief courier one common rate per delivered address, per filial", () => {
    const data = finance({ period: "30d" });
    expect(data.addressRate).toBe(25_000);
    for (const row of chiefRows(data.chiefs)) expect(row.fee).toBe(row.addresses * (data.addressRate ?? 0));
    expect(data.addressRates?.every((row) => row.rate === 25_000)).toBe(true);
    expect(data.chiefs).toHaveLength(5);
  });

  it("has all fourteen regions for the map", () => {
    expect(finance({ period: "30d" }).regions).toHaveLength(14);
  });

  it("sends the Kassa chain (197 B4) for totals, every filial and every chief courier", () => {
    const data = finance({ period: "30d" });
    expect(data.totals.kassaHandedOver).not.toBeNull();
    expect(data.filials.every((row) => row.kassaHandedOver !== null)).toBe(true);
    expect(
      data.chiefs.every((chief) => chief.sheetCashAccepted !== null && chief.kassaHandedOver !== null),
    ).toBe(true);
  });
});

describe("finance rules", () => {
  it("computes the fee still owed", () => {
    expect(feeDue({ chiefFee: 100, chiefFeePaid: 80 })).toBe(20);
    expect(feeDue({ chiefFee: 100, chiefFeePaid: 120 })).toBe(0);
  });

  it("steps region money on a six-step scale and leaves empty regions blank", () => {
    const steps = regionSteps([
      { code: "a", sold: 0, delivered: 0, cancelled: 0, money: 0 },
      { code: "b", sold: 1, delivered: 1, cancelled: 0, money: 100 },
      { code: "c", sold: 1, delivered: 1, cancelled: 0, money: 10 },
    ]);
    expect(steps.get("a")).toBeNull();
    expect(steps.get("b")).toBe(5);
    expect(steps.get("c")).toBe(0);
  });

  it("keeps the last handover of each chief courier and filial, disputed and pending first", () => {
    const rows = lastHandovers(finance({ period: "30d" }).handovers);
    expect(rows).toHaveLength(15);
    expect(rows[0]).toMatchObject({ chiefName: "Farhod Normatov", filialCode: "T2", status: "disputed" });
    expect(rows.at(-1)?.status).not.toBe("disputed");
  });

  it("flags a chief courier who holds back a large share of a filial's money", () => {
    const data = finance({ period: "30d" });
    const late = chiefRows(data.chiefs).filter((row) => row.pendingPct > 20);
    expect(late.map((row) => `${row.skladName}-${row.filialCode}`)).toEqual(["Janub-T2"]);
  });
});

describe("finance v2 answer (B-18 / N-7)", () => {
  const live = (data: Record<string, unknown>) =>
    parseEnvelope(financeSchema, {
      period: { from: "2026-10-02", to: "2026-10-31", granularity: "day", label: "30d" },
      compare: null,
      filials: [],
      generated_at: "2026-10-31T00:00:00Z",
      freshness: {},
      data,
    }).data;

  it("reads address_rate, the untracked fee and handover statuses", () => {
    const data = live({
      totals: { revenue: "1000", with_couriers: "100", with_chiefs: "0", handed_over: "900" },
      by_filial: [{ filial: { id: 2, name: "Mehrigiyo Qo'qon" }, revenue: "1000" }],
      address_rate: 10000,
      fee_paid: null,
      fee_paid_tracked: false,
      chiefs: [
        {
          seat_id: 61,
          full_name: "Bosh kuryer",
          by_filial: [{ filial: { id: 2, name: "Mehrigiyo Qo'qon" }, addresses: 3, fee: "30000" }],
        },
      ],
      handovers: [
        {
          id: 4,
          date: "2026-10-31",
          amount: "25000",
          expected_amount: "0",
          confirmed_amount: null,
          status: "disputed",
          chief: { seat_id: 61, full_name: "Bosh kuryer" },
          filial: { id: 2, name: "Mehrigiyo Qo'qon" },
        },
        { id: 5, date: "2026-10-30", amount: "1", status: "lost", chief: null, filial: { id: 2, name: "Q" } },
      ],
    });
    expect(data.addressRate).toBe(10_000);
    expect(data.feePaidTracked).toBe(false);
    expect(data.totals.addresses).toBe(3);
    expect(data.filials[0]).toMatchObject({ id: 2, addresses: 3, chiefFee: 30_000, chiefFeePaid: null });
    expect(data.handovers.map((row) => row.status)).toEqual(["disputed", "pending"]);
    expect(data.handovers[0]).toMatchObject({ skladId: 61, chiefName: "Bosh kuryer", amount: 25_000 });
  });

  it("leaves the rate empty and the fee untracked when the fields are missing", () => {
    const data = live({ totals: {}, by_filial: [] });
    expect(data.addressRate).toBeNull();
    expect(data.feePaidTracked).toBe(false);
    expect(data.handovers).toEqual([]);
  });

  it("never shows a negative balance at chief couriers", () => {
    expect(live({ totals: { with_chiefs: "-44000" } }).totals.atChiefs).toBe(0);
  });

  it("197 B4: reads the Kassa chain as is, next to the unchanged handed_over", () => {
    const data = live({
      totals: { handed_over: "0", kassa_handed_over: "700000" },
      by_filial: [
        { filial: { id: 2, name: "Mehrigiyo Qo'qon" }, handed_over: "0", kassa_handed_over: "700000" },
      ],
      chiefs: [
        {
          seat_id: 61,
          full_name: "Bosh kuryer",
          sheet_cash_accepted: "900000",
          kassa_handed_over: "700000",
          by_filial: [],
        },
        { seat_id: 62, full_name: "Ikkinchi", sheet_cash_accepted: "50000", by_filial: [] },
      ],
    });
    expect(data.totals).toMatchObject({ handed: 0, kassaHandedOver: 700_000 });
    expect(data.filials[0]).toMatchObject({ handed: 0, kassaHandedOver: 700_000 });
    expect(data.chiefs.map((chief) => [chief.sheetCashAccepted, chief.kassaHandedOver])).toEqual([
      [900_000, 700_000],
      [50_000, null],
    ]);
    expect(hasFilialKassa(data.filials)).toBe(true);
    expect(hasChiefKassa(data.chiefs)).toBe(true);
  });

  it("197 B4: old backend without the Kassa keys — null (not 0), nothing to draw", () => {
    const data = live({
      totals: { handed_over: "900" },
      by_filial: [{ filial: { id: 2, name: "Mehrigiyo Qo'qon" }, handed_over: "900" }],
      chiefs: [{ seat_id: 61, full_name: "Bosh kuryer", by_filial: [] }],
    });
    expect(data.totals.kassaHandedOver).toBeNull();
    expect(data.filials[0]?.kassaHandedOver).toBeNull();
    expect(data.chiefs[0]).toMatchObject({ sheetCashAccepted: null, kassaHandedOver: null });
    expect(hasFilialKassa(data.filials)).toBe(false);
    expect(hasChiefKassa(data.chiefs)).toBe(false);
  });
});

describe("javob 208 F6 — chief debt by logistics", () => {
  const live = (data: Record<string, unknown>) =>
    parseEnvelope(financeSchema, {
      period: { from: "2026-12-07", to: "2026-12-07", granularity: "day", label: "today" },
      compare: null,
      filials: [],
      generated_at: "2026-12-07T00:00:00Z",
      freshness: {},
      data,
    }).data;
  const QOQON = { id: 2, name: "Mehrigiyo Qo'qon 1" };
  const TOSHKENT = { id: 5, name: "Toshkent" };

  it("reads chief_debt as the server sends it — total is not re-added", () => {
    const data = live({
      chief_debt: {
        date: "2026-12-07",
        multi_logistics_from: "2026-12-07",
        closing_debt: "172227000",
        by_logistics: [
          {
            logistics: QOQON,
            opening_debt: "100000000",
            due_amount: "80000000",
            due_total: "180000000",
            handed_over: "10000000",
            closing_debt: "170000000",
          },
          {
            logistics: TOSHKENT,
            opening_debt: "0",
            due_amount: "2227000",
            due_total: "2227000",
            handed_over: "0",
            closing_debt: "2227000",
          },
        ],
      },
    });
    expect(data.chiefDebt).toMatchObject({
      date: "2026-12-07",
      multiLogisticsFrom: "2026-12-07",
      closingDebt: 172_227_000,
    });
    expect(data.chiefDebt?.byLogistics[0]).toEqual({
      logistics: QOQON,
      openingDebt: 100_000_000,
      dueAmount: 80_000_000,
      dueTotal: 180_000_000,
      handedOver: 10_000_000,
      closingDebt: 170_000_000,
    });
  });

  it("chief rows carry outstanding and its split; the column shows even without the Kassa keys", () => {
    const data = live({
      chiefs: [
        {
          seat_id: 61,
          full_name: "Bosh kuryer",
          outstanding: "5000000",
          by_logistics: [
            { logistics: QOQON, closing_debt: "4000000" },
            { logistics: TOSHKENT, closing_debt: "1000000" },
          ],
          by_filial: [],
        },
      ],
    });
    expect(data.chiefs[0]).toMatchObject({
      outstanding: 5_000_000,
      byLogistics: [
        { logistics: QOQON, closingDebt: 4_000_000 },
        { logistics: TOSHKENT, closingDebt: 1_000_000 },
      ],
    });
    expect(hasChiefKassa(data.chiefs)).toBe(true);
  });

  it("period before the cut or old backend: chief_debt null, no outstanding, empty split", () => {
    const data = live({ chief_debt: null, chiefs: [{ seat_id: 61, full_name: "Bosh kuryer", by_filial: [] }] });
    expect(data.chiefDebt).toBeNull();
    expect(live({}).chiefDebt).toBeNull();
    expect(data.chiefs[0]).toMatchObject({ outstanding: null, byLogistics: [] });
  });
});
