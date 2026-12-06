import { HttpResponse, http } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll } from "vitest";

import { resolveMock } from "@/shared/testing/fixtures/registry";

import { TEST_NOW } from "./mock-api";

const readJson = async (request: Request): Promise<unknown> => {
  const text = await request.text();
  if (text === "") return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
};

/** Bitta prefiks uchun javob beruvchi: yo'l namuna bazadagi nomga aylanadi. */
const answer =
  (prefix: string, mockPrefix: string) =>
  async ({ request }: { request: Request }) => {
    const url = new URL(request.url);
    const path = `${mockPrefix}${url.pathname.slice(url.pathname.indexOf(prefix) + prefix.length)}`;
    const body = request.method === "GET" ? undefined : await readJson(request);
    const response = resolveMock({
      method: request.method,
      path,
      searchParams: url.searchParams,
      body,
      now: TEST_NOW,
    });
    return HttpResponse.json(response.json as Record<string, unknown>, { status: response.status });
  };

/** Testlarda `/api/owner/*`, `/api/sklad/*`, `/api/academy/*` — namuna rejimi bilan bir xil javob beradi. */
export const server = setupServer(
  http.all("*/api/owner/*", answer("/api/owner/", "")),
  // sklad API namunalari `sklad-api/` nomi ostida (`demo-backend.server.ts` bilan bir xil)
  http.all("*/api/sklad/*", answer("/api/sklad/", "sklad-api/")),
  // «Qo'llanma» o'qish yo'llari `academy-api/` ostida; bosh sahifa — yo'lsiz ildiz
  http.all("*/api/academy/", answer("/api/academy/", "academy-api/")),
  http.all("*/api/academy/*", answer("/api/academy/", "academy-api/")),
);

/** Ekran testlari boshida chaqiriladi: serverni yoqadi va har testdan keyin tozalaydi. */
export const useMockApi = (): void => {
  beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
  afterEach(() => server.resetHandlers());
  afterAll(() => server.close());
};

/** Bitta test uchun endpointni xato bilan almashtiradi (xato holatini tekshirish). */
export const failNext = (
  pathPattern: string,
  status = 500,
  code = "server_error",
  prefix: "/api/owner/" | "/api/academy/" = "/api/owner/",
): void => {
  server.use(
    http.get(`*${prefix}${pathPattern}`, () => HttpResponse.json({ code, detail: code }, { status })),
  );
};
