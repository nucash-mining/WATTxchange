// Language for the static pages (pools, miner setup, ALT staking). Built to
// /i18n-pages.js; shares the app's saved choice and adds the same menu.
import { translate, type Dictionary } from './translateDom';
import { getLanguage, initLanguage, onLanguage, setLanguage } from './core';
import { LANGUAGES, type Lang } from './languages';

const title = document.title;

function addMenu() {
  const host = document.querySelector('nav .wrap') ?? document.querySelector('header');
  if (!host) return;
  const box = document.createElement('span');
  box.style.cssText = 'position:relative;display:inline-flex;align-items:center;gap:7px;padding:6px 10px;border:1px solid #3a4a52;border-radius:8px;font-size:14px;line-height:1.4';
  // The miner setup header isn't a flex row
  if (getComputedStyle(host).display !== 'flex') box.style.float = 'right';
  const flag = document.createElement('img');
  flag.alt = '';
  flag.style.cssText = 'width:20px;height:14px;object-fit:cover;border-radius:2px';
  flag.onerror = () => { flag.style.visibility = 'hidden'; };
  const code = document.createElement('span');
  code.translate = false;
  const arrow = document.createElement('span');
  arrow.textContent = '▾';
  arrow.setAttribute('aria-hidden', 'true');
  // An invisible native list over the flag: keyboard, screen reader and phone support for free
  const list = document.createElement('select');
  list.setAttribute('aria-label', 'Change language');
  list.title = 'Change language';
  list.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;margin:0;padding:0;opacity:0;cursor:pointer;font-size:16px;color:#e9f0f0;background:#132023';
  for (const l of LANGUAGES) {
    const o = new Option(l.name, l.code);
    o.translate = false;
    o.lang = l.code;
    list.append(o);
  }
  list.onchange = () => setLanguage(list.value as Lang);
  list.onfocus = () => { if (list.matches(':focus-visible')) box.style.outline = '2px solid currentColor'; };
  list.onblur = () => { box.style.outline = ''; };
  box.append(flag, code, arrow, list);
  if (box.style.float) host.prepend(box); else host.append(box);

  const show = () => {
    const { lang, country } = getLanguage();
    flag.style.visibility = '';
    flag.src = `/flags/${country}.svg`;
    code.textContent = country;
    list.value = lang;
  };
  show();
  onLanguage(show);
}

addMenu();
onLanguage(() => {
  document.title = translate(title);
  dispatchEvent(new Event('wx-language')); // the charts redraw their dates
});
void initLanguage(import.meta.glob<{ default: Dictionary }>('./locales/pages/*.json'), true);
