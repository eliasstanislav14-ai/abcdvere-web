/**
 * SKÚŠOBNÉ ÚLOŽISKO SÚBOROV – odpovedá tak ako Supabase Storage (/storage/v1/…). Súbory drží
 * v pamäti, o právach rozhodujú skutočné pravidlá skúšobnej databázy (storage.objects).
 *
 * Veľké PDF sa nahráva po kusoch protokolom TUS: POST založí nahrávanie, PATCH posiela kusy
 * po 6 MB a HEAD povie, koľko už prišlo, aby sa po výpadku dalo pokračovať.
 */
import { randomUUID } from 'node:crypto';

const KUS = 6 * 1048576;
const CESTA = '/storage/v1/';

export function ulozisko(db) {
  const subory = new Map();
  const nahravania = new Map();
  /** Prepínače: koľko najbližších kusov sa má prerušiť, ako dlho trvá kus; čo všetko prišlo. */
  const stav = { prerus: 0, kusMs: 0, kusy: [], subory };

  /** Chyby úložiska majú kód 400 a skutočný dôvod vo vnútri – tak odpovedá Supabase. */
  const odmietni = (posli, kod, error, message) => posli(400, { statusCode: String(kod), error, message });
  const chybaDb = (posli, chyba) =>
    chyba.code === '42501' ? odmietni(posli, 403, 'Unauthorized', 'new row violates row-level security policy')
    : chyba.code === '23505' ? odmietni(posli, 409, 'Duplicate', 'The resource already exists')
    : odmietni(posli, 500, 'Internal', chyba.message);
  const zapis = (kto, meno) => db.ako(kto, (k) => k.query("insert into storage.objects (bucket_id, name) values ('katalogy', $1)", [meno]));
  async function overKos(posli, typ, bajty) {
    const { file_size_limit: najviac, allowed_mime_types: typy } = (await db.pool.query("select * from storage.buckets where id = 'katalogy'")).rows[0];
    if (bajty > Number(najviac)) return odmietni(posli, 413, 'Payload too large', 'The object exceeded the maximum allowed size') ?? false;
    if (!typy.includes(typ)) return odmietni(posli, 415, 'invalid_mime_type', `mime type ${typ} is not supported`) ?? false;
    return true;
  }

  /** Vráti false, keď adresa úložisku nepatrí. `kto` = id prihláseného, null = verejný kľúč, false = vypršané. */
  async function vybav({ metoda, adresa, hlavicky, telo, kto, posli, odpoved, poziadavka }) {
    if (!adresa.startsWith(CESTA)) return false;
    if (kto === false) return odmietni(posli, 403, 'Unauthorized', '"exp" claim timestamp check failed'), true;
    const cesta = decodeURIComponent(adresa.slice(CESTA.length));

    if (cesta === 'upload/resumable' && metoda === 'POST') {
      const meta = Object.fromEntries(hlavicky['upload-metadata'].split(',').map((x) => x.trim().split(' ')).map(([k, v]) => [k, Buffer.from(v, 'base64').toString()]));
      const dlzka = Number(hlavicky['upload-length']);
      if (hlavicky['tus-resumable'] !== '1.0.0' || meta.bucketName !== 'katalogy') return odmietni(posli, 400, 'InvalidRequest', 'bad request'), true;
      if (!(await overKos(posli, meta.contentType, dlzka))) return true;
      // Právo sa overí hneď, nie až po nahratí: záznam sa skúsi vložiť a vráti sa späť.
      try {
        await db.ako(kto, async (k) => {
          await k.query("insert into storage.objects (bucket_id, name) values ('katalogy', $1)", [meta.objectName]);
          throw Object.assign(new Error(), { code: 'ok' });
        });
      } catch (chyba) {
        if (chyba.code !== 'ok') return chybaDb(posli, chyba), true;
      }
      const id = randomUUID();
      nahravania.set(id, { meno: meta.objectName, typ: meta.contentType, dlzka, kusy: [], prislo: 0 });
      odpoved.setHeader('Location', `http://${hlavicky.host}/storage/v1/upload/resumable/${id}`);
      return posli(201), true;
    }

    const id = cesta.match(/^upload\/resumable\/(.+)$/)?.[1];
    if (id) {
      const n = nahravania.get(id);
      if (!n) return posli(404), true;
      odpoved.setHeader('Upload-Offset', String(n.prislo));
      odpoved.setHeader('Upload-Length', String(n.dlzka));
      if (metoda === 'HEAD') return posli(200), true;
      if (stav.kusMs) await new Promise((r) => setTimeout(r, stav.kusMs));
      if (stav.prerus > 0) {
        stav.prerus--;
        return poziadavka.socket.destroy(), true;
      }
      if (Number(hlavicky['upload-offset']) !== n.prislo) return posli(409), true;
      if (hlavicky['content-type'] !== 'application/offset+octet-stream' || (telo.length !== KUS && n.prislo + telo.length !== n.dlzka)) return posli(400), true;
      n.kusy.push(telo);
      n.prislo += telo.length;
      stav.kusy.push(telo.length);
      if (n.prislo === n.dlzka) {
        try {
          await zapis(kto, n.meno);
        } catch (chyba) {
          return chybaDb(posli, chyba), true;
        }
        subory.set(n.meno, Buffer.concat(n.kusy));
        nahravania.delete(id);
      }
      odpoved.setHeader('Upload-Offset', String(n.prislo));
      return posli(204), true;
    }

    const meno = cesta.match(/^object\/(?:authenticated\/)?katalogy\/(.+)$/)?.[1];
    if (meno && metoda === 'GET') {
      const { rowCount } = await db.ako(kto, (k) => k.query("select 1 from storage.objects where bucket_id = 'katalogy' and name = $1", [meno]));
      if (!rowCount || !subory.has(meno)) return odmietni(posli, 404, 'not_found', 'Object not found'), true;
      odpoved.writeHead(200, { 'content-type': meno.endsWith('.pdf') ? 'application/pdf' : 'image/jpeg' });
      return odpoved.end(subory.get(meno)), true;
    }
    if (meno && metoda === 'POST') {
      if (!(await overKos(posli, hlavicky['content-type'], telo.length))) return true;
      try {
        await zapis(kto, meno);
      } catch (chyba) {
        return chybaDb(posli, chyba), true;
      }
      subory.set(meno, telo);
      return posli(200, { Key: `katalogy/${meno}` }), true;
    }
    if (cesta === 'object/katalogy' && metoda === 'DELETE') {
      const { prefixes } = JSON.parse(telo.toString());
      const { rows } = await db.ako(kto, (k) => k.query("delete from storage.objects where bucket_id = 'katalogy' and name = any($1) returning name", [prefixes]));
      for (const { name } of rows) subory.delete(name);
      return posli(200, rows), true;
    }
    return posli(404, { message: 'neznáma adresa úložiska' }), true;
  }

  return { stav, vybav };
}
