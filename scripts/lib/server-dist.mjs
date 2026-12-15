/**
 * Malý server pre zostavený web (priečinok dist/), aby kontrolné skripty
 * nezáviseli od bežiaceho náhľadu. Počúva len na tomto počítači (127.0.0.1).
 *
 * Web napojený na skutočnú databázu odmietne spustiť, aby do nej skúšky nikdy nič
 * nezapísali. Kto to naozaj chce, musí povedať { ostra: true }.
 */
import http from 'node:http';
import { existsSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { firma } from '../../src/data/firma.ts';

const TYPY = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.wasm': 'application/wasm',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.pdf': 'application/pdf',
};

/** Spustí server pre priečinok `DIST`; web je na adrese …/`ZAKLAD`. */
export async function spustServer(DIST, ZAKLAD, { ostra = false } = {}) {
  const { adresa: databaza } = firma.zazemie;
  if (databaza && !ostra && (await readFile(path.join(DIST, 'index.html'), 'utf8')).includes(databaza)) {
    throw new Error(`Web v priečinku ${DIST} je napojený na skutočnú databázu – skúšky do nej nesmú písať.`);
  }
  const server = http.createServer(async (poziadavka, odpoved) => {
    try {
      const cesta = decodeURIComponent(new URL(poziadavka.url, 'http://x').pathname);
      if (!cesta.startsWith(ZAKLAD)) {
        odpoved.writeHead(404).end('mimo webu');
        return;
      }
      let subor = path.join(DIST, cesta.slice(ZAKLAD.length));
      if (!subor.startsWith(DIST)) {
        odpoved.writeHead(403).end();
        return;
      }
      if (existsSync(subor) && (await stat(subor)).isDirectory()) subor = path.join(subor, 'index.html');
      if (!existsSync(subor)) {
        // Ako na GitHub Pages: na neznámej adrese sa ukáže stránka 404.
        const nenajdene = path.join(DIST, '404.html');
        odpoved.writeHead(404, { 'content-type': TYPY['.html'] }).end(existsSync(nenajdene) ? await readFile(nenajdene) : 'nenájdené');
        return;
      }
      const hlavicky = { 'content-type': TYPY[path.extname(subor).toLowerCase()] ?? 'application/octet-stream' };
      if (poziadavka.method === 'HEAD') {
        odpoved.writeHead(200, { ...hlavicky, 'content-length': (await stat(subor)).size }).end();
        return;
      }
      odpoved.writeHead(200, hlavicky).end(await readFile(subor));
    } catch (chyba) {
      odpoved.writeHead(500).end(String(chyba));
    }
  });
  await new Promise((hotovo) => server.listen(0, '127.0.0.1', hotovo));
  return { server, adresa: `http://127.0.0.1:${server.address().port}${ZAKLAD}` };
}

