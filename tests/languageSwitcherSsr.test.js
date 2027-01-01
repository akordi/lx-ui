// @vitest-environment node
import { test, expect } from 'vitest';
import { ref } from 'vue';
import { createRouter, createMemoryHistory } from 'vue-router';
import { createLxLanguageSwitcher } from '@/lib';

const SUPPORTED = ['lv', 'en', 'ru'];
const Page = { render: () => null };

function fakeI18n(locale = 'lv') {
  const localeRef = ref(locale);
  const availableLocales = ['lv'];
  const loaded = {};
  return {
    loaded,
    global: {
      locale: localeRef,
      availableLocales,
      setLocaleMessage: (l, messages) => {
        availableLocales.push(l);
        loaded[l] = messages;
      },
      t: (key) => `${localeRef.value}:${key}`,
    },
  };
}

function createSwitcher(options = {}) {
  const i18n = options.i18n ?? fakeI18n();
  const switcher = createLxLanguageSwitcher({
    i18n,
    supportedLocales: SUPPORTED,
    defaultLocale: 'lv',
    ...options,
  });
  return { i18n, switcher };
}

function createLocalizedRouter(switcher) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      switcher.catchAllRoute,
      {
        path: switcher.routePath,
        component: Page,
        children: [
          { path: '', name: 'home', component: Page },
          { path: 'about', name: 'about', component: Page },
        ],
      },
    ],
  });
  switcher.install(router);
  return router;
}

test('runs without browser globals', () => {
  expect(typeof window).toBe('undefined');
  expect(typeof document).toBe('undefined');
  expect(typeof localStorage).toBe('undefined');
});

test('without a URL prefix the active i18n locale is kept on the server', async () => {
  const { i18n, switcher } = createSwitcher({ i18n: fakeI18n('en') });

  await switcher.ready;

  expect(i18n.global.locale.value).toBe('en');
  expect(switcher.selectedLanguageId.value).toBe('en');
});

test('without a URL prefix an unsupported i18n locale falls back to the default on the server', async () => {
  const { i18n, switcher } = createSwitcher({ i18n: fakeI18n('de') });

  await switcher.ready;

  expect(i18n.global.locale.value).toBe('lv');
  expect(switcher.selectedLanguageId.value).toBe('lv');
  expect(switcher.getPreferredLocale()).toBe('lv');
});

test('a server-rendered request takes its locale from the URL', async () => {
  const { i18n, switcher } = createSwitcher({ urlPrefix: true });
  const router = createLocalizedRouter(switcher);

  await router.push('/en/about?x=1#top');

  expect(router.currentRoute.value.fullPath).toBe('/en/about?x=1#top');
  expect(i18n.global.locale.value).toBe('en');
  expect(switcher.selectedLanguage.value).toEqual({ id: 'en', name: 'en:languages.en' });
});

test('a path without a locale is redirected to the default locale on the server', async () => {
  const { i18n, switcher } = createSwitcher({ urlPrefix: true });
  const router = createLocalizedRouter(switcher);

  await router.push('/about?x=1');

  expect(router.currentRoute.value.fullPath).toBe('/lv/about?x=1');
  expect(i18n.global.locale.value).toBe('lv');
});

test('an unsupported locale in the URL is replaced with the default one on the server', async () => {
  const { switcher } = createSwitcher({ urlPrefix: true });
  const router = createLocalizedRouter(switcher);

  await router.push('/de/about');

  expect(router.currentRoute.value.fullPath).toBe('/lv/about');
});

test('messages of the URL locale are loaded before the server renders', async () => {
  const requested = [];
  const { i18n, switcher } = createSwitcher({
    urlPrefix: true,
    loadMessages: async (locale) => {
      requested.push(locale);
      return { default: { hello: locale } };
    },
  });
  const router = createLocalizedRouter(switcher);

  await router.push('/ru');

  expect(requested).toEqual(['ru']);
  expect(i18n.loaded.ru).toEqual({ hello: 'ru' });
  expect(i18n.global.locale.value).toBe('ru');
});

test('the locale change callback runs on the server without a document', async () => {
  const changes = [];
  const { switcher } = createSwitcher({
    urlPrefix: true,
    onLocaleChange: (locale, previous) => changes.push([locale, previous]),
  });

  expect(await switcher.handleLocaleRouting({ path: '/lv', params: { lang: 'lv' } })).toBeNull();
  expect(await switcher.handleLocaleRouting({ path: '/en', params: { lang: 'en' } })).toBeNull();

  expect(changes).toEqual([['en', 'lv']]);
});

test('updateSeoLinks does nothing on the server', () => {
  const { switcher } = createSwitcher({ urlPrefix: true });

  expect(switcher.updateSeoLinks('/en/about')).toBeUndefined();
  expect(switcher.updateSeoLinks({ path: '/lv' })).toBeUndefined();
});

test('switcher state is not shared between server requests', async () => {
  const first = createSwitcher({ urlPrefix: true });
  const second = createSwitcher({ urlPrefix: true });

  await createLocalizedRouter(first.switcher).push('/en');
  await createLocalizedRouter(second.switcher).push('/ru/about');

  expect(first.i18n.global.locale.value).toBe('en');
  expect(first.switcher.selectedLanguageId.value).toBe('en');
  expect(second.i18n.global.locale.value).toBe('ru');
  expect(second.switcher.selectedLanguageId.value).toBe('ru');
});
