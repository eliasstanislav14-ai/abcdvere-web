import { defineConfig } from 'astro/config';
import { nasadenie } from './nasadenie.config.mjs';
import { mapaWebu } from './scripts/mapa-webu.mjs';
import { zoSpravy } from './scripts/zo-spravy.mjs';

// Adresa webu sa nastavuje v súbore nasadenie.config.mjs, nie tu.
export default defineConfig({
  site: nasadenie.site,
  base: nasadenie.base,
  trailingSlash: 'always',
  integrations: [zoSpravy(), mapaWebu(nasadenie)],
  devToolbar: { enabled: false },
});
