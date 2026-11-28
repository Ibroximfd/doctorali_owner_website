"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { parseAsInteger, parseAsString, parseAsStringLiteral, useQueryStates } from "nuqs";

import { changeProductFilial, loadProducts, turnTrackingOff, turnTrackingOn } from "../api/warehouse.api";
import {
  PRODUCT_VIEWS,
  isProductFiltered,
  productQuery,
  type ProductFilters,
  type ProductView,
} from "../model/products.rules";
import { warehouseKeys } from "./use-warehouse";

/** Ro'yxat odatda kichik (sahifalash yo'q) va kamdan-kam o'zgaradi — Owner o'zi o'zgartiradi. */
const PRODUCTS_STALE_MS = 60_000;

export const useProductsQuery = (filters: ProductFilters) => {
  const query = productQuery(filters);
  return useQuery({
    queryKey: warehouseKeys.products(query),
    queryFn: () => loadProducts(query),
    staleTime: PRODUCTS_STALE_MS,
    placeholderData: keepPreviousData,
  });
};

/** Nazorat filtrlari URL da (`p*` — sahifadagi sklad va tarix tanlovlari bilan to'qnashmasin). */
export const useProductFilters = () => {
  const [state, setState] = useQueryStates({
    pView: parseAsStringLiteral(PRODUCT_VIEWS).withDefault("all"),
    pFilial: parseAsInteger,
    pQ: parseAsString,
  });
  const filters: ProductFilters = { view: state.pView, filial: state.pFilial, q: state.pQ };
  return {
    filters,
    isFiltered: isProductFiltered(filters),
    setView: (view: ProductView) => void setState({ pView: view === "all" ? null : view }),
    setFilial: (filial: number | null) => void setState({ pFilial: filial }),
    setQ: (q: string | null) => void setState({ pQ: q }),
    clear: () => void setState({ pView: null, pFilial: null, pQ: null }),
  };
};

/**
 * Har nazorat amali skladning hamma ko'rinishini o'zgartiradi (qoldiq, umumiy, mahsulotlar, daftar):
 * `warehouse` ostidagi hamma so'rov yangilanadi. Xatoda ham — `tracking_on`, `product_not_found`
 * kabi rad ro'yxat eskirganini bildiradi.
 */
const useProductMutation = <Input, Result>(mutationFn: (input: Input) => Promise<Result>) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSettled: () => void queryClient.invalidateQueries({ queryKey: warehouseKeys.all }),
  });
};

export const useTrackingOn = () => useProductMutation(turnTrackingOn);
export const useTrackingOff = () => useProductMutation(turnTrackingOff);
export const useChangeProductFilial = () => useProductMutation(changeProductFilial);
