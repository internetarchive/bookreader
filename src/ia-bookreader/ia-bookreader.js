// @ts-check
/**
 * Wrapping web component for Internet Archive's BookReader. Currently operates
 * more as a shell ; requires BookReader to be instantiated independently in the
 * main slot.
 */

import { LitElement, html, css } from 'lit';

// Loads the BookReader core (defines window.BookReader), so this is the one entrypoint
import '../BookReader.js';
import '@internetarchive/ia-item-navigator';
import '@internetarchive/modal-manager';
import { SharedResizeObserver } from '@internetarchive/shared-resize-observer';
import '@internetarchive/icon-ia-logo';
import SearchProvider from '../plugins/search/search-provider.js';
import DownloadProvider from './downloads/downloads-provider.js';
import VisualAdjustmentProvider from './visual-adjustments/visual-adjustments-provider.js';
import BookmarksProvider from '../plugins/bookmarks/bookmarks-provider.js';
import SharingProvider from './sharing.js';
import ViewableFilesProvider from './viewable-files.js';
import { sortBy } from '../BookReader/utils.js';
import BookReader from '../BookReader.js';
/** @typedef {import('@internetarchive/modal-manager').ModalManager} ModalManager */
/** @typedef {import('../BookReader/options.js').BookReaderOptions} BookReaderOptions */
/** @typedef {import('../BookReader/options.js').PageData} PageData */
/** @typedef {import('../BookReader/BookModel.js').PageModel} PageModel */

/**
 * The archive.org item metadata the shell reads. Other fields are passed through.
 * @typedef {{ metadata?: { identifier?: string, [key: string]: any }, [key: string]: any }} IaItem
 */

/**
 * A download format as `[type, url]`, e.g. `['PDF', 'https://archive.org/download/x/x.pdf']`.
 * @typedef {[string, string]} DownloadableType
 */

/**
 * Detail of the `bookreader-created`, `bookreader-ready` and
 * `bookreader-fullscreen-changed` events.
 * @typedef {{ bookreader: BookReader }} IaBookReaderDetail
 */

/**
 * Detail of the `bookreader-error` event.
 * @typedef {{ error: unknown }} IaBookReaderErrorDetail
 */

/**
 * Detail of the `bookreader-destroyed` event, the instance that was removed.
 * @typedef {{ bookreader: BookReader | undefined }} IaBookReaderDestroyedDetail
 */

/**
 * Events `<ia-bookreader>` dispatches in the mode where it builds BookReader
 * itself. They bubble and are composed. Use it to type listeners:
 * `el.addEventListener('bookreader-ready', (e: IaBookReaderEventMap['bookreader-ready']) => {})`.
 * @typedef {{
 *   'bookreader-created': CustomEvent<IaBookReaderDetail>,
 *   'bookreader-ready': CustomEvent<IaBookReaderDetail>,
 *   'bookreader-fullscreen-changed': CustomEvent<IaBookReaderDetail>,
 *   'bookreader-error': CustomEvent<IaBookReaderErrorDetail>,
 *   'bookreader-destroyed': CustomEvent<IaBookReaderDestroyedDetail>,
 * }} IaBookReaderEventMap
 */


export { BookReader };

/**
 * @fires bookreader-created BookReader was constructed, before `init()`. Detail: `{ bookreader }`.
 * @fires bookreader-ready `init()` has run and the book is showing. Detail: `{ bookreader }`.
 * @fires bookreader-fullscreen-changed Fullscreen was toggled. Detail: `{ bookreader }`.
 * @fires bookreader-error Building or starting BookReader failed. Detail: `{ error }`.
 * @fires bookreader-destroyed The BookReader the element built was removed. Detail: `{ bookreader }`.
 */
export class IaBookReader extends LitElement {
  static get properties() {
    return {
      item: { type: Object },
      baseHost: { type: String },
      signedIn: { type: Boolean },
      fullscreen: { type: Boolean, reflect: true, attribute: true },
      sharedObserver: { type: Object, attribute: false },
      modal: { type: Object, attribute: false },
      loaded: { type: Boolean },
      menuShortcuts: { type: Array },
      menuContents: { type: Array },
      bookReaderLoaded: { type: Boolean },
      bookreader: { type: Object },
      bookIsRestricted: { type: Boolean },
      downloadableTypes: { type: Array },
      isAdmin: { type: Boolean },
      lendingInitialized: { type: Boolean },
      lendingStatus: { type: Object },
      menuProviders: { type: Object },
      fullscreenBranding: { type: Object },
      bookReaderOptions: { type: Object, attribute: false },
      plugins: { type: Array, attribute: false },
      deferInit: { type: Boolean, attribute: false },
      previewOnly: { type: Boolean, attribute: false },
    };
  }

  /** @type {import('@internetarchive/ia-item-navigator').ItemNavigator} */
  get itemNav() {
    return this.shadowRoot.querySelector('iaux-item-navigator');
  }

  constructor() {
    super();
    /**
     * The IA metadata item (the `/metadata` response).
     * @type {IaItem | undefined}
     */
    this.item = undefined;
    /**
     * The current BookReader instance. Set once it's built (or announced by a
     * `BookReader:PostInit` event).
     * @type {BookReader | undefined}
     */
    this.bookreader = undefined;
    /** Host used for archive.org links in the menus. */
    this.baseHost = 'archive.org';
    /** Whether BookReader is fullscreen. */
    this.fullscreen = false;
    /** Whether the viewer is logged in. Enables bookmark syncing. */
    this.signedIn = false;
    /** @type {ModalManager} */
    this.modal = undefined;
    /** @type {SharedResizeObserver} */
    this.sharedObserver = undefined;
    this.loaded = false;
    /** @type {Array<{ id: string, icon: string | import('lit').TemplateResult }>} */
    this.menuShortcuts = [];
    this.menuContents = [];
    this.openMenuName = '';

    this.bookReaderCannotLoad = false;
    this.bookReaderLoaded = false;
    /** The book is lending-restricted. Hides the downloads menu. */
    this.bookIsRestricted = false;
    /**
     * Formats to offer in the downloads menu.
     * @type {DownloadableType[]}
     */
    this.downloadableTypes = [];
    /** The viewer is an admin. */
    this.isAdmin = false;
    this.lendingInitialized = false;
    /**
     * Lending status for the current item (borrowed, expiry and so on).
     * @type {Record<string, any>}
     */
    this.lendingStatus = {};
    /**
     * Setting this makes the element build and init BookReader itself. It's
     * merged over BookReader's defaults, and `el` is set by the element.
     * @type {Partial<BookReaderOptions> | undefined}
     */
    this.bookReaderOptions = undefined;
    /**
     * Plugin loaders (e.g. `() => import('.../plugin.search.js')`), awaited
     * before BookReader is built.
     * @type {Array<() => Promise<unknown>>}
     */
    this.plugins = [];
    /** Build BookReader but wait for `startReading()` before calling `init()`. */
    this.deferInit = false;
    /** Show the cover placeholder instead of the book. */
    this.previewOnly = false;
    this._buildId = 0;
    this._ownsBookReader = false;
    /** @type {HTMLElement | undefined} */
    this._mount = undefined;
    this._resolveReady = undefined;
    this._rejectReady = undefined;
    this._readySettled = false;
    this._readyRejected = false;
    /** @type {BookReader | undefined} */
    this._startedBookReader = undefined;
    /**
     * Resolves with the BookReader once `init()` has run. Rejects if building
     * or starting fails. It's replaced with a fresh promise when the element
     * rebuilds. Only settles when the element builds BookReader itself.
     * @type {Promise<BookReader>}
     */
    this.ready = this._newReadyPromise();
    this.menuProviders = {
      /** @type {BookmarksProvider} */
      bookmarks: null,
      /** @type {SearchProvider} */
      search: null,
      /** @type {DownloadProvider} */
      downloads: null,
      /** @type {VisualAdjustmentProvider} */
      visualAdjustments: null,
      /** @type {SharingProvider} */
      share: null,
      /** @type {ViewableFilesProvider} */
      volumes: null,
    };
    this.signedIn = false;
    this.fullscreenBranding = html`<ia-icon-ia-logo aria-hidden="true"></ia-icon-ia-logo>`;
    // Untracked properties
    this._sharedObserverHandler = { handleResize: this.handleResize.bind(this) };
    this._brWidth = 0;
    this._brHeight = 0;
    /** @type {HTMLElement | undefined} Header wrapper being observed for size changes */
    this._observedHeader = undefined;
    this.shortcutOrder = [
      /**
       * sets exit FS button (`this.fullscreenBranding`)
       * when `br.options.enableFSLogoShortcut`
       */
      'fullscreen',
      'volumes',
      'chapters',
      'search',
      'translate',
      'bookmarks',
      'downloads',
      'visualAdjustments',
      'share',
      'experiments',
    ];
  }

  connectedCallback() {
    super.connectedCallback();
    if (this.hasUpdated && !this._listeners) {
      this._bindEventListeners();
    }
    if (this.hasUpdated && this.bookReaderOptions && !this.bookreader) {
      this._buildBookReader();
    }
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this.unloadSharedObserver();
    this._unbindEventListeners();
    if (this._ownsBookReader) {
      this._buildId++;
      this._destroyOwnedBookReader();
    }
  }

  firstUpdated() {
    if (!this.modal) {
      this.setModalManager();
    }

    if (!this.sharedObserver) {
      this.sharedObserver = new SharedResizeObserver();
    }

    this._bindEventListeners();
    this.loaded = true;
  }

  /**
   * @param {import('lit').PropertyValues} changed
   */
  updated(changed) {
    if (this.bookReaderOptions && this.isConnected) {
      const previousIdentifier = changed.get('item')?.metadata?.identifier;
      const identifierChanged = changed.has('item')
        && this._ownsBookReader
        && !!previousIdentifier
        && previousIdentifier !== this._itemIdentifier;
      if (changed.has('bookReaderOptions') || identifierChanged) {
        this._buildBookReader();
      }
    }

    if (!this.bookreader || !this.item || !this.bookReaderLoaded) {
      return;
    }

    const reload = changed.has('loaded') && this.loaded;
    if (reload
      || changed.has('item')
      || changed.has('bookreader')
      || changed.has('signedIn')
      || changed.has('isAdmin')
      || changed.has('modal')) {
      this.initializeBookSubmenus();
    }

    if (changed.has('sharedObserver') && this.bookreader) {
      this.loadSharedObserver();
      this.initializeBookSubmenus();
    }

    if (changed.has('downloadableTypes')) {
      this.initializeBookSubmenus();
    }
  }

  get _itemIdentifier() {
    return this.item?.metadata?.identifier;
  }

  _newReadyPromise() {
    this._readySettled = false;
    this._readyRejected = false;
    const ready = new Promise((resolve, reject) => {
      this._resolveReady = (value) => { this._readySettled = true; resolve(value); };
      this._rejectReady = (error) => { this._readySettled = true; this._readyRejected = true; reject(error); };
    });
    // A rejection nobody awaits isn't an unhandled one; `bookreader-error` reports it.
    ready.catch(() => {});
    return ready;
  }

  /**
   * @param {string} name
   * @param {object} [detail]
   */
  _emit(name, detail = { bookreader: this.bookreader }) {
    this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }));
  }

  /** The element BookReader is mounted in: the consumer's `slot="main"` or one we add. */
  _getMount() {
    let mount = /** @type {HTMLElement | null} */(this.querySelector(':scope > [slot="main"]'));
    if (!mount) {
      mount = document.createElement('div');
      mount.slot = 'main';
      this.append(mount);
    }
    this._mount = mount;
    return mount;
  }

  _destroyOwnedBookReader() {
    const br = this.bookreader;
    this.unloadSharedObserver();
    br?.destroy?.();
    this._ownsBookReader = false;
    this.bookreader = undefined;
    this.bookReaderLoaded = false;
    // The side menus are filled from the book that's going away
    this.menuProviders = {};
    this.menuShortcuts = [];
    this.menuContents = [];
    if (this._readySettled) this.ready = this._newReadyPromise();
    this._emit('bookreader-destroyed', { bookreader: br });
  }

  /**
   * Builds a BookReader from `bookReaderOptions` and, unless `deferInit` is
   * set, starts it. A build that's been superseded while it waited is dropped.
   */
  async _buildBookReader() {
    const buildId = ++this._buildId;
    if (this._ownsBookReader) this._destroyOwnedBookReader();
    if (this._readySettled) this.ready = this._newReadyPromise();
    try {
      await Promise.all((this.plugins ?? []).map((load) => load()));
      await this.updateComplete;
      if (buildId !== this._buildId || !this.isConnected) return;

      const mount = this._getMount();
      const options = { ...this.bookReaderOptions, el: mount };
      // Plugins such as plugin.url.js replace window.BookReader with a subclass
      const BookReaderClass = /** @type {typeof BookReader} */(/** @type {any} */(window).BookReader);
      const br = new BookReaderClass(options);
      br.initShell(this);
      this.bookreader = br;
      this._ownsBookReader = true;
      this._emit('bookreader-created');
      if (!this.deferInit) await this.startReading();
    } catch (error) {
      if (buildId === this._buildId) {
        this._rejectReady?.(error);
        this._emit('bookreader-error', { error });
      }
    }
  }

  /**
   * Calls `init()` on the BookReader the element built. Only needed with
   * `deferInit`; safe to call more than once.
   * @returns {Promise<BookReader | undefined>}
   */
  async startReading() {
    const br = this.bookreader;
    if (!br || !this._ownsBookReader) return undefined;
    if (this._readyRejected) this.ready = this._newReadyPromise();
    try {
      // `init.initComplete` is shared by every BookReader, so track this one here.
      if (this._startedBookReader !== br) {
        br.init();
        this._startedBookReader = br;
        await new Promise((resolve) => requestAnimationFrame(resolve));
        if (this.bookreader !== br) return undefined;
        br.resize();
      }
    } catch (error) {
      if (this.bookreader === br) {
        this._rejectReady?.(error);
        this._emit('bookreader-error', { error });
      }
      return undefined;
    }
    this._resolveReady?.(br);
    this._emit('bookreader-ready');
    return br;
  }

  loadSharedObserver() {
    this.unloadSharedObserver();
    this._observedHeader = this.headerWrapper;
    for (const target of [this.mainBRContainer, this._observedHeader].filter(Boolean)) {
      this.sharedObserver?.addObserver({ target, handler: this._sharedObserverHandler });
    }
  }

  unloadSharedObserver() {
    for (const target of [this.mainBRContainer, this._observedHeader]) {
      this.sharedObserver?.removeObserver({ target, handler: this._sharedObserverHandler });
    }
  }

  /**
   * Uses resize observer to fire BookReader's `resize` functionality
   * We do not want to trigger resize IF:
   *  - book animation is happening
   *  - book is in fullscreen (fullscreen is handled separately)
   *
   * @param { target: HTMLElement, contentRect: DOMRectReadOnly } entry
   */
  handleResize({ contentRect, target }) {
    if (this._observedHeader && target === this._observedHeader) {
      this.refreshHeaderHeight();
      return;
    }

    const startBrWidth = this._brWidth;
    const startBrHeight = this._brHeight;
    const { animating } = this.bookreader;

    if (target === this.mainBRContainer) {
      this._brWidth = contentRect.width;
      this._brHeight = contentRect.height;
    }

    if (!startBrWidth && this._brWidth) {
      // loading up, let's update side menus
      this.initializeBookSubmenus();
    }

    const widthChange = startBrWidth !== this._brWidth;
    const heightChange = startBrHeight !== this._brHeight;

    if (!animating && (widthChange || heightChange)) {
      this.bookreader?.resize();
    }
  }

  /**
   * iaux-item-navigator pins its header slot to the header's height as of its
   * last render, so it must re-render whenever the header (eg the loan bar)
   * changes height, including when it's taken out of flow to overlay the book.
   */
  async refreshHeaderHeight() {
    const navigator = this.shadowRoot?.querySelector('iaux-item-navigator');
    if (!navigator) return;
    navigator.requestUpdate();
    await navigator.updateComplete;
    this.bookreader?.resize();
  }

  /**
   * Manages Fullscreen behavior
   * This makes sure that controls are _always_ in view
   * We need this to accommodate LOAN BAR during fullscreen
   */
  manageFullScreenBehavior() {
    if (!this.bookreader.options.enableFSLogoShortcut) {
      return;
    }

    this.fullscreen = this.bookreader.isFullscreen();
    this.dispatchEvent(new CustomEvent('fullscreenStateUpdated', { detail: { fullscreen: this.fullscreen }}));
    if (this.fullscreen) {
      this.addFullscreenShortcut();
    } else {
      this.deleteFullscreenShortcut();
    }
  }

  /** Creates modal DOM & attaches to `<body>` */
  setModalManager() {
    /** @type {ModalManager} */
    // modal-manager is a page-wide singleton appended to <body>, so a document-level lookup is intended
    // eslint-disable-next-line no-restricted-properties
    let modalManager = document.querySelector('modal-manager');
    if (!modalManager) {
      modalManager = /** @type {ModalManager} */(document.createElement('modal-manager'));
      document.body.appendChild(modalManager);
    }

    this.modal = modalManager;
  }

  /**
   * Instantiates books submenus & their update callbacks
   *
   * NOTE: we are doing our best to scope bookreader's instance.
   * If your submenu provider uses a bookreader instance to read, manually
   * manipulate BookReader, please update ia-bookreader's instance of it
   * to keep it in sync.
   */
  initializeBookSubmenus() {
    const providers = {
      visualAdjustments: new VisualAdjustmentProvider({
        ...this.baseProviderConfig,
        /** Update menu contents */
        onProviderChange: () => {
          this.updateMenuContents();
        },
      }),
    };

    if (this.baseProviderConfig.item) {
      // Share options currently rely on IA item metadata
      providers.share = new SharingProvider(this.baseProviderConfig);
    }

    if (this.shouldShowDownloadsMenu()) {
      providers.downloads = new DownloadProvider(this.baseProviderConfig);
    }

    // Note plugins will never be null-ish in runtime, but some of the unit tests
    // stub BR with a nullish value there.
    if (this.bookreader.options.plugins?.search?.enabled) {
      providers.search = new SearchProvider({
        ...this.baseProviderConfig,
        /**
         * Search specific menu updates
         * @param {BookReader} brInstance
         * @param {Partial<{ searchCanceled: boolean, openMenu: boolean }>} searchUpdates
         */
        onProviderChange: (brInstance = null, searchUpdates = {}) => {
          if (brInstance) {
            /** @type {BookReader} refresh br instance reference */
            this.bookreader = brInstance;
          }

          this.updateMenuContents();

          if (searchUpdates.openMenu === false) {
            return;
          }

          if (this.isWideEnoughToOpenMenu && !searchUpdates?.searchCanceled) {
            /* open side search menu */
            setTimeout(() => {
              this.updateSideMenu('search', 'open');
            }, 0);
          }
        },
      });
    }

    if (this.bookreader.options.enableBookmarks) {
      providers.bookmarks = new BookmarksProvider({
        ...this.baseProviderConfig,
        onProviderChange: (bookmarks) => {
          if (Object.keys(bookmarks).length) {
            this.addMenuShortcut('bookmarks');
          } else {
            this.removeMenuShortcut('bookmarks');
          }
          this.updateMenuContents();
        },
      });
    }

    // add shortcut for volumes if multipleBooksList exists
    if (this.bookreader.options.enableMultipleBooks) {
      providers.volumes = new ViewableFilesProvider({
        ...this.baseProviderConfig,
        onProviderChange: (brInstance = null, volumesUpdates = {}) => {
          if (brInstance) {
            /* refresh br instance reference */
            this.bookreader = brInstance;
          }
          this.updateMenuContents();
          if (this.isWideEnoughToOpenMenu) {
            /* open side search menu */
            setTimeout(() => {
              this.updateSideMenu('volumes', 'open');
            });
          }
        },
      });
    }

    Object.assign(this.menuProviders, providers);
    this.addMenuShortcut('search');
    this.addMenuShortcut('volumes');
    this.updateMenuContents();
  }

  /** Wrapper around the header slot (eg the loan bar); must match render() */
  get headerWrapper() {
    return this.shadowRoot?.querySelector('iaux-item-navigator > div[slot="header"]');
  }

  /** gets element that houses the bookreader in light dom */
  get mainBRContainer() {
    return this.bookreader?.refs?.$br?.[0];
  }

  get baseProviderConfig() {
    return  {
      baseHost: this.baseHost,
      modal: this.modal,
      sharedObserver: this.sharedObserver,
      bookreader: this.bookreader,
      item: this.item,
      signedIn: this.signedIn,
      isAdmin: this.isAdmin,
      /** @type {function(BookReader, object): void} */
      onProviderChange: () => {},
    };
  }

  get isWideEnoughToOpenMenu() {
    return this._brWidth >= 640;
  }

  /**
   * Open side menu
   * @param {string} menuId
   * @param {('open'|'close'|'toggle')} action
   */
  updateSideMenu(menuId = '', action = 'open') {
    if (!menuId) {
      return;
    }

    this.openMenuName = menuId;

    if (action === 'open') {
      this.itemNav?.openShortcut(menuId);
    } else if (action === 'toggle') {
      this.itemNav?.toggleMenu();
    }
  }

  /** Fullscreen Shortcut */
  addFullscreenShortcut() {
    this.menuShortcuts.push({
      icon: this.fullscreenShortcut,
      id: 'fullscreen',
    });
    this._sortMenuShortcuts();
  }

  deleteFullscreenShortcut() {
    this.menuShortcuts = this.menuShortcuts
      .filter(s => s.id !== 'fullscreen');
    this._sortMenuShortcuts();
  }

  get fullscreenShortcut() {
    return html`
      <button
        @click=${() => this.bookreader.exitFullScreen()}
        title="Exit fullscreen view"
      >${this.fullscreenBranding}</button>
    `;
  }
  /** End Fullscreen Shortcut */

  /**
   * Sets order of menu and emits custom event when done
   */
  updateMenuContents() {
    const availableMenus = sortBy(
      Object.entries(this.menuProviders)
        .filter(([id, menu]) => !!menu)
        .filter(([id, menu]) => {
          return id === 'downloads' ? this.shouldShowDownloadsMenu() : true;
        }),
      ([id, menu]) => {
        const index = this.shortcutOrder.indexOf(id);
        return index === -1 ? this.shortcutOrder.length : index;
      },
    ).map(([id, menu]) => menu);

    if (this.shouldShowDownloadsMenu()) {
      this.menuProviders.downloads?.update(this.downloadableTypes);
    }

    this.menuContents = availableMenus;
  }

  /**
   * Confirms if we should show the downloads menu
   * @returns {boolean}
   */
  shouldShowDownloadsMenu() {
    if (!this.downloadableTypes.length) { return false; }
    if (this.bookIsRestricted === false) { return true; }
    if (this.isAdmin) { return true; }
    const { user_loan_record = {} } = this.lendingStatus;
    const hasNoLoanRecord = Array.isArray(user_loan_record); /* (bc PHP assoc. arrays) */

    if (hasNoLoanRecord) { return false; }

    const hasValidLoan = user_loan_record.type && (user_loan_record.type !== 'SESSION_LOAN');
    return hasValidLoan;
  }

  /**
   * Adds a provider object to the menuShortcuts array property if it isn't
   * already added, then sorts menuShortcuts based on shortcutOrder.
   *
   * @param {string} menuId - a string matching the id property of a provider
   */
  addMenuShortcut(menuId) {
    if (this.menuShortcuts.find((m) => m.id === menuId)) {
      // menu is already there
      return;
    }

    if (!this.menuProviders[menuId]) {
      // no provider for this menu
      return;
    }

    this.menuShortcuts.push(this.menuProviders[menuId]);
    this._sortMenuShortcuts();
  }

  /**
   * @param {string} menuId
   */
  removeMenuShortcut(menuId) {
    this.menuShortcuts = this.menuShortcuts.filter((m) => m.id !== menuId);
    this._sortMenuShortcuts();
  }

  /**
   * Sorts the menuShortcuts property by comparing each provider's id to
   * the id in each iteration over the shortcutOrder array.
   */
  _sortMenuShortcuts() {
    this.menuShortcuts = sortBy(
      this.menuShortcuts,
      (shortcut) => {
        const index = this.shortcutOrder.indexOf(shortcut.id);
        return index === -1 ? this.shortcutOrder.length : index;
      },
    );
  }

  /**
   * Whether an event came from book UI, rather than from the header slot.
   * The header holds page chrome such as the loan bar (ia-book-actions), so
   * using it is not reading the book.
   *
   * @param {Event} ev
   * @returns {boolean}
   */
  isBookUiEvent(ev) {
    const header = this.headerWrapper;
    return !header || !ev.composedPath().includes(header);
  }

  /**
   * Core bookreader event handler registry
   *
   * NOTE: we are trying to keep bookreader's instance in scope
   * Please update ia-bookreader's instance reference of it to keep it current
   */
  _bindEventListeners() {
    /** @param {CustomEvent} e */
    const isForeign = (e) => this._ownsBookReader && e.detail?.props !== this.bookreader;
    /** @type {Array<[string, EventListener, AddEventListenerOptions?]>} */
    const listeners = [
      ['BookReader:PostInit', /** @param {CustomEvent} e */ (e) => {
        if (isForeign(e)) return;
        this.bookreader = e.detail.props;
        this.bookreader.initShell(this);
        this.bookReaderLoaded = true;
        this.bookReaderCannotLoad = false;
        this.loaded = true;
        this.loadSharedObserver();
        setTimeout(() => this.bookreader.resize(), 0);
      }],
      ['BookReader:fullscreenToggled', /** @param {CustomEvent} event */ (event) => {
        if (isForeign(event)) return;
        const brInstance = event.detail.props;
        if (brInstance) {
          this.bookreader = brInstance;
        }
        this.manageFullScreenBehavior();
        if (this._ownsBookReader) this._emit('bookreader-fullscreen-changed');
      }, { passive: true }],
      ['BookReader:ToggleSearchMenu', /** @param {CustomEvent} event */ (event) => {
        if (isForeign(event)) return;
        this.updateSideMenu('search', 'toggle');
      }],
      ['LendingFlow:PostInit', /** @param {CustomEvent} detail */ ({ detail }) => {
        const {
          downloadTypesAvailable, lendingStatus, isAdmin, previewType,
        } = detail;
        this.lendingInitialized = true;
        this.downloadableTypes = downloadTypesAvailable;
        this.lendingStatus = lendingStatus;
        this.isAdmin = isAdmin;
        this.bookReaderCannotLoad = previewType === 'singlePagePreview';
        this.loaded = true;
      }],
      ['BRJSIA:PostInit', /** @param {CustomEvent} detail */ ({ detail }) => {
        const { isRestricted, downloadURLs } = detail;
        this.bookReaderLoaded = true;
        this.downloadableTypes = downloadURLs;
        this.bookIsRestricted = isRestricted;
      }],
      ['contextmenu', (e) => this._manageContextMenuVisibility(e), { capture: true }],
    ];
    for (const [name, handler, opts] of listeners) {
      window.addEventListener(name, handler, opts);
    }
    this._listeners = listeners;
  }

  _unbindEventListeners() {
    for (const [name, handler, opts] of this._listeners ?? []) {
      window.removeEventListener(name, handler, opts);
    }
    this._listeners = undefined;
  }

  /**
   * @param {PointerEvent} e
   **/
  _manageContextMenuVisibility(e) {
    const target = /** @type {HTMLElement} */(e.target);

    window['archive_analytics']?.send_event(
      'BookReader',
      `contextmenu-${this.bookIsRestricted ? 'restricted' : 'unrestricted'}`,
      target?.classList?.value,
    );
    if (!this.bookIsRestricted) {
      return;
    }

    const imagePane = target.classList.value.match(/BRscreen|BRpageimage/g);
    if (!imagePane) {
      return;
    }

    e.preventDefault();
    return false;
  }

  get itemImage() {
    const identifier = this.item?.metadata.identifier;
    const url = `https://${this.baseHost}/services/img/${identifier}`;
    return html`<img class="cover-img" src=${url} alt="cover image for ${identifier}">`;
  }

  get placeholder() {
    return html`<div class="placeholder">${this.itemImage}</div>`;
  }

  render() {
    return html`
      <iaux-item-navigator
        exportparts="minimized-menu"
        ?viewportInFullscreen=${this.fullscreen}
        .basehost=${this.baseHost}
        .item=${this.item}
        .modal=${this.modal}
        .loaded=${this.loaded}
        .sharedObserver=${this.sharedObserver}
        ?signedIn=${this.signedIn}
        .menuShortcuts=${this.menuShortcuts}
        .menuContents=${this.menuContents}
        .openMenu=${this.openMenuName}
      >
        <div slot="header">
          <slot name="header"></slot>
        </div>
        <div slot="main">
          ${(this.bookReaderCannotLoad || this.previewOnly) ? this.placeholder : html`<slot name="main"></slot>`}
        </div>
      </iaux-item-navigator>
    `;
  }

  static get styles() {
    return css`
      :host {
        display: block;
        --primaryBGColor: var(--black, #000);
        --secondaryBGColor: #222;
        --tertiaryBGColor: #333;
        --primaryTextColor: var(--white, #fff);
        --primaryCTAFill: #194880;
        --primaryCTABorder: #c5d1df;
        --secondaryCTAFill: #333;
        --secondaryCTABorder: #999;
        --primaryErrorCTAFill: #e51c26;
        --primaryErrorCTABorder: #f8c6c8;
        background-color: var(--primaryBGColor);
        position: relative;
      }

      :host([fullscreen]),
      iaux-item-navigator[viewportinfullscreen] {
        position: fixed;
        inset: 0;
        height: 100%;
        min-height: unset;
      }

      div[slot="header"] {
        display: flex;
        width: 100%;
      }

      div[slot="main"] {
        display: flex;
        width: 100%;
        height: 100%;
      }

      slot {
        display: block;
        flex: 1;
      }

      slot,
      slot > * {
        display: block;
        height: 100%;
        width: inherit;
      }
      .placeholder {
        display: flex;
        align-items: center;
        justify-content: center;
        flex-direction: column;
        margin: 5%;
      }
      .cover-img {
        max-height: 300px;
      }

      iaux-item-navigator {
        display: block;
        width: 100%;
        min-height: var(--br-height, inherit);
        height: var(--br-height, 100%);
        color: var(--primaryTextColor);
        --menuButtonLabelDisplay: block;
        --menuWidth: 320px;
        --menuSliderBg: var(--secondaryBGColor);
        --activeButtonBg: var(--tertiaryBGColor);
        --subpanelRightBorderColor: var(--secondaryCTABorder);
        --animationTiming: 100ms;
        --iconFillColor: var(--primaryTextColor);
        --iconStrokeColor: var(--primaryTextColor);
        --menuSliderHeaderIconHeight: 2rem;
        --menuSliderHeaderIconWidth: 2rem;
        --iconWidth: 2.4rem;
        --iconHeight: 2.4rem;
        --shareLinkColor: var(--primaryTextColor);
        --shareIconBorder: var(--primaryTextColor);
        --shareIconBg: var(--secondaryBGColor);
        --activityIndicatorLoadingDotColor: var(--primaryTextColor);
        --activityIndicatorLoadingRingColor: var(--primaryTextColor);
      }
    `;
  }
}

window.customElements.define("ia-bookreader", IaBookReader);
