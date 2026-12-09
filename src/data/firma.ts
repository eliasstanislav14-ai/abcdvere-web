/**
 * ÚDAJE FIRMY – jedno miesto pre všetko, čo sa môže časom zmeniť.
 *
 * Zdroj údajov: ZADANIE.md (kapitoly 5.4, 5.7 a 6). Nič tu nie je vymyslené.
 * Prázdna hodnota ('') znamená „zatiaľ nemáme“ – web sa podľa toho sám zariadi
 * (napr. bez odkazu na rezerváciu ukáže telefón).
 */

export interface Adresa {
  ulica: string;
  psc: string;
  mesto: string;
  /** Poloha na mape. `null` = zatiaľ nepoznáme, navigácia použije text adresy. */
  suradnice: { sirka: number; dlzka: number } | null;
}

/** Čas vo formáte 'H:MM'. `null` = zatvorené. */
export type HodinyDna = { od: string; do: string } | null;

export const firma = {
  nazov: 'ABC DVERE s. r. o.',
  znacka: 'ABC DVERE',

  // --- Kontakt -------------------------------------------------------------
  telefon: {
    text: '0918 729 707',
    odkaz: 'tel:+421918729707',
  },
  email: 'abcdvere@gmail.com',
  domena: 'abcdvere.com',

  // --- Showroom a sťahovanie (kapitola 5.4) --------------------------------
  adresa: {
    sucasna: {
      ulica: 'Čapajevova 9',
      psc: '080 01',
      mesto: 'Prešov',
      suradnice: { sirka: 49.0026169, dlzka: 21.2362747 },
    } satisfies Adresa,
    nova: {
      ulica: 'Čapajevova 15',
      psc: '080 01',
      mesto: 'Prešov',
      suradnice: null,
    } satisfies Adresa,
  },
  /**
   * Dátum sťahovania na novú adresu vo formáte 'RRRR-MM-DD' (napr. '2027-03-01').
   * Prázdne = dátum ešte nie je známy, web je v režime „pripravujeme“.
   */
  datumStahovania: '',

  // --- Otváracie hodiny ----------------------------------------------------
  casovePasmo: 'Europe/Bratislava',
  otvaracieHodiny: {
    pondelok: { od: '10:00', do: '15:00' },
    utorok: { od: '9:00', do: '15:00' },
    streda: { od: '9:00', do: '15:00' },
    stvrtok: { od: '9:00', do: '15:00' },
    piatok: { od: '9:00', do: '15:00' },
    sobota: null,
    nedela: null,
  } satisfies Record<string, HodinyDna>,
  /**
   * Dni, keď je zatvorené aj mimo víkendu (sviatky, dovolenka), vo formáte 'RRRR-MM-DD'.
   * Zoznam sa doplní v etape 1 spolu so živým stavom „Dnes otvorené do…“ v hlavičke.
   */
  sviatky: [] as string[],

  // --- Odkazy --------------------------------------------------------------
  odkazy: {
    /** Odkaz na udalosť v Cal.com. Prázdne = namiesto kalendára sa ukáže telefón a „Zavolajte mi späť“. */
    rezervaciaUrl: '',
    facebook: 'https://www.facebook.com/abcdverepresov/',
    instagram: 'https://www.instagram.com/abcdverepresov/',
  },
  google: {
    placeId: 'ChIJN9WEKZzyPkcRN6RnuQTCXMY',
    profil: 'https://www.google.com/maps/place/?q=place_id:ChIJN9WEKZzyPkcRN6RnuQTCXMY',
    napisatRecenziu: 'https://search.google.com/local/writereview?placeid=ChIJN9WEKZzyPkcRN6RnuQTCXMY',
  },

  // --- Dopytový formulár (kapitola 6.2) ------------------------------------
  formular: {
    /** Prístupový kľúč služby pre formuláre. Prázdne = skúšobný režim, nič sa neodosiela. */
    kluc: '',
    prijemca: 'abcdvere@gmail.com',
  },

  // --- Vizualizácia (kapitola 6.5) -----------------------------------------
  vizualizacia: {
    /** Hlavný vypínač. Zapína sa až po dohode s majiteľom o nákladoch. */
    zapnuta: false,
    /** Adresa funkcie v Supabase. Prázdne = funkcia ešte neexistuje. */
    adresaFunkcie: '',
    limity: {
      naNavstevnikaZaDen: 3,
      zaDen: 40,
      zaMesiac: 400,
    },
  },

  // --- Údaje firmy do pätičky a na stránku o ochrane údajov ----------------
  udajeFirmy: {
    sidlo: 'Čapajevova 4919/15, 080 01 Prešov',
    ico: '52520242',
    dic: '2121054617',
    icDph: 'SK2121054617',
    vznik: '2019-07-20',
    register: 'Obchodný register Okresného súdu Prešov, oddiel: Sro, vložka č. 38648/P',
  },
} as const;
