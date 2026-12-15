/**
 * MAPA STRÁNOK A ROBOTS.TXT pre vyhľadávače a AI nástroje (ZADANIE.md, kapitola 7).
 *
 * Doplnok zostavenia webu (zapája sa v astro.config.mjs). Mapa vznikne z hotových stránok,
 * takže nová stránka sa do nej dostane sama. Nie sú v nej správa webu, stránka 404
 * a presmerovania zo starého webu.
 *
 * Prehľadávače sa neblokujú žiadne, ani tie od AI nástrojov – zakázaná je len správa webu.
 */
import { readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export function mapaWebu({ site, base }) {
  const zaklad = base.replace(/\/?$/, '/');
  return {
    name: 'abc-mapa-webu',
    hooks: {
      'astro:build:done': async ({ dir }) => {
        const kam = fileURLToPath(dir);
        const stranky = [];
        for (const subor of await readdir(kam, { recursive: true })) {
          if (path.basename(subor) !== 'index.html') continue;
          const adresa = path.dirname(subor).split(path.sep).join('/').replace(/^\.$/, '');
          if (adresa.split('/')[0] === 'sprava') continue;
          if ((await readFile(path.join(kam, subor), 'utf8')).includes('http-equiv="refresh"')) continue;
          stranky.push(`${site}${zaklad}${adresa && `${adresa}/`}`);
        }
        stranky.sort();
        await writeFile(
          path.join(kam, 'sitemap.xml'),
          `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${stranky.map((s) => `  <url><loc>${s}</loc></url>\n`).join('')}</urlset>\n`,
        );
        await writeFile(path.join(kam, 'robots.txt'), `User-agent: *\nDisallow: ${zaklad}sprava/\n\nSitemap: ${site}${zaklad}sitemap.xml\n`);
      },
    },
  };
}
