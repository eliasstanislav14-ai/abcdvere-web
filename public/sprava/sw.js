/**
 * UPOZORNENIA SPRÁVY – beží v telefóne, aj keď je správa zavretá. Robí len dve veci:
 * ukáže upozornenie, ktoré prišlo, a po ťuknutí otvorí správu na správnom mieste.
 * Nič neukladá a do načítavania stránok nezasahuje.
 * Zapína sa v src/sprava/upozornenia.ts, odosiela sa v supabase/functions/upozornenia.
 */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (udalost) => udalost.waitUntil(self.clients.claim()));

self.addEventListener('push', (udalost) => {
  let sprava = {};
  try {
    sprava = udalost.data.json();
  } catch {
    // Nečitateľná zásielka – telefón aj tak musí niečo ukázať.
  }
  const { id, nadpis = 'ABC DVERE', text = 'V správe je niečo nové.', odkaz = 'dnes', kedy } = sprava;
  udalost.waitUntil(
    self.registration.showNotification(nadpis, {
      body: text,
      lang: 'sk',
      // Keby tá istá správa prišla dvakrát, ukáže sa raz.
      tag: id,
      timestamp: Date.parse(kedy) || Date.now(),
      icon: '../ikona-192.png',
      badge: '../znacka-96.png',
      data: { odkaz },
    }),
  );
});

self.addEventListener('notificationclick', (udalost) => {
  udalost.notification.close();
  const odkaz = `#${udalost.notification.data?.odkaz ?? 'dnes'}`;
  udalost.waitUntil(
    (async () => {
      const [okno] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      if (okno) {
        try {
          const vpredu = await okno.focus();
          return vpredu.postMessage({ upozornenie: odkaz });
        } catch {
          // Okno sa nedá vytiahnuť dopredu – otvorí sa nové.
        }
      }
      return self.clients.openWindow(self.registration.scope + odkaz);
    })(),
  );
});
