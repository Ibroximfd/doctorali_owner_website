// @vitest-environment jsdom
import { act, fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useUiStore } from "@/shared/stores/ui-store";
import { renderWithProviders } from "@/shared/testing/render";
import { useMockApi } from "@/shared/testing/server";

import { AppShell } from "./app-shell";

const navigation = vi.hoisted(() => ({ pathname: "/analytics", push: vi.fn() }));

vi.mock("next/navigation", () => ({
  usePathname: () => navigation.pathname,
  useRouter: () => ({ push: navigation.push, refresh: vi.fn() }),
}));

const renderShell = (searchParams = "", onLogout = vi.fn()) =>
  renderWithProviders(
    <AppShell userName="Boshliq" userRole="Egasi" onLogout={onLogout}>
      <p>kontent</p>
    </AppShell>,
    { searchParams },
  );

const UI_STORAGE_KEY = "da-owner-ui";

/**
 * jsdom da ekran kengligi yo'q (`matchMedia` sukutda hech narsaga mos kelmaydi — ya'ni planshet,
 * yon panel rels holatida). Desktop (≥1280px) kerak bo'lgan test shuni chaqiradi.
 */
const mockDesktopScreen = () =>
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query: string) =>
      ({
        matches: query.includes("min-width"),
        media: query,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
      }) as MediaQueryList,
  );

describe("AppShell", () => {
  useMockApi();

  beforeEach(() => {
    navigation.pathname = "/analytics";
    navigation.push.mockReset();
    // Qobiq holati (yig'ilgan panel, yopiq guruhlar) testdan testga o'tmasin.
    useUiStore.setState(useUiStore.getInitialState(), true);
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("marks the current section among the thirteen sections", async () => {
    await renderShell();

    const nav = screen.getByRole("navigation", { name: "Bo'limlar" });
    expect(within(nav).getAllByRole("link")).toHaveLength(13);
    expect(within(nav).getByRole("link", { name: /Analitika/ })).toHaveAttribute("aria-current", "page");
    expect(within(nav).getByRole("link", { name: /Umumiy/ })).not.toHaveAttribute("aria-current");
    expect(screen.getByText("kontent")).toBeInTheDocument();
  });

  it("carries the chosen period and filial from section to section", async () => {
    await renderShell("?period=7d&filial=2");

    const nav = screen.getByRole("navigation", { name: "Bo'limlar" });
    expect(within(nav).getByRole("link", { name: /Moliya/ })).toHaveAttribute(
      "href",
      "/finance?period=7d&filial=2",
    );
  });

  it("offers the phone tab bar with the remaining sections behind 'Yana'", async () => {
    await renderShell();

    const tabs = screen.getByRole("navigation", { name: "Tezkor o'tish" });
    expect(within(tabs).getAllByRole("link")).toHaveLength(4);

    await userEvent.click(within(tabs).getByRole("button", { name: "Yana" }));
    const sheet = await screen.findByRole("dialog", { name: "Boshqa bo'limlar" });
    expect(within(sheet).getByRole("link", { name: "Analitika" })).toBeInTheDocument();
    expect(within(sheet).getByRole("link", { name: "AI tahlil" })).toBeInTheDocument();
    // «Moliya» pastki menyuning o'zida — varaqda takrorlanmaydi
    expect(within(sheet).queryByRole("link", { name: "Moliya" })).not.toBeInTheDocument();
  });

  it("hides the period filter on pages that do not depend on it", async () => {
    navigation.pathname = "/settings";
    await renderShell();

    expect(screen.queryByRole("group", { name: "Davr" })).not.toBeInTheDocument();
  });

  it("opens search with the keyboard and jumps to a section, keeping the chosen period", async () => {
    await renderShell("?period=7d");

    await userEvent.keyboard("{Meta>}k{/Meta}");
    const palette = await screen.findByRole("dialog", { name: "Qidirish" });
    await userEvent.type(within(palette).getByRole("combobox"), "Moliya");
    await userEvent.keyboard("{Enter}");

    expect(navigation.push).toHaveBeenCalledWith("/finance?period=7d");
  });

  it("signs the owner out from the top bar", async () => {
    const onLogout = vi.fn();
    await renderShell("", onLogout);

    await userEvent.click(screen.getByRole("button", { name: "Chiqish" }));

    expect(onLogout).toHaveBeenCalledOnce();
  });

  it("collapses and expands the menu with one and the same edge button", async () => {
    mockDesktopScreen();
    await renderShell();

    const toggle = screen.getByRole("button", { name: "Menyuni yig'ish" });
    await userEvent.click(toggle);
    // Tugma almashmaydi — o'sha element, faqat yozuvi o'zgaradi.
    expect(toggle).toHaveAccessibleName("Menyuni ochish");
    expect(within(screen.getByRole("navigation", { name: "Bo'limlar" })).getAllByRole("link")).toHaveLength(
      13,
    );

    await userEvent.click(toggle);
    expect(toggle).toHaveAccessibleName("Menyuni yig'ish");
  });

  it("remembers the collapsed menu after a reload", async () => {
    mockDesktopScreen();
    const first = await renderShell();
    await userEvent.click(screen.getByRole("button", { name: "Menyuni yig'ish" }));
    const saved = localStorage.getItem(UI_STORAGE_KEY);
    expect(saved).not.toBeNull();

    // Sahifa qayta yuklandi: xotiradagi holat sukutga qaytadi, brauzerda saqlangani qoladi.
    first.unmount();
    useUiStore.setState(useUiStore.getInitialState(), true);
    localStorage.setItem(UI_STORAGE_KEY, saved ?? "");
    await renderShell();

    expect(await screen.findByRole("button", { name: "Menyuni ochish" })).toBeInTheDocument();
  });

  it("toggles the menu with Ctrl+B, but not while the owner is typing", async () => {
    mockDesktopScreen();
    await renderShell();

    await userEvent.keyboard("{Control>}b{/Control}");
    expect(screen.getByRole("button", { name: "Menyuni ochish" })).toBeInTheDocument();
    await userEvent.keyboard("{Control>}b{/Control}");
    expect(screen.getByRole("button", { name: "Menyuni yig'ish" })).toBeInTheDocument();

    // Kirill raskladkada o'sha tugma «и» beradi — tezkor tugma baribir ishlaydi.
    fireEvent.keyDown(window, { key: "и", code: "KeyB", ctrlKey: true });
    expect(screen.getByRole("button", { name: "Menyuni ochish" })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "и", code: "KeyB", ctrlKey: true });

    await userEvent.keyboard("{Meta>}k{/Meta}");
    const palette = await screen.findByRole("dialog", { name: "Qidirish" });
    await userEvent.type(within(palette).getByRole("combobox"), "{Control>}b{/Control}");
    // Qidiruv oynasi ochiq — orqadagi panel `hidden`, lekin holati o'zgarmagan.
    expect(screen.getByRole("button", { name: "Menyuni yig'ish", hidden: true })).toBeInTheDocument();
  });

  it("ignores Ctrl+B where the rail is forced by a narrow screen", async () => {
    await renderShell();

    await userEvent.keyboard("{Control>}b{/Control}");

    expect(screen.getByRole("button", { name: "Menyuni yig'ish" })).toBeInTheDocument();
  });

  it("folds a section group from its header and keeps the other group", async () => {
    mockDesktopScreen();
    await renderShell();
    const nav = screen.getByRole("navigation", { name: "Bo'limlar" });

    const header = within(nav).getByRole("button", { name: "Yordamchi" });
    expect(header).toHaveAttribute("aria-expanded", "true");
    await userEvent.click(header);

    expect(header).toHaveAttribute("aria-expanded", "false");
    expect(within(nav).queryByRole("link", { name: /Sozlamalar/ })).not.toBeInTheDocument();
    expect(within(nav).getAllByRole("link")).toHaveLength(9);

    await userEvent.click(header);
    expect(within(nav).getAllByRole("link")).toHaveLength(13);
  });

  it("shows every section in the rail even if a group was folded on the wide screen", async () => {
    useUiStore.setState({ collapsedNavGroups: ["control"], isSidebarCollapsed: true });
    localStorage.clear();
    mockDesktopScreen();
    await renderShell();

    const nav = screen.getByRole("navigation", { name: "Bo'limlar" });
    expect(within(nav).getAllByRole("link")).toHaveLength(13);
  });

  it("names a section in a tooltip on focus only while the rail hides the labels", async () => {
    const focusFinanceLink = () =>
      act(() =>
        within(screen.getByRole("navigation", { name: "Bo'limlar" }))
          .getByRole("link", { name: /Moliya/ })
          .focus(),
      );

    const rail = await renderShell();
    focusFinanceLink();
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Moliya");
    rail.unmount();

    mockDesktopScreen();
    await renderShell();
    focusFinanceLink();
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("opens the account card at the bottom of the menu and signs out from it", async () => {
    const onLogout = vi.fn();
    await renderShell("", onLogout);

    await userEvent.click(screen.getByRole("button", { name: /Boshliq/ }));
    const account = await screen.findByRole("dialog", { name: "Akkaunt" });
    expect(within(account).getByText("Egasi")).toBeInTheDocument();
    await userEvent.click(within(account).getByRole("button", { name: "Chiqish" }));

    expect(onLogout).toHaveBeenCalledOnce();
  });
});
