/**
 * OTVÁRACIE HODINY V HOTOVEJ STRÁNKE – tie, ktoré platili v správe webu pri zostavení.
 *
 * Prehliadač si ich ešte overí (hodiny-web.ts), no vyhľadávače a AI nástroje skripty väčšinou
 * nespúšťajú a čítajú len to, čo je v stránke. Keď majiteľ hodiny zmení, nočná kontrola
 * (scripts/denna-kontrola.mjs) dá web zostaviť znova.
 */
import { hodiny } from 'virtual:zo-spravy';
import { firma } from '../data/firma';
import type { TyzdenneHodiny } from './otvorene';
import { citajHodiny } from './vynimky';

export const tyzdenneHodiny: TyzdenneHodiny = citajHodiny(hodiny) ?? firma.otvaracieHodiny;
