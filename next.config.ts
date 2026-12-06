import createNextIntlPlugin from "next-intl/plugin";
import type { NextConfig } from "next";

import { isDemoMode, resolveServer } from "./config/servers.mjs";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const isProduction = process.env.NODE_ENV === "production";

/**
 * Qaysi server bilan ishlayotganimiz terminalda ko'rinib turadi — noto'g'ri serverga
 * ulanib o'tirmaslik uchun (nomlar va default — `config/servers.mjs`).
 */
if (isDemoMode()) console.info("Backend: DEMO — ichki namuna (mock) baza, tashqi so'rov yo'q");
else {
  const server = process.env.BACKEND_ORIGIN
    ? { label: "Boshqa manzil", origin: process.env.BACKEND_ORIGIN }
    : resolveServer();
  console.info(`Backend: ${server.label} — ${server.origin}`);
}

const originOf = (url: string | undefined): string => {
  try {
    return url ? new URL(url).origin : "";
  } catch {
    return "";
  }
};

/**
 * «Qo'llanma» videolari, muqova va subtitrlar backend (yoki CDN) dan to'g'ridan keladi
 * (hujjat 194 §3.4): `ACADEMY_MEDIA_ORIGIN` berilsa — o'sha, aks holda backend manzili. Demo — yo'q.
 */
const ACADEMY_MEDIA_ORIGIN =
  originOf(process.env.ACADEMY_MEDIA_ORIGIN) ||
  (isDemoMode() ? "" : originOf(process.env.BACKEND_ORIGIN) || originOf(resolveServer().origin));

/**
 * Qaysi manbalardan skript, ulanish va rasm yuklanishi mumkin. Next o'z inline
 * skriptlari va grafiklar inline uslublari uchun `unsafe-inline` kerak; begona
 * domen faqat Telegram SDK (`/tg`). Dev — HMR uchun `eval` va `ws:`.
 */
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' https://telegram.org${isProduction ? "" : " 'unsafe-eval'"}`,
  `connect-src 'self' ${originOf(process.env.NEXT_PUBLIC_WS_URL)} ${ACADEMY_MEDIA_ORIGIN}${isProduction ? "" : " ws: wss:"}`
    .replace(/\s+/g, " ")
    .trim(),
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${ACADEMY_MEDIA_ORIGIN}`.trim(),
  `media-src 'self' blob: ${ACADEMY_MEDIA_ORIGIN}`.trim(),
  "font-src 'self' data:",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

/** Moliyaviy panel: freymga joylanmaydi, manzilni tashqariga bermaydi. */
const SECURITY_HEADERS = [
  { key: "Content-Security-Policy", value: CONTENT_SECURITY_POLICY },
  ...(isProduction
    ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }]
    : []),
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "same-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

/**
 * Telegramda sinash uchun dev serverga HTTPS tunnel orqali kiriladi
 * (`*.trycloudflare.com`, `*.ngrok-free.app`) — Next 16 begona originni sukut bo'yicha bloklaydi.
 */
const DEV_ALLOWED_ORIGINS = (process.env.DEV_ALLOWED_ORIGINS ?? "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

const nextConfig: NextConfig = {
  allowedDevOrigins: DEV_ALLOWED_ORIGINS,
  // BFF (cookie → Bearer proksi) Node serverni talab qiladi — statik eksport emas.
  output: "standalone",
  poweredByHeader: false,
  // Django yo'llari `/` bilan tugaydi; Next uni olib tashlasa backend 301 qaytaradi.
  skipTrailingSlashRedirect: true,
  // `radix-ui` — barcha primitivlar bitta paketda; faqat ishlatilganlari to'plamga kirsin
  // (recharts va lucide-react Next ro'yxatida allaqachon bor).
  experimental: { optimizePackageImports: ["radix-ui"] },
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },
};

export default withNextIntl(nextConfig);
