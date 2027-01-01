// The app's side of the language code: its dictionaries and the React hook.
import { useSyncExternalStore } from 'react';
import type { Dictionary } from './translateDom';
import { getLanguage, initLanguage as init, onLanguage, type LanguageState } from './core';

export { setLanguage } from './core';

export const initLanguage = () => init(import.meta.glob<{ default: Dictionary }>('./locales/*.json'));

export function useLanguage(): LanguageState {
  return useSyncExternalStore(onLanguage, getLanguage);
}
