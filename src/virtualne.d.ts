/** Modul, ktorý pri zostavení webu vyrobí scripts/zo-spravy.mjs: čo majiteľ zverejnil v správe. */
declare module 'virtual:zo-spravy' {
  export const zverejnene: import('./lib/zverejnene-ceny').ZverejneneCeny;
  /** Otváracie hodiny zo správy tak, ako ich poslala databáza; null = platia tie z firma.ts. */
  export const hodiny: unknown;
  /** Obálky a letáky zo správy; kľúč je cesta v úložisku. */
  export const obrazky: Record<string, import('astro').ImageMetadata | undefined>;
  /** Počet strán a veľkosť PDF zo správy po zmenšení; kľúč je cesta v úložisku. */
  export const udajePdf: import('./lib/katalogy-upravy').UdajeSuborov;
  /** Nové spoločné PDF letákov; null = platí pôvodné. */
  export const letakyPdf: { strany: number; bajty: number } | null;
}
