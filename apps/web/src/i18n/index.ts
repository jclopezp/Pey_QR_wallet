import { createContext, useContext } from 'react';
import { es } from './es-MX';
import { en } from './en';
export type Locale = 'es-MX' | 'en';
export type TextKey = keyof typeof es;
export const texts = { 'es-MX': es, en };
export const I18n = createContext<{ locale: Locale; t: (key: TextKey) => string }>({
  locale: 'es-MX',
  t: (key) => es[key],
});
export const useI18n = () => useContext(I18n);
export function preference(key: string, fallback: string) {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}
export function remember(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* Private browsing may disable storage. */
  }
}
