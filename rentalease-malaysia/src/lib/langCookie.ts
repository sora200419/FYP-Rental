import { toLanguage, type Language } from './i18n';

export const LANG_COOKIE_NAME = 're_lang';

/** Persists the user's EN/BM choice in a SameSite=Lax cookie for public & auth screens. */
export function setLanguageCookie(lang: Language): void {
  if (typeof document === 'undefined') return;
  document.cookie = `${LANG_COOKIE_NAME}=${lang}; Path=/; Max-Age=31536000; SameSite=Lax`;
}

/** Resolves initial UI language: authenticated session preference takes priority over cookie. */
export function resolveRequestLanguage(
  sessionLang?: string | null,
  cookieLang?: string | null,
): Language {
  return toLanguage(sessionLang ?? cookieLang);
}
