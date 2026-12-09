import { defineConfig } from 'astro/config';
import { writeFile } from 'node:fs/promises';
import { nasadenie } from './nasadenie.config.mjs';

/** Pri ostrej doméne pridá do zostaveného webu súbor CNAME s názvom domény. */
const suborCname = {
  name: 'abc-subor-cname',
  hooks: {
    'astro:build:done': async ({ dir }) => {
      if (nasadenie.domena) {
        await writeFile(new URL('CNAME', dir), `${nasadenie.domena}\n`);
      }
    },
  },
};

// Adresa webu sa nastavuje v súbore nasadenie.config.mjs, nie tu.
export default defineConfig({
  site: nasadenie.site,
  base: nasadenie.base,
  trailingSlash: 'always',
  integrations: [suborCname],
  devToolbar: { enabled: false },
});
