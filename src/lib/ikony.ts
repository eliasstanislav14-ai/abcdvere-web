/**
 * IKONY – jedna sada jednoduchých obrázkov kreslených čiarou rovnakej hrúbky.
 *
 * Tvary sú zo sady Lucide (https://lucide.dev, licencia ISC, © Lucide Contributors);
 * Facebook a Instagram pochádzajú z jej predchodcu Feather (licencia MIT, © Cole Bemis).
 * Všetky sa kreslia v mriežke 24 × 24 čiarou hrúbky 2 – vykresľuje ich komponent
 * src/components/Ikona.astro.
 */
export const IKONY = {
  // --- nálepky na dverách úvodu ---------------------------------------------
  kalendar:
    '<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/>',
  balik:
    '<path d="m7.5 4.27 9 5.15"/><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/>',
  kniha:
    '<path d="M12 7v14"/><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/>',
  dvere:
    '<path d="M13 4h3a2 2 0 0 1 2 2v14"/><path d="M2 20h3"/><path d="M13 20h9"/><path d="M10 12v.01"/><path d="M13 4.562v16.157a1 1 0 0 1-1.242.97L5 20V5.562a2 2 0 0 1 1.515-1.94l4-1A2 2 0 0 1 13 4.561Z"/>',

  // --- zoznam dopytu (vlastné kresby v rovnakej mriežke) ----------------------
  zoznam:
    '<rect x="5" y="4" width="14" height="17" rx="1.5"/><path d="M9 2.8h6v3H9zM8.7 11l1.2 1.2 2-2.2M14 11.3h2M8.7 16l1.2 1.2 2-2.2M14 16.3h2"/>',
  hotovo: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  zavriet: '<path d="M6 6l12 12M18 6L6 18"/>',
  spat: '<path d="M15 5l-7 7 7 7"/>',
  okno: '<rect x="3.5" y="3.5" width="17" height="17"/><path d="M12 3.5v17M3.5 11h17M10 13.2v1.6"/>',
  vchod: '<path d="M6 3h12v18H6zM3 21h18M15 12v.5"/>',
  ine: '<path d="M4 6h16M4 12h10M4 18h7M18 14v7M14.5 17.5h7"/>',
  laveDvere: '<rect x="5" y="1.5" width="14" height="21"/><path d="M5 6h2M5 12h2M5 18h2" stroke-width="3"/><path d="M15.5 12v.5"/>',
  praveDvere: '<rect x="5" y="1.5" width="14" height="21"/><path d="M19 6h-2M19 12h-2M19 18h-2" stroke-width="3"/><path d="M8.5 12v.5"/>',

  // --- sociálne siete v pätičke ----------------------------------------------
  facebook: '<path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"/>',
  instagram:
    '<rect width="20" height="20" x="2" y="2" rx="5" ry="5"/><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"/><path d="M17.5 6.5h.01"/>',
} as const;

export type NazovIkony = keyof typeof IKONY;
