import {
  html,
  fixtureSync,
  fixtureCleanup,
} from '@open-wc/testing-helpers';
import { render } from 'lit';
import bookmarkIcon from '@internetarchive/elements/icons/bookmark';
import bookmarkHollowIcon from '@internetarchive/elements/icons/bookmark-hollow';
import '@/src/plugins/bookmarks/bookmark-button.js';
import sinon from 'sinon';

/** The outline of a glyph, so tests can tell the hollow and filled bookmarks apart */
const glyphPath = (glyph) => {
  const host = document.createElement('div');
  render(glyph, host);
  return host.querySelector('path').getAttribute('d');
};

afterEach(() => {
  sinon.restore();
  fixtureCleanup();
});

describe('<bookmark-button>', () => {
  test('sets default properties', async () => {
    const el = fixtureSync(html`<bookmark-button></bookmark-button>`);

    expect(el.side).toBeUndefined();
    expect(el.state).toEqual('hollow');
  });
  test('Event: fires `@bookmarkButtonClicked on click', async () => {
    const el = fixtureSync(html`<bookmark-button></bookmark-button>`);
    let buttonClicked = false;
    el.addEventListener('bookmarkButtonClicked', () => { buttonClicked = true; });
    const eventStub = { preventDefault: sinon.fake()};
    el.handleClick(eventStub);
    await el.updateComplete;

    expect(buttonClicked).toBeTruthy();
    expect(eventStub.preventDefault.callCount).toEqual(1);
  });
  test('Title: Toggles title between `Add/Remove bookmark`', async () => {
    const el = fixtureSync(html`<bookmark-button></bookmark-button>`);
    expect(el.title).toEqual('Add bookmark');
    expect(el.state).toEqual('hollow');

    el.state = 'filled';
    await el.updateComplete;

    expect(el.title).toEqual('Remove bookmark');
    expect(el.state).not.toEqual('hollow');
  });
  test('Icon: shows the hollow bookmark until the page is bookmarked, then the filled one', async () => {
    const el = fixtureSync(html`<bookmark-button></bookmark-button>`);
    const shownPath = () => el.shadowRoot.querySelector('button svg path').getAttribute('d');
    await el.updateComplete;

    expect(el.shadowRoot.querySelectorAll('button svg')).toHaveLength(1);
    expect(shownPath()).toEqual(glyphPath(bookmarkHollowIcon));

    el.state = 'filled';
    await el.updateComplete;

    expect(el.shadowRoot.querySelectorAll('button svg')).toHaveLength(1);
    expect(shownPath()).toEqual(glyphPath(bookmarkIcon));
    expect(glyphPath(bookmarkIcon)).not.toEqual(glyphPath(bookmarkHollowIcon));
  });
});
