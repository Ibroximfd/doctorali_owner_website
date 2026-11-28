"use client";

import { keepPreviousData, skipToken, useQuery, useQueryClient } from "@tanstack/react-query";
import { parseAsInteger, parseAsString, useQueryState, useQueryStates } from "nuqs";

import { useScope } from "@/shared/hooks/use-scope";
import { scopeRange, tashkentDate } from "@/shared/lib/scope";

import {
  loadDocument,
  loadItems,
  loadLedger,
  loadLedgerSummary,
  loadOverview,
  loadSklad,
  loadSklads,
  loadStock,
  type LedgerFilters,
} from "../api/warehouse.api";

export const warehouseKeys = {
  all: ["warehouse"] as const,
  sklads: () => [...warehouseKeys.all, "sklads"] as const,
  sklad: (id: number | null) => [...warehouseKeys.all, "sklads", id] as const,
  items: () => [...warehouseKeys.all, "items"] as const,
  stock: () => [...warehouseKeys.all, "stock"] as const,
  overview: () => [...warehouseKeys.all, "overview"] as const,
  summary: (from: string, to: string) => [...warehouseKeys.all, "summary", from, to] as const,
  ledger: (filters: LedgerFilters) => [...warehouseKeys.all, "ledger", filters] as const,
  document: (id: number | null) => [...warehouseKeys.all, "document", id] as const,
  /** Mahsulot nazorati (hujjat 142) — so'rov parametrlari kalitda. */
  products: (query: Readonly<Record<string, string | undefined>>) =>
    [...warehouseKeys.all, "products", query] as const,
};

/** Qoldiq — hozirgi holat, daqiqada bir yangilanadi (sklad doskasi keshi 30 s — TZ 18 §6.1). Owner faqat o'qiydi. */
const LIVE_MS = 60_000;
const DICTIONARY_MS = 10 * 60_000;

export const useSkladsQuery = () => useQuery({ queryKey: warehouseKeys.sklads(), queryFn: loadSklads });

/** Sklad detali (§S-3.2) — ro'yxatdagi qator darhol ko'rinadi, keyin yangi javob bilan almashadi. */
export const useSkladQuery = (id: number | null) => {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: warehouseKeys.sklad(id),
    queryFn: id === null ? skipToken : () => loadSklad(id),
    placeholderData: () =>
      queryClient
        .getQueryData<Awaited<ReturnType<typeof loadSklads>>>(warehouseKeys.sklads())
        ?.find((sklad) => sklad.id === id),
  });
};
export const useItemsQuery = () =>
  useQuery({ queryKey: warehouseKeys.items(), queryFn: loadItems, staleTime: DICTIONARY_MS });
/** Mahsulot rasmlari `items/` dan (id → rasm) — qoldiq, tarix va nazorat qatorlari uchun. */
export const useItemImages = (): ((id: number) => string | null) => {
  const items = useItemsQuery().data;
  return (id) => items?.find((item) => item.id === id)?.image ?? null;
};

export const useStockQuery = () =>
  useQuery({
    queryKey: warehouseKeys.stock(),
    queryFn: loadStock,
    staleTime: LIVE_MS,
    refetchInterval: LIVE_MS,
  });
export const useOverviewQuery = () =>
  useQuery({
    queryKey: warehouseKeys.overview(),
    queryFn: loadOverview,
    staleTime: LIVE_MS,
    refetchInterval: LIVE_MS,
  });

/** Davr bo'yicha harakat yig'indisi — global davr aniq sanalarga aylanadi (sklad API preset bilmaydi). */
export const useLedgerSummaryQuery = () => {
  const { scope } = useScope();
  const range = scopeRange(scope, tashkentDate(new Date()));
  return useQuery({
    queryKey: warehouseKeys.summary(range.dateFrom, range.dateTo),
    queryFn: () => loadLedgerSummary(range),
    placeholderData: keepPreviousData,
  });
};

/** Tanlangan sklad URL da (`?sklad=3`); bo'sh — hammasi. */
export const useSelectedSklad = () => useQueryState("sklad", parseAsInteger);

/* ---------- tarix ---------- */

/** Tarix filtrlari URL da (`h*` — sahifadagi boshqa tanlovlar bilan to'qnashmasin). */
export const useLedgerFilters = () => {
  const [state, setState] = useQueryStates({
    hFrom: parseAsString,
    hTo: parseAsString,
    hRegion: parseAsString,
    hSklad: parseAsInteger,
    hItem: parseAsInteger,
    hActor: parseAsString,
    hType: parseAsString,
    hQ: parseAsString,
    hActorName: parseAsString,
    hOrder: parseAsString,
    hPage: parseAsInteger.withDefault(1),
  });
  const filters: LedgerFilters = {
    from: state.hFrom,
    to: state.hTo,
    region: state.hRegion,
    sklad: state.hSklad,
    item: state.hItem,
    actor: state.hActor,
    type: state.hType,
    q: state.hQ,
    actorName: state.hActorName,
    order: state.hOrder,
    page: state.hPage,
  };
  const isFiltered = [
    filters.from,
    filters.to,
    filters.region,
    filters.sklad,
    filters.item,
    filters.actor,
    filters.type,
    filters.q,
    filters.actorName,
    filters.order,
  ].some((value) => value !== null);
  return {
    filters,
    isFiltered,
    /** Filtr o'zgarsa — birinchi sahifaga. */
    setFilter: (patch: Partial<Omit<typeof state, "hPage">>) => void setState({ ...patch, hPage: null }),
    setPage: (page: number) => void setState({ hPage: page === 1 ? null : page }),
    clear: () =>
      void setState({
        hFrom: null,
        hTo: null,
        hRegion: null,
        hSklad: null,
        hItem: null,
        hActor: null,
        hType: null,
        hQ: null,
        hActorName: null,
        hOrder: null,
        hPage: null,
      }),
  };
};

export const useLedgerQuery = () => {
  const { filters } = useLedgerFilters();
  return useQuery({
    queryKey: warehouseKeys.ledger(filters),
    queryFn: () => loadLedger(filters),
    placeholderData: keepPreviousData,
  });
};

export const useDocumentQuery = (id: number | null) =>
  useQuery({
    queryKey: warehouseKeys.document(id),
    queryFn: id === null ? skipToken : () => loadDocument(id),
  });

/** Ochiq oynalar URL da: `?entry=<daftar qatori>`, `?skladInfo=<sklad>`. */
export const useWarehouseDialogs = () => {
  const [state, setState] = useQueryStates({ entry: parseAsInteger, skladInfo: parseAsInteger });
  return {
    entryId: state.entry,
    openEntry: (id: number) => void setState({ entry: id }),
    closeEntry: () => void setState({ entry: null }),
    skladInfoId: state.skladInfo,
    openSklad: (id: number) => void setState({ skladInfo: id }),
    closeSklad: () => void setState({ skladInfo: null }),
  };
};
