// Site language: the visitor's own choice, else their IP country's language,
// else the browser's.
import { applyDictionary, type Dictionary } from './translateDom';
import { LANGUAGES, browserLanguage, isLang, languageForCountry, type Lang } from './languages';

const CHOICE_KEY = 'wx_language';
const COUNTRY_KEY = 'wx_country';
// Cloudflare answers this path itself on our own domain: no geo-IP service, no key
const COUNTRY_URL = 'https://nft.wattxchange.app/cdn-cgi/trace';

export type Loaders = Record<string, () => Promise<{ default: Dictionary }>>;
let loaders: Loaders = {};
let nested = false;

// `country` is the flag to show: the visitor's, or the picked language's
export interface LanguageState { lang: Lang; country: string }
let state: LanguageState = { lang: 'en', country: 'US' };
const listeners = new Set<() => void>();
let request = 0;

const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* storage blocked */ } };
const flagOf = (lang: Lang) => LANGUAGES.find((l) => l.code === lang)!.country;

async function show(next: LanguageState) {
  const mine = ++request;
  let dict: Dictionary = {};
  if (next.lang !== 'en') {
    try { dict = (await Object.entries(loaders).find(([path]) => path.endsWith(`/${next.lang}.json`))![1]()).default; }
    catch { return; } // offline or an old tab after a deploy: keep the current language
  }
  if (mine !== request) return; // a newer choice won
  document.documentElement.lang = next.lang;
  applyDictionary(dict, nested);
  state = next;
  listeners.forEach((l) => l());
}

export function setLanguage(lang: Lang) {
  write(CHOICE_KEY, lang);
  void show({ lang, country: flagOf(lang) });
}

async function lookUpCountry(): Promise<string | null> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 4000);
  try {
    const text = await (await fetch(COUNTRY_URL, { signal: ctl.signal, cache: 'no-store', credentials: 'omit' })).text();
    const cc = /^loc=([A-Z]{2})$/m.exec(text)?.[1];
    return cc && cc !== 'XX' ? cc : null; // XX: unknown
  } catch { return null; } finally { clearTimeout(timer); }
}

/** `translateValues`: also translate the values inside a pattern (static pages only). */
export async function initLanguage(from: Loaders, translateValues = false) {
  loaders = from;
  nested = translateValues;
  const chosen = read(CHOICE_KEY);
  if (isLang(chosen)) { await show({ lang: chosen, country: flagOf(chosen) }); return; }
  // Start with last visit's country so returning visitors don't see English first
  const last = read(COUNTRY_KEY);
  if (last) void show({ lang: languageForCountry(last), country: last });
  const country = await lookUpCountry();
  if (read(CHOICE_KEY)) return; // picked while we were looking
  if (country) {
    write(COUNTRY_KEY, country);
    if (country !== last) await show({ lang: languageForCountry(country), country });
  } else if (!last) {
    const lang = browserLanguage() ?? 'en';
    await show({ lang, country: flagOf(lang) });
  }
}

export const getLanguage = () => state;
export function onLanguage(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; }
