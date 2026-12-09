/**
 * Spustí Chrome (alebo Edge) „na pozadí“ – bez okna a s prázdnym dočasným profilom,
 * takže sa nedotkne vašich účtov ani otvorených kariet. Používajú ho skripty,
 * ktoré robia snímky obrazovky a PDF.
 */
import puppeteer from 'puppeteer-core';
import { existsSync, rmSync } from 'node:fs';
import { mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const PREHLIADACE = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
];

export async function spustPrehliadac() {
  const program = PREHLIADACE.find((cesta) => existsSync(cesta));
  if (!program) throw new Error('Nenašiel som Chrome ani Edge.');
  const profil = await mkdtemp(path.join(os.tmpdir(), 'abc-prehliadac-'));
  const prehliadac = await puppeteer.launch({
    executablePath: program,
    headless: true,
    userDataDir: profil,
    protocolTimeout: 60_000,
    args: ['--no-first-run', '--no-default-browser-check', '--hide-scrollbars'],
  });
  const zavri = async () => {
    try {
      await prehliadac.close();
    } catch {}
    try {
      rmSync(profil, { recursive: true, force: true });
    } catch {}
  };
  return { prehliadac, zavri };
}

/** Uloží HTML ako PDF vo formáte A4. Vráti počet strán. */
export async function htmlDoPdf(prehliadac, html, ciel, { naSirku = false } = {}) {
  const stranka = await prehliadac.newPage();
  await stranka.setContent(html, { waitUntil: 'load' });
  const pdf = await stranka.pdf({
    path: ciel,
    format: 'A4',
    landscape: naSirku,
    printBackground: true,
    preferCSSPageSize: true,
  });
  await stranka.close();
  // Počet strán: každá strana má v PDF práve jeden objekt „/Type /Page“.
  return (Buffer.from(pdf).toString('latin1').match(/\/Type\s*\/Page(?![s\w])/g) ?? []).length;
}
