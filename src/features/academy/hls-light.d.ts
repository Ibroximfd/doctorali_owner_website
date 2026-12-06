/**
 * `hls.js/light` (ABR, subtitr va shifrsiz yengil to'plam) — paket `exports` da tipini bermaydi,
 * to'liq paketning tiplari bilan bir xil (CRM `src/types/hls-light.d.ts` bilan teng).
 */
declare module "hls.js/light" {
  import Hls from "hls.js";

  export * from "hls.js";
  export default Hls;
}
