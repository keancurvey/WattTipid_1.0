import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

// Every file in locales/<lng>/<namespace>.json is bundled; English and Filipino must stay in step (tests/i18n.test.js).
const files = import.meta.glob('./locales/*/*.json', { eager: true, import: 'default' });
const resources = {};
for (const [path, json] of Object.entries(files)) {
  const [, lng, ns] = path.match(/\.\/locales\/([^/]+)\/([^/]+)\.json$/);
  (resources[lng] ??= {})[ns] = json;
}

export const LANGUAGES = ['en', 'fil'];
const STORAGE_KEY = 'watttipid.lang';

function savedLanguage() {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return LANGUAGES.includes(value) ? value : 'en';
  } catch {
    return 'en';
  }
}

i18n.use(initReactI18next).init({
  resources,
  lng: savedLanguage(),
  fallbackLng: 'en',
  ns: Object.keys(resources.en),
  defaultNS: 'common',
  interpolation: { escapeValue: false },
  initAsync: false,
  react: { useSuspense: false },
});

document.documentElement.lang = i18n.language;
i18n.on('languageChanged', (lng) => {
  document.documentElement.lang = lng;
  try {
    localStorage.setItem(STORAGE_KEY, lng);
  } catch {
    // Storage can be blocked; the choice then lasts until the page closes.
  }
});

export default i18n;
