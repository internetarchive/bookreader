// @ts-check
import { customElement, property, query } from 'lit/decorators.js';
import { html, LitElement } from 'lit';
import '@lit-labs/virtualizer';
import { genToArray } from './utils.js';
/** @typedef {import('./BookModel.js').PageIndex} PageIndex */
/** @typedef {import('./BookModel.js').PageModel} PageModel */
/** @typedef {import('./BookModel.js').BookModel} BookModel */
/** @typedef {import('../BookReader.js').default} BookReader */
/** @typedef {import('./PageContainer.js').PageContainer} PageContainer */
/** @typedef {import('@lit-labs/virtualizer').LitVirtualizer} LitVirtualizer */
/** @typedef {import('@lit-labs/virtualizer').VisibilityChangedEvent} VisibilityChangedEvent */

@customElement('br-mode-text')
export class ModeTextLit extends LitElement {
  /** @type {BookModel} */
  @property({ type: Object })
  book;

  /** @type {PageModel[]} */
  @property({ type: Array })
  pages = [];

  /** @type {Record<PageIndex, PageContainer | Promise<void>>} position in inches */
  pageContainerCache = {};

  /** @type {BookReader} */
  br;

  /** @type {LitVirtualizer} */
  @query('lit-virtualizer')
  virtualizerEl;

  // override to prevent scale from being set
  get scale() { return 1; }
  set scale(value) {
    // ignore
  }

  /**
   * @param {BookModel} book
   * @param {BookReader} br
   */
  constructor(book, br) {
    super();
    this.book = book;

    /** @type {BookReader} */
    this.br = br;
  }

  /**
   * @param {PageIndex} index
   */
  jumpToIndex(index, { smooth = false } = {}) {
    const elementIndex = this.pages.findIndex(p => p.index === index);
    this.virtualizerEl.element(elementIndex).scrollIntoView({
      block: 'start',
      behavior: smooth ? 'smooth' : 'auto',
    });
  }

  /** @override */
  updated(changedProps) {
    if (changedProps.has('book')) {
      this.pages = genToArray(this.book.pagesIterator({ combineConsecutiveUnviewables: true }));
    }
  }

  /** @override */
  createRenderRoot() {
    // Disable shadow DOM
    return this;
  }

  /**
   * @param {PageModel} page
   **/
  renderPage(page) {
    // Note: We don't want to call this.br._createPageContainer directly here,
    // because that will cause lit-virtualizer to render/start fetching text
    // layers for every page. lit-virtualizer expects a method that returns
    // a lit TemplateResult, which it controls when it is actually rendered.
    //
    // So we have a wrapper component, br-cached-dom-element, which internally
    // calls the BR method and manages the caching.
    return html`
      <br-cached-dom-element
        .cache=${this.pageContainerCache}
        .cacheKey=${page.index}
        .createValue=${() => this.br._createPageContainer(page.index)}
        .renderItem=${(pageContainer) => pageContainer.$container[0]}
        style="min-height: 200px; width: 100%;"
      ></br-cached-dom-element>`;
  }

  /**
   * @private
   * @param {VisibilityChangedEvent} event
   **/
  updateVisibleRegion(event) {
    if (!event) return;

    this.br.displayedIndices = this.pages.slice(event.first, event.last + 1).map(p => p.index);
    this.br.updateFirstIndex(this.pages[event.first].index);
  }

  render() {
    return html`
      <lit-virtualizer
        scroller
        style="padding-bottom: 35px; height: 100%; box-sizing: border-box;"
        .items=${this.pages}
        .renderItem=${page => this.renderPage(page)}
        @visibilityChanged=${this.updateVisibleRegion.bind(this)}
      ></lit-virtualizer>
    `;
  }
}
