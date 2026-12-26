import { fixture, fixtureCleanup, html, oneEvent } from '@open-wc/testing-helpers';
import '@/src/ia-bookreader/ia-bookreader.js';

window.ResizeObserver = class ResizeObserver {
  observe = () => {};
  unobserve = () => {};
  disconnect = () => {};
};

const MENUS = [
  { id: 'search', icon: html`<i></i>`, label: 'Search inside', component: html`<p class="search-panel"></p>` },
  { id: 'share', icon: html`<i></i>`, label: 'Share this book', component: html`<p class="share-panel"></p>` },
  { id: 'visualAdjustments', icon: html`<i></i>`, label: 'Visual adjustments', component: html`<p></p>` },
];

/** @returns {Promise<import('@/src/ia-bookreader/mobile-menu.js').BrMobileMenu>} */
const makeMenu = (openMenu = '') => fixture(html`
  <br-mobile-menu .menus=${MENUS} .shortcuts=${[MENUS[0]]} .openMenu=${openMenu}></br-mobile-menu>
`);
const $ = (el, selector) => el.shadowRoot.querySelector(selector);
const press = (button) => button.dispatchEvent(new MouseEvent('click', { bubbles: true }));

afterEach(() => fixtureCleanup());

describe('<br-mobile-menu>', () => {
  test('is closed by default', async () => {
    const el = await makeMenu();
    expect($(el, '#panel').hidden).toBe(true);
    expect($(el, '[aria-expanded="true"]')).toBeNull();
  });

  test('toggles a shortcut', async () => {
    const el = await makeMenu();
    setTimeout(() => press($(el, '.shortcut.search')));
    expect((await oneEvent(el, 'openMenuChanged')).detail.id).toBe('search');

    el.openMenu = 'search';
    await el.updateComplete;
    expect($(el, '.search-panel')).not.toBeNull();
    expect($(el, '.shortcut.search').getAttribute('aria-expanded')).toBe('true');

    setTimeout(() => press($(el, '.shortcut.search')));
    expect((await oneEvent(el, 'openMenuChanged')).detail.id).toBe('');
  });

  test('lists every menu without a shortcut under More', async () => {
    const el = await makeMenu('more');
    const items = [...el.shadowRoot.querySelectorAll('.menu-item')];
    expect(items.map(e => e.textContent.trim())).toEqual(['Share this book', 'Visual adjustments']);

    setTimeout(() => press(items[0]));
    expect((await oneEvent(el, 'openMenuChanged')).detail.id).toBe('share');
  });

  test('More stays marked as open while one of its menus is', async () => {
    const el = await makeMenu('share');
    expect($(el, '.share-panel')).not.toBeNull();
    expect($(el, '.more').getAttribute('aria-expanded')).toBe('true');
  });

  test('Escape closes, and returns focus to the button', async () => {
    const el = await makeMenu('share');
    setTimeout(() => $(el, '#panel').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    expect((await oneEvent(el, 'openMenuChanged')).detail.id).toBe('');
    expect(el.shadowRoot.activeElement).toBe($(el, '.more'));
  });

  test('closes when a search result is selected', async () => {
    const el = await makeMenu('search');
    setTimeout(() => $(el, '.search-panel').dispatchEvent(new CustomEvent('resultSelected', { bubbles: true })));
    expect((await oneEvent(el, 'openMenuChanged')).detail.id).toBe('');
  });
});

describe('<ia-bookreader> choosing between the menus', () => {
  const resizeTo = async (el, width) => {
    const target = document.createElement('div');
    el.bookreader = { animating: false, resize: () => {}, refs: { $br: [target] }, options: {} };
    el.handleResize({ contentRect: { width, height: 500 }, target });
    await el.updateComplete;
  };

  test('uses the mobile menu only when narrow', async () => {
    const el = await fixture(html`<ia-bookreader></ia-bookreader>`);
    expect($(el, 'br-mobile-menu')).toBeNull();

    await resizeTo(el, 390);
    expect($(el, 'br-mobile-menu')).not.toBeNull();
    expect(el.itemNav.menuContents).toEqual([]);

    await resizeTo(el, 900);
    expect($(el, 'br-mobile-menu')).toBeNull();
    expect(el.itemNav.menuContents).toBe(el.menuContents);
  });

  test('`updateSideMenu` drives the mobile menu when narrow', async () => {
    const el = await fixture(html`<ia-bookreader></ia-bookreader>`);
    await resizeTo(el, 390);
    el.updateSideMenu('search', 'toggle');
    expect(el.mobileMenu).toBe('search');
    el.updateSideMenu('search', 'toggle');
    expect(el.mobileMenu).toBe('');
    expect(el.itemNav.menuOpened).toBe(false);
  });
});
