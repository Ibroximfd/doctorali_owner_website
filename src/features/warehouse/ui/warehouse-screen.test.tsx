// @vitest-environment jsdom
import { fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useSessionStore } from "@/shared/stores/session-store";
import { resolveMock } from "@/shared/testing/fixtures/registry";
import { resetSklad } from "@/shared/testing/fixtures/sklad-state";
import { resetStructure } from "@/shared/testing/fixtures/structure-v2";
import { TEST_NOW, mockGet } from "@/shared/testing/mock-api";
import { renderWithProviders } from "@/shared/testing/render";
import { server, useMockApi } from "@/shared/testing/server";

import { WarehouseScreen } from "./warehouse-screen";

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const card = (title: string): HTMLElement => {
  const section = screen.getByRole("heading", { name: title }).closest("section");
  if (!section) throw new Error(`"${title}" kartasi yo'q`);
  return section;
};

describe("WarehouseScreen", () => {
  useMockApi();
  afterEach(() => {
    resetStructure();
    resetSklad();
    useSessionStore.setState({ canAct: true });
    vi.clearAllMocks();
  });

  it("colours regions by sklad and shows the sklad and its chief courier on hover", async () => {
    await renderWithProviders(<WarehouseScreen />, { searchParams: "?period=30d" });

    const map = within(card("Skladlar xaritasi"));
    const namangan = await map.findByRole("button", { name: /^Namangan: Vodiy sklad/ });
    fireEvent.pointerEnter(namangan);
    expect(await map.findAllByText("Akmal Tursunov")).not.toHaveLength(0);
  });

  it("is read-only: no receipt, write-off, adjustment or region editing", async () => {
    await renderWithProviders(<WarehouseScreen />, { searchParams: "?period=30d" });

    const stock = within(card("Qoldiq"));
    expect(await stock.findByRole("button", { name: "Janub sklad" })).toBeInTheDocument();
    for (const name of ["Kirim", "Chiqim", "Tuzatish"])
      expect(stock.queryByRole("button", { name })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /viloyatlarni o'zgartirish/ })).not.toBeInTheDocument();
  });

  it("narrows stock to one sklad and marks low items", async () => {
    const user = userEvent.setup();
    await renderWithProviders(<WarehouseScreen />, { searchParams: "?period=30d" });

    const stock = within(card("Qoldiq"));
    await user.click(await stock.findByRole("button", { name: "Janub sklad" }));
    expect(stock.getByRole("button", { name: "Janub sklad" })).toHaveAttribute("aria-pressed", "true");
    expect(stock.getAllByText("Kam").length).toBeGreaterThan(0);
  });

  it("filters the history by type and opens a movement's document", async () => {
    const user = userEvent.setup();
    await renderWithProviders(<WarehouseScreen />, { searchParams: "?period=30d" });

    const history = within(card("Harakatlar tarixi"));
    await user.selectOptions(await history.findByLabelText("Tur"), "receipt");
    const [row] = await history.findAllByRole("button", { name: /^Kirim, / });
    if (!row) throw new Error("qator yo'q");
    await user.click(row);
    const drawer = await screen.findByRole("dialog");
    expect(await within(drawer).findByText(/^Hujjat KIR-/)).toBeInTheDocument();
    expect(within(drawer).getByText("Ishlab chiqarish")).toBeInTheDocument();
  });

  /** Namuna backenddagi holat — ekran nima yuborganini tekshirish uchun. */
  const productRow = (id: number) =>
    (
      mockGet("structure/products/") as {
        items: { id: number; tracking: boolean; filial: { id: number } | null }[];
      }
    ).items.find((item) => item.id === id);

  it("shows the product control summary and warns that an unassigned product is run by nobody", async () => {
    await renderWithProviders(<WarehouseScreen />, { searchParams: "?period=30d" });

    const products = within(card("Mahsulot nazorati"));
    expect(await products.findByText("Nazoratda: 8")).toBeInTheDocument();
    expect(products.getByText("Egasiz: 1")).toBeInTheDocument();
    expect(products.getByText("Qo'qon: 4")).toBeInTheDocument();
    expect(products.getByText(/bu mahsulotni hech kim yuritmayapti/)).toBeInTheDocument();
    // 142 dan asosiy filial ham boshqalar kabi — «dopusksiz yuritadi» degan gap yo'q
    expect(products.queryByText(/dopusksiz/)).not.toBeInTheDocument();
    expect(products.getByLabelText("Prostavit: qaysi filial yuritadi")).toHaveValue("none");
    expect(products.getByRole("button", { name: "Omega-3 kapsula: nazoratni yoqish" })).toBeInTheDocument();
  });

  it("filters by state in the URL: «Ko'rsatish» on the warning leaves only the unassigned product", async () => {
    const user = userEvent.setup();
    await renderWithProviders(<WarehouseScreen />, { searchParams: "?period=30d" });

    const products = within(card("Mahsulot nazorati"));
    await user.click(await products.findByRole("button", { name: "Ko'rsatish" }));
    await vi.waitFor(() =>
      expect(products.queryByLabelText("Gepatofit: qaysi filial yuritadi")).not.toBeInTheDocument(),
    );
    expect(products.getByRole("button", { name: "Egasiz" })).toHaveAttribute("aria-pressed", "true");
    expect(products.getByLabelText("Prostavit: qaysi filial yuritadi")).toBeInTheDocument();
    expect(products.getByLabelText("Filial")).toBeDisabled();
  });

  it("turns tracking on only with a filial and sends the opening stock per sklad", async () => {
    const user = userEvent.setup();
    const sent: unknown[] = [];
    // tanani yozib olib, javobni o'sha namuna backenddan beramiz
    server.use(
      http.post("*/api/owner/structure/products/:id/tracking/on/", async ({ request, params }) => {
        const body: unknown = await request.json();
        sent.push(body);
        const { status, json } = resolveMock({
          method: "POST",
          path: `structure/products/${String(params.id)}/tracking/on/`,
          searchParams: new URLSearchParams(),
          body,
          now: TEST_NOW,
        });
        return HttpResponse.json(json as Record<string, unknown>, { status });
      }),
    );
    await renderWithProviders(<WarehouseScreen />, { searchParams: "?period=30d" });

    const products = within(card("Mahsulot nazorati"));
    await user.click(await products.findByRole("button", { name: "Omega-3 kapsula: nazoratni yoqish" }));
    const drawer = within(
      await screen.findByRole("dialog", { name: "«Omega-3 kapsula» — nazoratni yoqish" }),
    );
    await user.click(drawer.getByRole("button", { name: "Nazoratni yoqish" }));
    expect(await drawer.findByText(/Filialni tanlang — aks holda/)).toBeInTheDocument();
    expect(productRow(21)?.tracking).toBe(false);

    await user.selectOptions(drawer.getByLabelText("Qaysi filial yuritadi"), "Toshkent 1");
    await user.type(drawer.getByLabelText("Vodiy sklad"), "40");
    await user.click(drawer.getByRole("button", { name: "Nazoratni yoqish" }));

    await vi.waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("«Omega-3 kapsula» nazoratda — Toshkent 1 yuritadi", {
        description: expect.stringMatching(/^Hujjat BOSH-/),
      }),
    );
    expect(productRow(21)).toMatchObject({ tracking: true, filial: { id: 2 } });
    expect(sent).toEqual([
      { filial_id: 2, min_quantity: 0, opening: [{ location_id: expect.any(Number), quantity: 40 }] },
    ]);
  });

  it("puts grant_conflict under the filial field and explains a stale state with a toast", async () => {
    const user = userEvent.setup();
    await renderWithProviders(<WarehouseScreen />, { searchParams: "?period=30d" });
    const refuse = (status: number, json: Record<string, unknown>) =>
      server.use(
        http.post(
          "*/api/owner/structure/products/:id/tracking/on/",
          () => HttpResponse.json(json, { status }),
          {
            once: true,
          },
        ),
      );

    const products = within(card("Mahsulot nazorati"));
    await user.click(await products.findByRole("button", { name: "Yangi krem: nazoratni yoqish" }));
    const drawer = within(await screen.findByRole("dialog"));
    await user.selectOptions(drawer.getByLabelText("Qaysi filial yuritadi"), "Toshkent 1");

    refuse(409, { code: "grant_conflict", detail: "x", fields: { filial_id: 1 } });
    await user.click(drawer.getByRole("button", { name: "Nazoratni yoqish" }));
    expect(
      await drawer.findByText("Mahsulot allaqachon Qo'qon filialiga berilgan — shu filialni tanlang"),
    ).toBeInTheDocument();

    refuse(409, { code: "tracking_on", detail: "Nazorat allaqachon yoqilgan" });
    await user.click(drawer.getByRole("button", { name: "Nazoratni yoqish" }));
    await vi.waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Nazorat allaqachon yoqilgan — ro'yxat yangilandi"),
    );
  });

  it("moves a product only after a confirm saying the goods stay where they are", async () => {
    const user = userEvent.setup();
    await renderWithProviders(<WarehouseScreen />, { searchParams: "?period=30d" });

    const products = within(card("Mahsulot nazorati"));
    await user.selectOptions(await products.findByLabelText("Neyrovit: qaysi filial yuritadi"), "Toshkent 1");
    const confirm = await screen.findByRole("dialog", {
      name: "«Neyrovit» Toshkent 1 filialiga o'tkazilsinmi?",
    });
    expect(confirm).toHaveTextContent("Mol joyidan qimirlamaydi, faqat kim yuritishi o'zgaradi");
    expect(productRow(17)?.filial?.id).toBe(3);
    await user.click(within(confirm).getByRole("button", { name: "O'tkazish" }));

    await vi.waitFor(() => expect(productRow(17)?.filial?.id).toBe(2));
    expect(toast.success).toHaveBeenCalledWith("«Neyrovit» → Toshkent 1");
  });

  it("releases a product with its own warning that nobody will see it", async () => {
    const user = userEvent.setup();
    await renderWithProviders(<WarehouseScreen />, { searchParams: "?period=30d" });

    const products = within(card("Mahsulot nazorati"));
    await user.selectOptions(
      await products.findByLabelText("Gepatofit: qaysi filial yuritadi"),
      "Hech kimga berilmagan",
    );
    const confirm = await screen.findByRole("dialog", { name: "«Gepatofit» bo'shatilsinmi?" });
    expect(confirm).toHaveTextContent("uni hech kim ko'rmaydi va yuritmaydi");
    await user.click(within(confirm).getByRole("button", { name: "Bo'shatish" }));

    await vi.waitFor(() => expect(productRow(11)).toMatchObject({ tracking: true, filial: null }));
  });

  it("turns tracking off only with a reason", async () => {
    const user = userEvent.setup();
    await renderWithProviders(<WarehouseScreen />, { searchParams: "?period=30d" });

    const products = within(card("Mahsulot nazorati"));
    await user.click(await products.findByRole("button", { name: "Gepatofit: nazoratni o'chirish" }));
    const drawer = within(await screen.findByRole("dialog", { name: "«Gepatofit» — nazoratni o'chirish" }));
    await user.click(drawer.getByRole("button", { name: "Nazoratni o'chirish" }));
    expect(await drawer.findByText("Sababni yozing")).toBeInTheDocument();

    await user.type(drawer.getByLabelText("Sabab"), "Ishlab chiqarish to'xtadi");
    await user.click(drawer.getByRole("button", { name: "Nazoratni o'chirish" }));
    await vi.waitFor(() => expect(toast.success).toHaveBeenCalledWith("«Gepatofit» nazoratdan chiqarildi"));
    expect(productRow(11)).toMatchObject({ tracking: false, filial: null });
  });

  it("shows the viewer the table without any write control", async () => {
    useSessionStore.setState({ canAct: false });
    await renderWithProviders(<WarehouseScreen />, { searchParams: "?period=30d" });

    const products = within(card("Mahsulot nazorati"));
    expect(await products.findByText("Neyrovit")).toBeInTheDocument();
    expect(products.getByText("Hech kim yuritmayapti")).toBeInTheDocument();
    expect(products.queryByRole("button", { name: /nazoratni (yoqish|o'chirish)$/ })).not.toBeInTheDocument();
    expect(products.queryByLabelText(/qaysi filial yuritadi$/)).not.toBeInTheDocument();
  });

  it("says the section is closed on section_forbidden, the rest of the screen stays", async () => {
    server.use(
      http.get("*/api/owner/structure/products/", () =>
        HttpResponse.json({ code: "section_forbidden", detail: "x" }, { status: 403 }),
      ),
    );
    await renderWithProviders(<WarehouseScreen />, { searchParams: "?period=30d" });

    const products = within(card("Mahsulot nazorati"));
    expect(await products.findByText("Bu bo'lim sizga ochilmagan")).toBeInTheDocument();
    expect(within(card("Qoldiq")).getByRole("button", { name: "Hammasi" })).toBeInTheDocument();
  });
});
