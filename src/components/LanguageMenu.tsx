// Header language menu: the country's flag and abbreviation; click to pick another language.
import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Check } from 'lucide-react';
import { setLanguage, useLanguage } from '../i18n';
import { LANGUAGES } from '../i18n/languages';

function Flag({ country }: { country: string }) {
  return (
    <img
      src={`${import.meta.env.BASE_URL}flags/${country}.svg`}
      alt=""
      className="w-5 h-3.5 rounded-sm object-cover shrink-0"
      onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }}
    />
  );
}

export default function LanguageMenu({ compact = false }: { compact?: boolean }) {
  const { lang, country } = useLanguage();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [open]);

  return (
    <div className="relative" ref={box}>
      <button
        onClick={() => setOpen((v) => !v)}
        title="Change language"
        aria-label="Change language"
        aria-expanded={open}
        className={`flex items-center transition-colors ${compact ? 'gap-1.5 py-1 pr-2 text-xs text-gray-300' : 'gap-2 px-3 py-2 text-sm bg-gray-900/50 hover:bg-gray-800/50 border border-gray-700 rounded-lg'}`}
      >
        <Flag key={country} country={country} />
        <span className="font-medium" translate="no">{country}</span>
        <ChevronDown className={`${compact ? 'w-3 h-3' : 'w-4 h-4'} text-gray-400`} />
      </button>
      {open && (
        <div translate="no" className={`absolute ${compact ? 'left-0' : 'right-0'} mt-2 w-48 max-h-[70vh] overflow-y-auto bg-gray-950 border border-gray-700 rounded-lg shadow-xl z-50 py-1`}>
          {LANGUAGES.map((l) => (
            <button
              key={l.code}
              lang={l.code}
              aria-current={l.code === lang}
              onClick={() => { setLanguage(l.code); setOpen(false); }}
              className="w-full flex items-center gap-2 px-3 py-2 text-sm hover:bg-gray-800 text-left"
            >
              <Flag country={l.country} />
              <span className="flex-1">{l.name}</span>
              {l.code === lang && <Check className="w-4 h-4 text-emerald-400" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
