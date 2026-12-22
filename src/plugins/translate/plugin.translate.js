// @ts-check
import { css, html, LitElement } from 'lit';
import { BookReaderPlugin } from '../../BookReaderPlugin.js';
import { customElement, property, query } from 'lit/decorators.js';
import { TranslationManager } from "./TranslationManager.js";
import { hasLocalStorage, toISO6391, toNativeName } from '../tts/utils.js';
import { sortBy } from '../../../src/BookReader/utils.js';
import { TextSelectionManager } from '../../../src/util/TextSelectionManager.js';

// @ts-ignore
const BookReader = /** @type {typeof import('@/src/BookReader.js').default} */(window.BookReader);

const RECENT_LANGUAGES_KEY = 'BrTranslateRecentLanguages';
const MAX_RECENT_LANGUAGES = 3;

/** @returns {string[]} language codes, most recent first */
export function loadRecentLanguages() {
  try {
    const codes = hasLocalStorage() && JSON.parse(localStorage.getItem(RECENT_LANGUAGES_KEY));
    return Array.isArray(codes) ? codes : [];
  } catch {
    return [];
  }
}

/** @param {string[]} codes */
function saveRecentLanguages(codes) {
  try {
    if (hasLocalStorage()) localStorage.setItem(RECENT_LANGUAGES_KEY, JSON.stringify(codes));
  } catch {
    // Storage full or blocked; recent languages just won't persist
  }
}

export class TranslatePlugin extends BookReaderPlugin {

  options = {
    enabled: true,

    /** @type {string | import('lit').TemplateResult} */
    panelDisclaimerText: "Translations are in alpha",
  }

  /** @type {TranslationManager} */
  translationManager = new TranslationManager();

  /** @type {Worker}*/
  worker;

  /**
   * Contains the list of languages available to translate to
   * @type {string[]}
   */
  toLanguages = [];

  /**
   * Current language code that is being translated From. Defaults to EN currently
   * @type {!string}
   */
  langFromCode;

  /**
   * Current language code that is being translated To
   * @type {!string}
   */
  langToCode;
  /**
   * @type {BrTranslatePanel} _panel - Represents a panel used in the plugin.
   * The specific type and purpose of this panel should be defined based on its usage.
   */
  _panel;

  /**
   * @type {boolean} userToggleTranslate - Checks if user has initiated translation
   * Should synchronize with the state of TranslationManager's active state
   */
  userToggleTranslate;

  /**
   * @type {boolean} loadingModel - Shows loading animation while downloading lang model
   */
  loadingModel = true;

  /** @type {{loaded: number, total: number}} bytes of the language model(s) downloaded so far */
  downloadProgress = {loaded: 0, total: 0};

  /** @type {AbortController | null} */
  _downloadController = null;

  textSelectionManager = new TextSelectionManager('.BRtranslateLayer', this.br, {selectionElement: [".BRlineElement"]}, 1);

  async init() {
    if (!this.options.enabled) return;

    const bookLanguage = this.br.options.bookLanguage || '';
    const currentLanguage = toISO6391(bookLanguage);
    this.langFromCode = currentLanguage ?? "en";
    this.textSelectionManager.init();
    this.translationManager.publicPath = this.br.options.imagesBaseURL.replace(/\/+$/, '') + '/..';

    /**
     * @param {*} ev
     * @param {object} eventProps
    */
    this.br.on('textLayerRendered', async (_, {pageIndex, pageContainer}) => {
      // Stops invalid models from running, also prevents translation on page load
      // TODO check if model has finished loading or if it exists
      if (!this.translationManager) {
        return;
      }
      if (this.translationManager.active) {
        const pageElement = pageContainer.$container[0];
        this.translateRenderedLayer(pageElement);
      }
    });

    /**
     * @param {*} ev
     * @param {object} eventProps
    */
    this.br.on('pageVisible', (_, {pageContainerEl}) => {
      if (!this.translationManager.active) {
        return;
      }
      for (const paragraphEl of pageContainerEl.querySelectorAll('.BRtranslateLayer > .BRparagraphElement')) {
        if (paragraphEl.textContent) {
          this.fitVisiblePage(paragraphEl);
        }
      }
    });

    await this.translationManager.initWorker();
    // Note await above lets _render function properly, since it gives the browser
    // time to render the rest of bookreader, which _render depends on
    this.langToCode = this.getDefaultToLanguage();
    this._render();
  }

  /**
   * The most recently used "To" language, else the first of the browser's languages
   * we have a model for, else the first available language (English)
   * @returns {string}
   */
  getDefaultToLanguage() {
    const available = this.translationManager.toLanguages.map(lang => lang.code);
    const baseLanguage = (code) => code.split('-')[0].toLowerCase();
    const candidates = [...loadRecentLanguages(), ...(navigator.languages || [navigator.language])];
    for (const candidate of candidates) {
      const match = available.find(code => code.toLowerCase() === candidate.toLowerCase())
        || available.find(code => baseLanguage(code) === baseLanguage(candidate));
      if (match) return match;
    }
    return available[0];
  }

  /** Downloads the model(s) for the current language pair, showing progress in the panel */
  async loadTranslationModels() {
    this._downloadController?.abort();
    if (!this.userToggleTranslate) return;
    if (this.langFromCode == this.langToCode) {
      this.loadingModel = false;
      this._render();
      return;
    }

    const controller = this._downloadController = new AbortController();
    this.loadingModel = true;
    this.downloadProgress = {loaded: 0, total: 0};
    this._render();
    try {
      await this.translationManager.loadTranslationModels(this.langFromCode, this.langToCode, {
        signal: controller.signal,
        onProgress: (loaded, total) => {
          this.downloadProgress = {loaded, total};
          if (this._panel) this._panel.downloadProgress = this.downloadProgress;
        },
      });
      this.loadingModel = false;
      this._render();
    } catch (err) {
      if (!controller.signal.aborted) console.error(`Could not load the ${this.langFromCode}-${this.langToCode} translation model`, err);
    }
  }

  /** @param {HTMLElement} page*/
  getParagraphsOnPage = (page) => {
    return page ? Array.from(page.querySelectorAll(".BRtextLayer > .BRparagraphElement")) : [];
  }

  translateActivePageContainerElements() {
    const currentlyActiveContainers = this.br.getActivePageContainerElements();
    const visiblePageContainers = currentlyActiveContainers.filter((element) => {
      return element.classList.contains('BRpage-visible');
    });
    const hiddenPageContainers = currentlyActiveContainers.filter((element) => {
      return !element.classList.contains('BRpage-visible');
    });

    for (const page of visiblePageContainers) {
      this.translateRenderedLayer(page, 0);
    }
    for (const loadingPage of hiddenPageContainers) {
      this.translateRenderedLayer(loadingPage, 1000);
    }
  }

  /** @param {HTMLElement} page */
  async translateRenderedLayer(page, priority) {
    // Do not run translation if in thumbnail mode or if user did not initiate transations
    if (this.br.mode == this.br.constModeThumb || !this.userToggleTranslate || this.langFromCode == this.langToCode) {
      return;
    }

    const pageIndex = page.dataset.index;
    let pageTranslationLayer;
    if (!page.querySelector('.BRPageLayer.BRtranslateLayer')) {
      pageTranslationLayer = document.createElement('div');
      pageTranslationLayer.classList.add('BRPageLayer', 'BRtranslateLayer', 'BRtranslateLayerLoading');
      pageTranslationLayer.setAttribute('lang', `${this.langToCode}`);
      page.prepend(pageTranslationLayer);
    } else {
      pageTranslationLayer = page.querySelector('.BRPageLayer.BRtranslateLayer');
    }
    /** @type {HTMLElement} textLayerElement */
    const textLayerElement = page.querySelector('.BRtextLayer');
    // Should use native DOM element.style method instead of $().css method, specific issue with rendering / style calculation in Chrome
    $(pageTranslationLayer).css({
      "width": textLayerElement.style.width,
      "height": textLayerElement.style.height,
      "transform": textLayerElement.style.transform,
      "pointer-events": textLayerElement.style.pointerEvents,
      "z-index": 3,
    });
    textLayerElement.classList.add('showingTranslation');
    const paragraphs = this.getParagraphsOnPage(page);

    const paragraphTranslationPromises = paragraphs.map(async (paragraph, pidx) => {
      let translatedParagraph = page.querySelector(`[data-translate-index='${pageIndex}-${pidx}']`);
      if (!translatedParagraph) {
        translatedParagraph = document.createElement('p');
        // set data-translate-index on the placeholder
        translatedParagraph.setAttribute('data-translate-index', `${pageIndex}-${pidx}`);
        translatedParagraph.className = 'BRparagraphElement';
        const originalParagraphStyle = paragraphs[pidx];
        // check text selection paragraphs for header/footer roles
        if (paragraph.classList.contains('ocr-role-header-footer')) {
          translatedParagraph.ariaHidden = "true";
          translatedParagraph.classList.add('ocr-role-header-footer');
        }
        const fontSize = `${parseInt($(originalParagraphStyle).css("font-size"))}px`;

        $(translatedParagraph).css({
          "margin-left": $(originalParagraphStyle).css("margin-left"),
          "margin-top": $(originalParagraphStyle).css("margin-top"),
          "top": $(originalParagraphStyle).css("top"),
          "height": $(originalParagraphStyle).css("height"),
          "width": $(originalParagraphStyle).css("width"),
          "font-size": fontSize,
        });
        pageTranslationLayer.append(translatedParagraph);
      }

      if (paragraph.textContent.length !== 0) {
        const pagePriority = parseFloat(pageIndex) + priority + pidx;
        let translatedText;
        try {
          translatedText = await this.translationManager.getTranslation(this.langFromCode, this.langToCode, pageIndex, pidx, paragraph.textContent, pagePriority);
        } catch {
          // Cancelled, e.g. translation was turned off while waiting
          return;
        }
        // prevent duplicate spans from appearing if exists
        translatedParagraph.firstElementChild?.remove();

        const firstWordSpacing = paragraphs[pidx]?.firstChild?.firstChild;
        const createSpan = document.createElement('span');
        createSpan.className = 'BRlineElement';
        createSpan.textContent = translatedText;
        translatedParagraph.appendChild(createSpan);

        $(createSpan).css({
          "text-indent": $(firstWordSpacing).css('padding-left'),
        });
        if (page.classList.contains('BRpage-visible')) {
          this.fitVisiblePage(translatedParagraph);
        }
      }
    });

    this.textSelectionManager?.stopPageFlip(this.br.refs.$brContainer);
    await Promise.all(paragraphTranslationPromises);
    this.br.trigger('translateLayerRendered', {
      leafIndex: pageIndex,
      translateLayer: pageTranslationLayer,
    });
  }

  /**
   * Get the translation layers for a specific leaf index.
   * @param {number} leafIndex
   * @returns {Promise<HTMLElement[]>}
   */
  async getTranslateLayers(leafIndex) {
    const pageContainerElements = this.br.getActivePageContainerElementsForIndex(leafIndex);
    const translateLayer = $(pageContainerElements).filter(`[data-index='${leafIndex}']`).find('.BRtranslateLayer');
    if (translateLayer.length) return translateLayer.toArray();

    return new Promise((res, rej) => {
      const handler = async (_, extraParams) => {
        if (extraParams.leafIndex == leafIndex) {
          this.br.off('translateLayerRendered', handler); // remember to detach translateLayer
          res([extraParams.translateLayer]);
        }
      };
      this.br.on('translateLayerRendered', handler);
    });
  }

  clearAllTranslations() {
    const brEl = this.br.refs.$br[0];
    brEl.querySelectorAll('.BRtranslateLayer').forEach(el => el.remove());
    brEl.querySelectorAll('.showingTranslation').forEach(el => el.classList.remove('showingTranslation'));
  }

  /**
   * @param {Element} paragEl
   */
  fitVisiblePage(paragEl) {
    const originalFontSize = parseInt($(paragEl).css("font-size"));
    let adjustedFontSize = originalFontSize;
    while (paragEl.clientHeight < paragEl.scrollHeight && adjustedFontSize > 0) {
      adjustedFontSize--;
      $(paragEl).css({ "font-size": `${adjustedFontSize}px` });
    }

    const textHeight = paragEl.firstElementChild.clientHeight;
    const scrollHeight = paragEl.scrollHeight;
    const fits = textHeight < scrollHeight;
    if (fits) {
      const lines = textHeight / adjustedFontSize;
      // Line heights for smaller paragraphs occasionally need a minor adjustment
      const newLineHeight = scrollHeight / lines;
      $(paragEl).css({
        "line-height" : `${newLineHeight}px`,
        "overflow": "visible",
      });
    }
  }

  handleFromLangChange = async (e) => {
    this.clearAllTranslations();
    const selectedLangFrom = e.detail.value;

    // Update the from language
    this.langFromCode = selectedLangFrom;
    this._panel.requestUpdate();

    // Add 'From' language to 'To' list if not already present
    if (!this.translationManager.toLanguages.some(lang => lang.code === selectedLangFrom)) {
      this.translationManager.toLanguages.push({
        code: selectedLangFrom,
        name: this.translationManager.fromLanguages.find((entry) => entry.code == selectedLangFrom).name,
      });
    }

    // Update the 'To' languages list and set the correct 'To' language
    this._panel.toLanguages = this.translationManager.toLanguages;

    console.log(this.langFromCode, this.langToCode);
    this._render();
    this.loadTranslationModels();
    if (this.langFromCode !== this.langToCode) {
      this.translateActivePageContainerElements();
    }
  }

  handleToLangChange = async (e) => {
    this.clearAllTranslations();
    this.langToCode = e.detail.value;
    this._render();
    this.loadTranslationModels();
    this.translateActivePageContainerElements();
  }

  handleToggleTranslation = async () => {
    const shouldEnableTranslation = !this.userToggleTranslate;
    if (shouldEnableTranslation && !this.isSourceLanguageSupported()) {
      this.userToggleTranslate = false;
      this.translationManager.active = false;
      this._render();
      return;
    }

    this.userToggleTranslate = !this.userToggleTranslate;
    this.translationManager.active = this.userToggleTranslate;

    this._render();
    if (!this.userToggleTranslate) {
      this._downloadController?.abort();
      this.translationManager.cancelTranslations();
      this.clearAllTranslations();
      this.br.trigger('translationDisabled', { });
      this.textSelectionManager.detach();
    } else {
      this.br.trigger('translationEnabled', { });
      this.loadTranslationModels();
      this.translateActivePageContainerElements();
      this.textSelectionManager.attach();
    }
  }

  /**
  * Update translation side menu
  */
  isSourceLanguageSupported() {
    return this.translationManager.fromLanguages.some((lang) => lang.code == this.langFromCode);
  }

  _render() {
    this.br.shell.menuProviders['translate'] = {
      id: 'translate',
      icon: html`<img src='${this.br.options.imagesBaseURL}/translate.svg' width="26"/>`,
      label: 'Translate',
      component: html`<br-translate-panel
        @connected="${e => {
        this._panel = e.target;
        this._panel.fromLanguages = this.translationManager.fromLanguages;
        this._panel.toLanguages = this.translationManager.toLanguages;
        this._panel.userTranslationActive = this.userToggleTranslate;
        this._panel.detectedToLang = this.langToCode;
        this._panel.detectedFromLang = this.langFromCode;
        this._panel.loadingModel = this.loadingModel;
        this._panel.downloadProgress = this.downloadProgress;
        this._panel.sourceLanguageSupported = this.isSourceLanguageSupported();
      }
      }"
        @langFromChanged="${this.handleFromLangChange}"
        @langToChanged="${this.handleToLangChange}"
        @toggleTranslation="${this.handleToggleTranslation}"
        .fromLanguages="${this.translationManager.fromLanguages}"
        .toLanguages="${this.translationManager.toLanguages}"
        .disclaimerMessage="${this.options.panelDisclaimerText}"
        .userTranslationActive=${this.userToggleTranslate}
        .detectedFromLang=${this.langFromCode}
        .detectedToLang=${this.langToCode}
        .loadingModel=${this.loadingModel}
        .downloadProgress=${this.downloadProgress}
        .sourceLanguageSupported=${this.isSourceLanguageSupported()}
        class="translate-panel"
      />`,
    };
    this.br.shell.updateMenuContents();
  }
}
BookReader?.registerPlugin('translate', TranslatePlugin);

@customElement('br-translate-panel')
export class BrTranslatePanel extends LitElement {
  @property({ type: Array }) accessor fromLanguages = []; // List of obj {code, name}
  @property({ type: Array }) accessor toLanguages = []; // List of obj {code, name}
  @property({ type: String }) accessor prevSelectedLang = ''; // Tracks the previous selected language for the "To" dropdown
  @property({ type: String }) accessor disclaimerMessage = '';
  @property({ type: Boolean }) accessor userTranslationActive = false;
  @property({ type: String }) accessor detectedFromLang = '';
  @property({ type: String }) accessor detectedToLang = '';
  @property({ type: Boolean }) accessor loadingModel;
  @property({ type: Object }) accessor downloadProgress = {loaded: 0, total: 0}; // bytes
  @property({ type: Boolean }) accessor sourceLanguageSupported = true;
  @property({ type: Array }) accessor recentToLanguages = loadRecentLanguages(); // Codes of recently chosen "To" languages, most recent first

  @query('#lang-from') accessor langFromDropdown;
  @query('#lang-to') accessor langToDropdown;

  static styles = css`
    .disclaimer {
      padding: 10px;
      border-radius: 8px;
      font-size: 12px;
      margin: 0 0 10px;
      background-color: rgba(255, 255, 255, 0.1);
      color: rgba(255, 255, 255, 0.9);
    }

    .disclaimer--warning {
      margin: 10px 0;
      background-color: rgba(255, 186, 8, 0.18);
      color: #ffe7a3;
    }

    .lang-models-loading {
      padding: 0 10px;
      text-align: center;
    }

    .download-card {
      padding: 12px;
      border-radius: 8px;
      background-color: rgba(255, 255, 255, 0.08);
      text-align: left;
    }

    .download-card__title {
      font-size: 13px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .download-card__status {
      font-size: 12px;
      color: rgba(255, 255, 255, 0.6);
    }

    .download-card__bar {
      height: 4px;
      margin-top: 12px;
      border-radius: 2px;
      overflow: hidden;
      background-color: rgba(255, 255, 255, 0.15);
    }

    .download-card__bar-fill {
      height: 100%;
      background-color: #6fb3ff;
    }
  `;

  connectedCallback() {
    super.connectedCallback();
    this.dispatchEvent(new CustomEvent('connected'));
  }

  render() {
    const statusWarning = this._statusWarning();

    return html`<div class="app" style="margin-top: 5%;padding-right: 5px;">
      <div
        class="disclaimer"
        id="disclaimerMessage"
      >${this.disclaimerMessage}</div>

      <div class="panel panel--to" style="padding: 0 10px;">
        <label>
          <span style="font-size: 12px;color: #ccc;">Translate To</span>
          <select id="lang-to" name="to" class="lang-select" style="display:block; width:100%;" @change="${this._onLangToChange}">
          ${this._renderToLanguageOptions()}
          </select>
        </label>
      </div>

      <div class="panel panel--start" style="text-align: right;padding: 0 10px;/*! font-size: 18px; */margin-top: 10px;">
        <button class="start-translation-brn" @click="${this._toggleTranslation}" ?disabled=${!this.sourceLanguageSupported}>
              ${this._toggleButtonLabel()}
            </button>
      </div>

      <div class="panel panel--from" style="font-size: 12px;color: #ccc;text-align: center;padding: 8px 10px;">
        <details style="display: contents">
          <summary style="text-decoration: underline white; cursor:pointer; display:inline-block"> 
            <i>
              Source: ${this._getLangName(this.detectedFromLang)} ${this.prevSelectedLang ? "" : "(detected)"} 
            </i> Change 
          </summary>
          <select id="lang-from" name="from" class="lang-select" value=${this.detectedFromLang} @change="${this._onLangFromChange}" style="width:65%; margin-top: 3%; margin-bottom: 3%">
          ${sortBy(this.fromLanguages, ((lang) => lang.name.toLowerCase()
    )).map((lang) => {
      return html`<option value="${lang.code}"
                      ?selected=${lang.code == this.detectedFromLang}
                      >${lang.name ? lang.name : lang.code} </option>`;
    })
          }
          </select>
        </details>
      </div>
      <div class="footer" id="status" style="margin-top:5%">
        ${
          statusWarning ? html`
            <div class="disclaimer disclaimer--warning">${statusWarning}</div>
          ` : ''
        }
      </div>

      <div class="lang-models-loading"> 
      ${this._languageModelStatus()}
      </div>
    </div>`;
  }
  _onLangFromChange(event) {
    const langFromChangedEvent = new CustomEvent('langFromChanged', {
      detail: { value: event.target.value },
      bubbles: true,
      composed: true,
    });
    this.dispatchEvent(langFromChangedEvent);

    // Update the prevSelectedLang if "To" is different from "From"
    if (this._getSelectedLang('to') !== this._getSelectedLang('from')) {
      this.prevSelectedLang = this._getSelectedLang('from');
    }
    this.detectedFromLang = event.target.value;
  }

  _onLangToChange(event) {
    const langToChangedEvent = new CustomEvent('langToChanged', {
      detail: { value: event.target.value },
      bubbles: true,
      composed: true,
    });
    this.dispatchEvent(langToChangedEvent);

    // Update the prevSelectedLang if "To" is different from "From"
    if (this._getSelectedLang('from') !== event.target.value) {
      this.prevSelectedLang = this._getSelectedLang('from');
    }
    this.detectedToLang = event.target.value;

    this.recentToLanguages = [event.target.value, ...this.recentToLanguages.filter(code => code !== event.target.value)]
      .slice(0, MAX_RECENT_LANGUAGES);
    saveRecentLanguages(this.recentToLanguages);
  }

  /**
   * "To" language options, with recently used languages in their own group at the top
   */
  _renderToLanguageOptions() {
    const option = (lang, selected) => html`<option value="${lang.code}" ?selected=${selected}>${lang.name || lang.code}</option>`;
    const allLanguages = sortBy(this.toLanguages, (lang) => lang.name.toLowerCase());
    const recentLanguages = this.recentToLanguages
      .map(code => this.toLanguages.find(lang => lang.code === code))
      .filter(Boolean);

    if (!recentLanguages.length) {
      return allLanguages.map(lang => option(lang, lang.code == this.detectedToLang));
    }

    // Recent languages also stay in the full list, but are only marked selected in the "Recent" group
    const selectedIsRecent = recentLanguages.some(lang => lang.code == this.detectedToLang);
    return html`
      <optgroup label="Recent">
        ${recentLanguages.map(lang => option(lang, lang.code == this.detectedToLang))}
      </optgroup>
      <optgroup label="All languages">
        ${allLanguages.map(lang => option(lang, !selectedIsRecent && lang.code == this.detectedToLang))}
      </optgroup>
    `;
  }

  _getSelectedLang(type) {
    const dropdown = type === 'from' ? this.langFromDropdown : this.langToDropdown;
    return dropdown ? dropdown.value : '';
  }

  /**
   * Resolves a human-readable language name for a language code.
   * Prefers names from loaded translation language lists, then falls back to
   * ISO language metadata via toNativeName.
   * @param {string} code
   * @returns {string}
   */
  _getLangName(code) {
    const lang = [...this.fromLanguages, ...this.toLanguages]
      .find(lang => lang.code === code);
    return lang?.name || toNativeName(code) || code;
  }

  _toggleTranslation(event) {
    if (!this.sourceLanguageSupported) {
      return;
    }
    const toggleTranslateEvent = new CustomEvent('toggleTranslation', {
      detail: {value: event.target.value},
      bubbles: true,
      composed:true,
    });
    this.userTranslationActive = !this.userTranslationActive;
    this.dispatchEvent(toggleTranslateEvent);
  }

  _toggleButtonLabel() {
    if (!this.userTranslationActive) return "Translate";
    return this.loadingModel ? "Cancel" : "Stop Translating";
  }

  // TODO: Hardcoded warning message for now but should add more statuses
  _statusWarning() {
    if (!this.sourceLanguageSupported) {
      return `Translating from ${this._getLangName(this.detectedFromLang)} is not supported`;
    }
    if (this.detectedFromLang == this.detectedToLang) {
      return "Translate To language is the same as the Source language";
    }
    return "";
  }

  _languageModelStatus() {
    if (this.userTranslationActive) {
      if (this.loadingModel) {
        const {loaded, total} = this.downloadProgress;
        const pairName = `${toNativeName(this.detectedFromLang) || this.detectedFromLang} → ${toNativeName(this.detectedToLang) || this.detectedToLang}`;
        return html`
        <div class="download-card">
          <div class="download-card__title" title="Downloading ${pairName}">Downloading ${pairName}</div>
          <div class="download-card__status">${total ? `${(total / 1e6).toFixed(1)} MB` : "\u00a0"}</div>
          <div class="download-card__bar" role="progressbar" aria-label="Language model download"
            aria-valuemin="0" aria-valuemax=${total} aria-valuenow=${loaded}>
            <div class="download-card__bar-fill" style="width: ${total ? (loaded / total) * 100 : 0}%"></div>
          </div>
        </div>
        `;
      }
      return html`<p>Language model loaded</p>`;
    }
    return "";
  }
}
