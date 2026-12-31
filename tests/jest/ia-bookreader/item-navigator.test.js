import { html, elementUpdated, fixtureSync, fixtureCleanup } from '@open-wc/testing-helpers';
import sinon from 'sinon';
import { ModalManager } from '@internetarchive/modal-manager';
import { SharedResizeObserver } from '@internetarchive/shared-resize-observer';
import '@/src/ia-bookreader/ia-bookreader.js';

/**
 * Covers how <ia-bookreader> drives the item navigator it renders
 * (@internetarchive/elements `ia-item-navigator`).
 */

window.ResizeObserver = class ResizeObserver {
  observe = sinon.fake()
  unobserve = sinon.fake()
  disconnect = sinon.fake()
};

beforeEach(() => {
  window.archive_analytics = { send_event_no_sampling: sinon.fake() };
});
afterEach(() => {
  fixtureCleanup();
  sinon.restore();
});

const brStub = () => ({
  resize: sinon.fake(),
  currentIndex: sinon.fake(),
  jumpToIndex: sinon.fake(),
  isFullscreen: () => false,
  options: { enableMultipleBooks: true },
  refs: {},
});

async function mount(extra = {}) {
  const el = fixtureSync(html`
    <ia-bookreader
      .item=${{ metadata: { identifier: 'foo', creator: 'bar', title: 'baz' } }}
      .baseHost=${'https://foo.archive.org'}
      .sharedObserver=${new SharedResizeObserver()}
      .modal=${new ModalManager()}
    >
      <div slot="main"><div id="BookReader"></div></div>
    </ia-bookreader>
  `);
  el.bookreader = brStub();
  el.menuContents = [
    { id: 'search', icon: html`<span>s</span>`, label: 'Search', component: html`<p id="search-panel">search</p>` },
    { id: 'share', icon: html`<span>h</span>`, label: 'Share', component: html`<p id="share-panel">share</p>` },
  ];
  el.menuShortcuts = [{ id: 'search', icon: html`<span>s</span>`, label: 'Search' }];
  Object.assign(el, extra);
  await elementUpdated(el);
  await el.itemNav.updateComplete;
  return el;
}

describe('<ia-bookreader> item navigator', () => {
  test('renders the elements navigator, defined and upgraded', async () => {
    const el = await mount();
    expect(el.itemNav.tagName).toEqual('IA-ITEM-NAVIGATOR');
    expect(customElements.get('ia-item-navigator')).toBeDefined();
    expect(customElements.get('iaux-item-navigator')).toBeUndefined();
  });

  test('passes the identifier string and baseHost, not the whole item', async () => {
    const el = await mount();
    expect(el.itemNav.identifier).toEqual('foo');
    expect(el.itemNav.baseHost).toEqual('https://foo.archive.org');
  });

  test('menu shortcut buttons open and close the side menu', async () => {
    const el = await mount();
    const nav = el.itemNav;
    expect(nav.menuOpened).toBeFalsy();

    nav.shadowRoot.querySelector('button.shortcut.search').click();
    await nav.updateComplete;
    expect(nav.menuOpened).toEqual(true);
    expect(nav.openMenu).toEqual('search');

    nav.toggleMenu();
    await nav.updateComplete;
    expect(nav.menuOpened).toEqual(false);
  });

  test('updateSideMenu opens the requested menu through openShortcut', async () => {
    const el = await mount();
    el.updateSideMenu('share', 'open');
    await el.itemNav.updateComplete;
    expect(el.itemNav.openMenu).toEqual('share');
    expect(el.itemNav.menuOpened).toEqual(true);
  });

  test('menu toggle button shows the menu panels', async () => {
    const el = await mount();
    const nav = el.itemNav;
    nav.toggleMenu(true);
    await nav.updateComplete;
    expect(nav.shadowRoot.querySelector('ia-itemnav-menu-slider')).not.toBeNull();
  });

  test('fullscreen reflects onto the navigator for the viewportinfullscreen styling', async () => {
    const el = await mount();
    expect(el.itemNav.hasAttribute('viewportinfullscreen')).toEqual(false);
    el.fullscreen = true;
    await elementUpdated(el);
    await el.itemNav.updateComplete;
    expect(el.itemNav.hasAttribute('viewportinfullscreen')).toEqual(true);
  });

  test('themes the navigator with its current custom properties, not the old iaux names', () => {
    const css = customElements.get('ia-bookreader').styles.cssText;
    for (const prop of [
      '--item-navigator-menu-button-label-display',
      '--item-navigator-menu-slider-bg',
      '--item-navigator-active-button-bg',
      '--item-navigator-text-color',
    ]) {
      expect(css).toContain(prop);
    }
    for (const old of ['--menuButtonLabelDisplay', '--menuSliderBg', '--activeButtonBg', 'iaux-item-navigator']) {
      expect(css).not.toContain(old);
    }
  });
});
