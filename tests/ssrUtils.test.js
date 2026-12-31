// @vitest-environment node
import { test, expect, vi, beforeEach, afterEach } from 'vitest';
import { createSSRApp, h } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { remToPx } from '@/utils/generalUtils';
import { generateUUID } from '@/utils/stringUtils';
import { getClosestExceededParent, hasInternalOverflow } from '@/utils/overflowUtils';
import { trackNavigationState, resetNavigationTracking } from '@/utils/navigationState';

const IdProbe = {
  setup() {
    const ids = [generateUUID(), generateUUID()];
    return () => h('i', { id: ids[0], 'data-second': ids[1] });
  },
};

function createProbeApp() {
  return createSSRApp({ render: () => h('div', [h(IdProbe), h(IdProbe)]) });
}

beforeEach(() => {
  vi.resetModules();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

test('remToPx assumes a 16px root font size on the server', () => {
  expect(remToPx(1)).toBe(16);
  expect(remToPx(2.5)).toBe(40);
  expect(remToPx(0)).toBe(0);
});

test('overflow checks report no overflow on the server', () => {
  const target = { $el: { parentElement: {} } };

  expect(getClosestExceededParent(target)).toBeNull();
  expect(getClosestExceededParent(target, { direction: 'vertical' })).toBeNull();
  expect(hasInternalOverflow(target)).toBe(false);
  expect(hasInternalOverflow(undefined)).toBe(false);
});

test('navigation tracking leaves a server-wide sessionStorage untouched', () => {
  const storage = {
    getItem: vi.fn(() => null),
    setItem: vi.fn(),
    removeItem: vi.fn(),
  };
  vi.stubGlobal('sessionStorage', storage);

  trackNavigationState({ name: 'home', params: {}, query: {} });
  resetNavigationTracking();

  expect(storage.getItem).not.toHaveBeenCalled();
  expect(storage.setItem).not.toHaveBeenCalled();
  expect(storage.removeItem).not.toHaveBeenCalled();
});

test('generateUUID outside a component returns a random LX-prefixed id', () => {
  const first = generateUUID();
  const second = generateUUID();

  expect(first).toMatch(/^LX[0-9a-f]{32}$/);
  expect(second).toMatch(/^LX[0-9a-f]{32}$/);
  expect(first).not.toBe(second);
});

test('generateUUID inside a component repeats the same ids on every render of the app', async () => {
  const serverHtml = await renderToString(createProbeApp());
  const hydrationHtml = await renderToString(createProbeApp());
  const ids = [...serverHtml.matchAll(/(?:id|data-second)="([^"]+)"/g)].map((match) => match[1]);

  expect(ids).toHaveLength(4);
  expect(new Set(ids).size).toBe(4);
  expect(hydrationHtml).toBe(serverHtml);
});

test('createLx puts component ids on the LX prefix', async () => {
  const { createLx } = await import('@/lib');
  const app = createProbeApp();
  app.use(createLx, { systemId: 'ssr-utils', environment: 'test' });

  const html = await renderToString(app);

  expect(app.config.idPrefix).toBe('LX');
  expect(html).toMatch(/ id="LX-[^"]+"/);
  expect(html).toMatch(/ data-second="LX-[^"]+"/);
});

test('createLx keeps an id prefix the application has already set', async () => {
  const { createLx } = await import('@/lib');
  const app = createProbeApp();
  app.config.idPrefix = 'app';
  app.use(createLx, { systemId: 'ssr-utils', environment: 'test' });

  const html = await renderToString(app);

  expect(app.config.idPrefix).toBe('app');
  expect(html).toMatch(/ id="app-[^"]+"/);
});
