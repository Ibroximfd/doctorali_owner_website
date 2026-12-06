// @vitest-environment jsdom
import { fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";

import { renderWithProviders } from "@/shared/testing/render";
import { server, useMockApi } from "@/shared/testing/server";

import { FinanceScreen } from "./finance-screen";

const card = (title: string): HTMLElement => {
  const section = screen.getByRole("heading", { name: title }).closest("section");
  if (!section) throw new Error(`"${title}" kartasi yo'q`);
  return section;
};

describe("FinanceScreen", () => {
  useMockApi();

  it("shows where the money is, per filial, and the chief courier fee by region rate", async () => {
    await renderWithProviders(<FinanceScreen />, { searchParams: "?period=30d" });

    expect((await screen.findAllByText("Filiallarga topshirildi")).length).toBeGreaterThan(0);
    const fee = within(card("Bosh kuryer haqi"));
    expect(await fee.findByText("Bir manzil narxi — viloyatlar bo'yicha")).toBeInTheDocument();
    expect((await fee.findAllByText(/25 000/)).length).toBe(14);
    const chiefs = within(card("Bosh kuryerlar bilan hisob"));
    expect((await chiefs.findAllByText("Farhod Normatov")).length).toBeGreaterThan(0);
    expect(within(card("Filiallarga topshirilgan pul")).getAllByText("Bahsli").length).toBeGreaterThan(0);
  });

  it("says the fee payment is not tracked instead of a fake paid / total", async () => {
    await renderWithProviders(<FinanceScreen />, { searchParams: "?period=30d" });

    const fee = within(card("Bosh kuryer haqi"));
    expect((await fee.findAllByText("Tizimda kuzatilmaydi")).length).toBeGreaterThan(0);
    expect(fee.queryByText("To'langan")).toBeNull();
    const chiefs = within(card("Bosh kuryerlar bilan hisob"));
    expect((await chiefs.findAllByText("Haq (hisoblangan)")).length).toBeGreaterThan(0);
    expect(chiefs.queryByText(/\/ /)).toBeNull();
  });

  it("shows the Kassa chain (197 B4): total, per filial and per chief courier", async () => {
    await renderWithProviders(<FinanceScreen />, { searchParams: "?period=30d" });

    expect(await screen.findByText("Kassaga topshirildi")).toBeInTheDocument();
    const filials = within(card("Filiallar bo'yicha"));
    expect((await filials.findAllByText("Kassaga topshirilgan")).length).toBeGreaterThan(0);
    const chiefs = within(card("Bosh kuryerlar bilan hisob"));
    const kassa = within(
      await chiefs.findByRole("region", { name: "Sotuv jadvali va Kassa — har bosh kuryer bo'yicha jami" }),
    );
    expect(kassa.getByText("Sotuv jadvalida qabul")).toBeInTheDocument();
    expect(kassa.getByText("Kassaga topshirgan")).toBeInTheDocument();
    // sarlavha + 5 bosh kuryer, har biri bir marta (filialga bo'linmaydi)
    expect(kassa.getAllByRole("row")).toHaveLength(6);
  });

  it("draws no Kassa figures when the server does not send them (old backend)", async () => {
    server.use(
      http.get("*/api/owner/finance/v2/", () =>
        HttpResponse.json({
          totals: { revenue: "1000", with_couriers: "100", with_chiefs: "0", handed_over: "900" },
          by_filial: [{ filial: { id: 2, name: "Mehrigiyo Qo'qon" }, revenue: "1000", handed_over: "900" }],
          chiefs: [
            {
              seat_id: 61,
              full_name: "Aziz Karimov",
              by_filial: [{ filial: { id: 2, name: "Mehrigiyo Qo'qon" }, addresses: 3, fee: "30000" }],
            },
          ],
        }),
      ),
    );
    await renderWithProviders(<FinanceScreen />, { searchParams: "?period=30d" });

    const chiefs = within(card("Bosh kuryerlar bilan hisob"));
    expect((await chiefs.findAllByText("Aziz Karimov")).length).toBeGreaterThan(0);
    expect(chiefs.queryByText("Sotuv jadvalida qabul")).toBeNull();
    expect(screen.queryByText("Kassaga topshirildi")).toBeNull();
    expect(screen.queryByText("Kassaga topshirilgan")).toBeNull();
  });

  it("maps every region with a tooltip and shows the numbers of a picked region", async () => {
    const user = userEvent.setup();
    await renderWithProviders(<FinanceScreen />, { searchParams: "?period=30d" });

    const map = within(card("Viloyatlar"));
    const regions = await map.findAllByRole("button", { name: /so'm · .* ta sotildi/ });
    expect(regions).toHaveLength(14);

    const fergana = await map.findByRole("button", { name: /^Farg'ona:/ });
    fireEvent.pointerEnter(fergana);
    expect(await map.findAllByText("Atkaz")).not.toHaveLength(0);

    await user.click(fergana);
    expect(map.getAllByText("Farg'ona").length).toBeGreaterThan(0);
    expect(map.getAllByText("Pul").length).toBeGreaterThan(0);
  });
});
