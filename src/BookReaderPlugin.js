// @ts-check
/** @typedef {import("./BookReader.js").default} BookReader */

/**
 * @template [TOptions={}]
 */
export class BookReaderPlugin {
  initialized = false;

  /**
   * @param {BookReader} br
   */
  constructor(br) {
    /** @type {BookReader} */
    this.br = br;
    /** @type {TOptions} */
    this.options;
  }

  /**
   * @abstract
   * @param {TOptions} options
   **/
  setup(options) {
    this.options = Object.assign({}, this.options, options);
  }

  /** @abstract */
  init() {}

  /**
   * @abstract
   * @protected
   * @param {import ("./BookReader/PageContainer.js").PageContainer} pageContainer
   */
  _configurePageContainer(pageContainer) {
  }

  /**
   * @abstract
   * @protected
   * @param {JQuery<HTMLElement>} $toolbarElement
   */
  _configureToolbar($toolbarElement) {
  }

  /** @abstract @protected */
  _bindNavigationHandlers() {}

  /**
   * @param {JQuery<HTMLElement>} $navBar
   */
  extendNavBar($navBar) {}
}
