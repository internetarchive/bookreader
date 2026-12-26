// @ts-check
import { LitElement, html, css, nothing } from 'lit';
import { ifDefined } from 'lit/directives/if-defined.js';
import '@internetarchive/icon-ellipses/icon-ellipses.js';
import '@internetarchive/icon-close/icon-close.js';

/**
 * @typedef {object} MenuProvider
 * @property {string} id
 * @property {any} icon
 * @property {string} [label]
 * @property {any} [menuDetails] eg "(12 results)"
 * @property {any} [component] contents of the menu's panel
 * @property {any} [actionButton] eg the sort button for volumes
 */

/** `openMenu` value for when the list of all the other menus is open */
const MORE = 'more';

/**
 * Menu for narrow screens: a horizontal bar above the book, whose panels drop down
 * over the top of the book. Shows the same menus as the side menu it replaces.
 *
 * @fires BrMobileMenu#openMenuChanged with `detail.id`, '' if closed
 */
export class BrMobileMenu extends LitElement {
  static get properties() {
    return {
      menus: { type: Array },
      shortcuts: { type: Array },
      openMenu: { type: String },
    };
  }

  constructor() {
    super();
    /** @type {MenuProvider[]} All the available menus */
    this.menus = [];
    /** @type {MenuProvider[]} The menus which have their own button in the bar */
    this.shortcuts = [];
    /** Id of the open menu, '' if closed */
    this.openMenu = '';
  }

  /** The menus without a button of their own in the bar */
  get overflowMenus() {
    return this.menus.filter(({ id }) => !this.shortcuts.some(s => s.id === id));
  }

  /** @param {string} id */
  setOpenMenu(id) {
    this.dispatchEvent(new CustomEvent('openMenuChanged', { detail: { id } }));
  }

  /** Closes the panel, returning focus to the button that opened it */
  close() {
    const button = /** @type {HTMLElement} */(this.shadowRoot.querySelector('.bar [aria-expanded="true"]'));
    this.setOpenMenu('');
    button?.focus();
  }

  /** @param {KeyboardEvent} ev */
  handleKeyDown(ev) {
    if (ev.key !== 'Escape' || !this.openMenu) return;
    ev.preventDefault();
    this.close();
  }

  /**
   * Dismiss the on-screen keyboard, so it doesn't cover the results
   * @param {Event} ev
   */
  handleSearchInitiated(ev) {
    const results = /** @type {HTMLElement} */(ev.target);
    /** @type {HTMLElement} */(results.shadowRoot?.activeElement)?.blur();
  }

  /** @param {MenuProvider} menu */
  renderShortcut({ id, icon, label }) {
    // Already a button ; sorted first, so it sits apart on the left
    if (id === 'fullscreen') return html`${icon}<span class="spacer"></span>`;

    const isOpen = this.openMenu === id;
    return html`
      <button
        class="shortcut ${id}"
        title=${ifDefined(label)}
        aria-label=${ifDefined(label)}
        aria-expanded=${isOpen}
        aria-controls="panel"
        @click=${() => this.setOpenMenu(isOpen ? '' : id)}
      >${icon}</button>
    `;
  }

  get moreButton() {
    if (!this.overflowMenus.length) return nothing;
    const isOpen = this.openMenu === MORE || this.overflowMenus.some(m => m.id === this.openMenu);
    return html`
      <button
        class="more"
        title="More options"
        aria-label="More options"
        aria-expanded=${isOpen}
        aria-controls="panel"
        @click=${() => this.setOpenMenu(this.openMenu === MORE ? '' : MORE)}
      ><ia-icon-ellipses aria-hidden="true"></ia-icon-ellipses></button>
    `;
  }

  get moreList() {
    return html`
      <ul class="more-list">
        ${this.overflowMenus.map(({ id, icon, label, menuDetails }) => html`
          <li>
            <button class="menu-item ${id}" @click=${() => this.setOpenMenu(id)}>
              <span class="icon" aria-hidden="true">${icon}</span>
              <span>${label} ${menuDetails}</span>
            </button>
          </li>
        `)}
      </ul>
    `;
  }

  get panelContents() {
    if (this.openMenu === MORE) return this.moreList;

    const menu = this.menus.find(({ id }) => id === this.openMenu);
    if (!menu) return nothing;

    // The search field is its own heading
    if (menu.id === 'search') {
      return html`
        ${menu.component}
        <button class="close-search" @click=${this.close}>Close</button>
      `;
    }

    return html`
      <header>
        <h3>${menu.label} ${menu.menuDetails}</h3>
        ${menu.actionButton}
        <button class="close" title="Close this menu" aria-label="Close this menu" @click=${this.close}>
          <ia-icon-close aria-hidden="true"></ia-icon-close>
        </button>
      </header>
      <section>${menu.component}</section>
    `;
  }

  render() {
    const contents = this.panelContents;
    return html`
      <nav aria-label="Book menu" @keydown=${this.handleKeyDown}>
        <div class="bar">
          ${this.shortcuts.map(menu => this.renderShortcut(menu))}
          ${this.moreButton}
        </div>
        <div
          id="panel"
          class=${this.openMenu}
          ?hidden=${contents === nothing}
          @bookSearchInitiated=${this.handleSearchInitiated}
          @resultSelected=${this.close}
        >${contents}</div>
      </nav>
    `;
  }

  static get styles() {
    return css`
      :host {
        display: block;
        position: relative;
        font-size: 14px;
        --menuFg: var(--primaryTextColor, #fff);
        --menuBg: var(--secondaryBGColor, #222);
        color: var(--menuFg);
        --iconWidth: 24px;
        --iconHeight: 24px;
      }

      .bar {
        display: flex;
        align-items: center;
        justify-content: flex-end;
        gap: 4px;
        height: 48px; /* Must match $brMobileMenuHeight */
        padding: 0 8px;
        box-sizing: border-box;
        background: var(--menuBg);
        border-bottom: 1px solid var(--secondaryCTABorder, #999);
      }

      .spacer {
        flex: 1;
      }

      button {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        min-width: 44px;
        min-height: 44px;
        padding: 0;
        border: 0;
        border-radius: 6px;
        background: none;
        color: inherit;
        font: inherit;
        cursor: pointer;
      }

      button:focus-visible {
        outline: 2px solid var(--menuFg);
        outline-offset: -4px;
      }

      /* So clicks land on the button, and its title isn't replaced by the icon's */
      button > * {
        pointer-events: none;
      }

      /* Inverted, so the open menu stands out by more than a slight change of shade */
      .bar button[aria-expanded="true"] {
        background: var(--menuFg);
      }
      /* Some icons have their white hardcoded, so can't be themed with --iconFillColor */
      .bar button[aria-expanded="true"] > * {
        filter: invert(1);
      }
      .bar button[aria-expanded="true"]:focus-visible {
        outline-color: var(--menuBg);
      }

      ia-icon-ellipses {
        width: 24px;
        height: 24px;
        border: 2px solid var(--iconStrokeColor, #fff);
        border-radius: 50%;
      }

      #panel {
        position: absolute;
        top: 100%;
        left: 0;
        right: 0;
        display: flex;
        flex-direction: column;
        max-height: 50vh;
        max-height: 50svh;
        box-sizing: border-box;
        background: var(--menuBg);
        border-bottom: 1px solid var(--secondaryCTABorder, #999);
        box-shadow: 0 4px 12px rgba(0, 0, 0, .5);
      }
      #panel[hidden] {
        display: none;
      }

      header {
        display: flex;
        flex: none;
        align-items: center;
        padding: 0 8px 0 16px;
      }
      h3 {
        flex: 1;
        margin: 0;
        font-size: 16px;
      }
      ia-icon-close {
        width: 16px;
        height: 16px;
      }

      section {
        min-height: 0;
        padding: 0 16px 16px;
        overflow: auto;
        overscroll-behavior: contain;
      }

      .more-list {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(88px, 1fr));
        gap: 4px;
        margin: 0;
        padding: 8px;
        list-style: none;
        overflow: auto;
      }
      .menu-item {
        flex-direction: column;
        justify-content: flex-start;
        gap: 6px;
        width: 100%;
        height: 100%;
        padding: 10px 4px;
      }
      .menu-item:hover {
        background: var(--tertiaryBGColor, #333);
      }
      .icon {
        display: flex;
        align-items: center;
        justify-content: center;
        height: 28px;
      }

      .close-search {
        position: absolute;
        top: 8px;
        right: 8px;
        z-index: 1;
        width: 64px;
        font-size: 16px;
      }
      ia-book-search-results {
        height: auto;
        min-height: 0;
        padding: 0;
        overscroll-behavior: contain;
      }
      /* Only the results scroll, not the search field */
      ia-book-search-results::part(form) {
        position: sticky;
        top: 0;
        padding: 8px 80px 8px 16px;
        background: var(--menuBg);
      }
      ia-book-search-results::part(input) {
        height: 44px;
        /* Any smaller, and iOS zooms the page in on focus */
        font-size: 16px;
        border-width: 2px;
        border-radius: 10px;
      }
      ia-book-search-results::part(input):focus-visible {
        outline: 2px solid var(--menuFg);
        outline-offset: 2px;
      }
      /* The placeholder says as much, without covering more of the book */
      ia-book-search-results::part(cta) {
        position: absolute;
        width: 1px;
        height: 1px;
        padding: 0;
        overflow: hidden;
        clip-path: inset(50%);
      }
      ia-book-search-results::part(results) {
        padding: 0 16px;
      }
      ia-book-search-results::part(count) {
        padding: 4px 0 10px;
        font-size: 16px;
        font-weight: bold;
      }
      ia-book-search-results::part(result) {
        min-height: 44px;
        margin: 0;
        padding: 10px 0;
        font-size: 14px;
        line-height: 1.4;
        color: inherit;
        border-top: 1px solid #4d4d4d;
        border-radius: 0;
      }
    `;
  }
}

customElements.define('br-mobile-menu', BrMobileMenu);
