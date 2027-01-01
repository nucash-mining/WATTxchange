// The languages the site is translated into, and which one each country gets.
export type Lang = 'en' | 'es' | 'pt' | 'fr' | 'de' | 'ru' | 'tr' | 'vi' | 'zh' | 'ja' | 'ko';

export interface Language { code: Lang; name: string; country: string }

// `country` is the flag and abbreviation shown for the language once it is picked.
export const LANGUAGES: Language[] = [
  { code: 'en', name: 'English', country: 'US' },
  { code: 'es', name: 'Español', country: 'ES' },
  { code: 'pt', name: 'Português', country: 'BR' },
  { code: 'fr', name: 'Français', country: 'FR' },
  { code: 'de', name: 'Deutsch', country: 'DE' },
  { code: 'ru', name: 'Русский', country: 'RU' },
  { code: 'tr', name: 'Türkçe', country: 'TR' },
  { code: 'vi', name: 'Tiếng Việt', country: 'VN' },
  { code: 'zh', name: '简体中文', country: 'CN' },
  { code: 'ja', name: '日本語', country: 'JP' },
  { code: 'ko', name: '한국어', country: 'KR' },
];

// Countries not listed here get English.
const COUNTRIES: Partial<Record<Lang, string>> = {
  es: 'ES MX AR CO CL PE VE EC GT CU BO DO HN PY SV NI CR PA UY PR GQ',
  pt: 'BR PT AO MZ CV GW ST TL',
  fr: 'FR MC SN CI CM ML BF NE TG BJ GA CG CD GN TD CF DJ KM MG HT RE GP MQ GF YT NC PF PM WF BL MF',
  de: 'DE AT LI',
  ru: 'RU BY KZ KG',
  tr: 'TR',
  vi: 'VN',
  zh: 'CN SG',
  ja: 'JP',
  ko: 'KR KP',
};

// Countries with more than one of our languages: the browser's setting picks
// between them, and the first is used when it names neither.
const SHARED: Record<string, Lang[]> = {
  CA: ['en', 'fr'], CH: ['de', 'fr'], BE: ['fr', 'de', 'en'], LU: ['fr', 'de'], SG: ['en', 'zh'],
};

export const isLang = (v: unknown): v is Lang => LANGUAGES.some((l) => l.code === v);

export function browserLanguage(among?: Lang[]): Lang | null {
  for (const tag of navigator.languages ?? [navigator.language]) {
    const code = tag?.slice(0, 2).toLowerCase();
    if (isLang(code) && (!among || among.includes(code))) return code;
  }
  return null;
}

export function languageForCountry(country: string): Lang {
  const shared = SHARED[country];
  if (shared) return browserLanguage(shared) ?? shared[0];
  for (const [lang, list] of Object.entries(COUNTRIES)) if (list.split(' ').includes(country)) return lang as Lang;
  return 'en';
}
