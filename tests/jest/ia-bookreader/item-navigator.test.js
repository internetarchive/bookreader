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

  test('the toggle button opens and closes the drawer', async () => {
    const el = await mount();
    const nav = el.itemNav;
    const frame = () => nav.shadowRoot.querySelector('#frame');
    expect(frame().classList.contains('open')).toEqual(false);

    nav.shadowRoot.querySelector('button.toggle-menu').click();
    await nav.updateComplete;
    expect(nav.menuOpened).toEqual(true);
    expect(frame().classList.contains('open')).toEqual(true);

    nav.shadowRoot.querySelector('button.toggle-menu').click();
    await nav.updateComplete;
    expect(frame().classList.contains('open')).toEqual(false);
  });

  test('marks the navigator loaded so its own loading area gives way to the book', async () => {
    const el = await mount();
    const nav = el.itemNav;
    expect(nav.loaded).toEqual(true);
    expect(nav.shadowRoot.querySelector('.loading-area')).toBeNull();
    expect(nav.shadowRoot.querySelector('#reader').hasAttribute('aria-busy')).toEqual(false);
  });

  test('fullscreen reflects onto the navigator for the viewportinfullscreen styling', async () => {
    const el = await mount();
    expect(el.itemNav.hasAttribute('viewportinfullscreen')).toEqual(false);
    el.fullscreen = true;
    await elementUpdated(el);
    await el.itemNav.updateComplete;
    expect(el.itemNav.hasAttribute('viewportinfullscreen')).toEqual(true);
  });

  test('only sets custom properties the navigator (or its panels) actually reads', () => {
    const IaBookReader = customElements.get('ia-bookreader');
    const navStyles = [
      customElements.get('ia-item-navigator'),
      customElements.get('ia-itemnav-menu-slider'),
      customElements.get('ia-itemnav-menu-button'),
      customElements.get('ia-itemnav-share-panel'),
      customElements.get('ia-itemnav-viewable-files-panel'),
    ].map(c => [c.styles].flat(Infinity).map(s => s.cssText).join('\n')).join('\n');

    const setByBookreader = IaBookReader.styles.cssText
      .match(/--item-navigator-[a-z-]+(?=\s*:)/g);
    expect(setByBookreader.length).toBeGreaterThan(5);
    // Set ahead of the elements release that reads it (see ia-bookreader.js);
    // remove from this list once the pinned version has it.
    const notYetInPinnedRelease = ['--item-navigator-theater-inset'];
    for (const prop of new Set(setByBookreader)) {
      if (notYetInPinnedRelease.includes(prop)) continue;
      expect(navStyles).toContain(`var(${prop}`);
    }
    // The old iaux property names are no longer read by anything.
    for (const old of ['--menuButtonLabelDisplay', '--menuSliderBg', '--activeButtonBg']) {
      expect(IaBookReader.styles.cssText).not.toContain(old);
    }
  });
});
