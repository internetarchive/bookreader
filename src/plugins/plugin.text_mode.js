// @ts-check
import { css, html, LitElement } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { BookReaderPlugin } from '../BookReaderPlugin.js';

const BookReader = /** @type {typeof import('@/src/BookReader.js').default} */(window.BookReader);

/** @typedef {'light' | 'sepia' | 'dark'} TextTheme */
/** @typedef {'narrow' | 'normal' | 'wide'} TextMargins */
/** @typedef {'justify' | 'left'} TextAlign */

/**
 * @typedef {object} TextDisplaySettings
 * @property {number} fontSize in px
 * @property {string} fontFamily id from FONT_FAMILIES, or 'custom'
 * @property {string} customFontFamily locally installed font family, used when fontFamily is 'custom'
 * @property {TextTheme} theme
 * @property {number} lineHeight unitless multiple of the font size
 * @property {TextMargins} margins
 * @property {TextAlign} textAlign
 * @property {boolean} highlightLowConfidence
 */

export const FONT_FAMILIES = [
  { id: 'georgia', label: 'Georgia', css: "Georgia, 'Times New Roman', Times, serif" },
  { id: 'palatino', label: 'Palatino', css: "Palatino, 'Palatino Linotype', 'Book Antiqua', serif" },
  { id: 'times', label: 'Times', css: "'Times New Roman', Times, serif" },
  { id: 'sans', label: 'Sans-serif', css: "system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif" },
];

/** @type {{ id: TextTheme, label: string }[]} */
export const THEMES = [
  { id: 'light', label: 'Light' },
  { id: 'sepia', label: 'Sepia' },
  { id: 'dark', label: 'Dark' },
];

export const FONT_SIZE = { min: 12, max: 36, step: 2 };

export const LINE_HEIGHTS = [
  { id: 1.15, label: 'Tight' },
  { id: 1.3, label: 'Normal' },
  { id: 1.6, label: 'Relaxed' },
  { id: 2, label: 'Loose' },
];

/** @type {{ id: TextMargins, label: string, columnWidth: number, padding: number }[]} widths/paddings in px */
export const MARGINS = [
  { id: 'narrow', label: 'Narrow', columnWidth: 1000, padding: 16 },
  { id: 'normal', label: 'Normal', columnWidth: 810, padding: 35 },
  { id: 'wide', label: 'Wide', columnWidth: 660, padding: 60 },
];

/** @type {{ id: TextAlign, label: string }[]} */
export const TEXT_ALIGNS = [
  { id: 'justify', label: 'Justified' },
  { id: 'left', label: 'Left' },
];

/** @type {TextDisplaySettings} */
export const DEFAULT_TEXT_DISPLAY_SETTINGS = {
  fontSize: 18,
  fontFamily: 'georgia',
  customFontFamily: '',
  theme: 'sepia',
  lineHeight: 1.3,
  margins: 'normal',
  textAlign: 'justify',
  highlightLowConfidence: false,
};

/**
 * @param {number} fontSize
 * @returns {number}
 */
export function clampFontSize(fontSize) {
  return Math.min(FONT_SIZE.max, Math.max(FONT_SIZE.min, fontSize));
}

/** Whether the browser supports the Local Font Access API */
export const canQueryLocalFonts = typeof window !== 'undefined' && 'queryLocalFonts' in window;

/**
 * @param {TextDisplaySettings} settings
 * @returns {string} CSS font-family value
 */
export function resolveFontFamilyCss(settings) {
  const fallback = FONT_FAMILIES[0].css;
  if (settings.fontFamily === 'custom' && settings.customFontFamily) {
    return `"${settings.customFontFamily.replace(/["\\]/g, '\\$&')}", ${fallback}`;
  }
  return FONT_FAMILIES.find(f => f.id === settings.fontFamily)?.css ?? fallback;
}

/**
 * Lists the families of the fonts installed on the user's machine. Must be
 * called from a user gesture, since it may prompt for permission.
 * @returns {Promise<string[]>} sorted, de-duplicated family names
 */
export async function queryLocalFontFamilies() {
  /** @type {{ family: string }[]} */
  const fonts = await /** @type {any} */ (window).queryLocalFonts();
  return [...new Set(fonts.map(f => f.family))].sort((a, b) => a.localeCompare(b));
}

/**
 * Exposes the settings to the text mode CSS (see _BRpages.scss)
 * @param {HTMLElement} el
 * @param {TextDisplaySettings} settings
 */
export function applyTextDisplaySettings(el, settings) {
  el.style.setProperty('--br-text-font-size', `${settings.fontSize}px`);
  el.style.setProperty('--br-text-font-family', resolveFontFamilyCss(settings));
  el.style.setProperty('--br-text-line-height', `${settings.lineHeight}`);
  const margins = MARGINS.find(m => m.id === settings.margins) ?? MARGINS[1];
  el.style.setProperty('--br-text-column-width', `${margins.columnWidth}px`);
  el.style.setProperty('--br-text-column-padding', `${margins.padding}px`);
  el.style.setProperty('--br-text-align', settings.textAlign);
  el.dataset.brTextTheme = settings.theme;
  el.toggleAttribute('data-br-text-highlight-confidence', settings.highlightLowConfidence);
}

/**
 * Display settings (font, size, theme, ...) for text mode, configured from a
 * sidebar panel that is only available while in text mode.
 * @extends {BookReaderPlugin<{ enabled: boolean, localStorageKey: string }>}
 */
export class TextModePlugin extends BookReaderPlugin {
  options = {
    enabled: true,
    /** Where the display settings are saved in localStorage */
    localStorageKey: 'BrTextDisplaySettings',
  };

  /** @type {TextDisplaySettings} */
  settings = { ...DEFAULT_TEXT_DISPLAY_SETTINGS };

  init() {
    if (!this.options.enabled) return;

    this.settings = this._loadSettings();
    applyTextDisplaySettings(this.br.refs.$br[0], this.settings);

    // The shell (sidebar) is only attached at PostInit
    for (const eventName of [
      BookReader.eventNames.PostInit,
      BookReader.eventNames['1PageViewSelected'],
      BookReader.eventNames['2PageViewSelected'],
      BookReader.eventNames['3PageViewSelected'],
      BookReader.eventNames['4PageViewSelected'],
    ]) {
      this.br.bind(eventName, () => this._renderSidebarPanel());
    }
  }

  /**
   * @param {'in' | 'out'} direction
   */
  zoom(direction) {
    const step = direction === 'in' ? FONT_SIZE.step : -FONT_SIZE.step;
    this.updateSettings({ fontSize: clampFontSize(this.settings.fontSize + step) });
  }

  /**
   * @param {Partial<TextDisplaySettings>} change
   */
  updateSettings(change) {
    this.settings = { ...this.settings, ...change };
    applyTextDisplaySettings(this.br.refs.$br[0], this.settings);
    this._saveSettings();
    this._renderSidebarPanel();
  }

  /** @returns {TextDisplaySettings} */
  _loadSettings() {
    try {
      const saved = JSON.parse(localStorage.getItem(this.options.localStorageKey) || '{}');
      return { ...DEFAULT_TEXT_DISPLAY_SETTINGS, ...saved };
    } catch {
      return { ...DEFAULT_TEXT_DISPLAY_SETTINGS };
    }
  }

  _saveSettings() {
    try {
      localStorage.setItem(this.options.localStorageKey, JSON.stringify(this.settings));
    } catch {
      // e.g. storage disabled; settings then only last for this page view
    }
  }

  _renderSidebarPanel() {
    const shell = this.br.shell;
    if (!shell) return;

    if (this.br.mode === this.br.constModeText) {
      shell.menuProviders['textDisplay'] = {
        id: 'textDisplay',
        icon: html`<span style="font: 22px/1 Georgia, serif; color: var(--primaryTextColor, #fff);" aria-hidden="true">Aa</span>`,
        label: 'Text display',
        component: html`<br-text-display-panel
          .settings=${this.settings}
          @settingsChange=${(/** @type {CustomEvent<Partial<TextDisplaySettings>>} */ e) => this.updateSettings(e.detail)}
        ></br-text-display-panel>`,
      };
      shell.addMenuShortcut('textDisplay');
    } else {
      delete shell.menuProviders['textDisplay'];
      shell.removeMenuShortcut('textDisplay');
    }
    shell.updateMenuContents();
  }
}
BookReader?.registerPlugin('textMode', TextModePlugin);

@customElement('br-text-display-panel')
export class BrTextDisplayPanel extends LitElement {
  /** @type {TextDisplaySettings} */
  @property({ type: Object })
  settings = { ...DEFAULT_TEXT_DISPLAY_SETTINGS };

  /** @type {string[] | null} null until the user has asked for local fonts */
  @state()
  localFontFamilies = null;

  /** @type {string} */
  @state()
  localFontsError = '';

  /**
   * @param {Partial<TextDisplaySettings>} change
   */
  dispatchSettingsChange(change) {
    this.dispatchEvent(new CustomEvent('settingsChange', { detail: change }));
  }

  async loadLocalFonts() {
    this.localFontsError = '';
    try {
      this.localFontFamilies = await queryLocalFontFamilies();
    } catch (e) {
      console.error('Could not list local fonts', e);
      this.localFontsError = e?.name === 'NotAllowedError' || e?.name === 'SecurityError'
        ? 'Permission to access local fonts was denied.'
        : 'Could not list local fonts.';
    }
  }

  /**
   * A row of mutually exclusive preset buttons for one setting
   * @template {keyof TextDisplaySettings} K
   * @param {string} title
   * @param {K} key
   * @param {{ id: TextDisplaySettings[K], label: string }[]} choices
   */
  renderChoices(title, key, choices) {
    return html`
      <section>
        <h4>${title}</h4>
        <div class="choices" role="radiogroup" aria-label=${title}>
          ${choices.map(choice => html`
            <button
              role="radio"
              aria-checked=${choice.id === this.settings[key]}
              @click=${() => this.dispatchSettingsChange({ [key]: choice.id })}
            >${choice.label}</button>
          `)}
        </div>
      </section>
    `;
  }

  renderCustomFont() {
    const { fontFamily, customFontFamily } = this.settings;
    const isCustom = fontFamily === 'custom';
    return html`
      <button
        class="font font--custom"
        role="radio"
        aria-checked=${isCustom}
        style=${isCustom && customFontFamily ? `font-family: ${resolveFontFamilyCss(this.settings)}` : ''}
        title="Choose a font installed on this device"
        @click=${async () => {
      if (!this.localFontFamilies) await this.loadLocalFonts();
      if (customFontFamily) this.dispatchSettingsChange({ fontFamily: 'custom' });
    }}
      >${isCustom && customFontFamily ? customFontFamily : 'Custom…'}</button>
      ${this.localFontFamilies ? html`
        <select
          class="custom-font-select"
          aria-label="Installed font"
          @change=${(/** @type {Event} */ e) => this.dispatchSettingsChange({
      fontFamily: 'custom',
      customFontFamily: /** @type {HTMLSelectElement} */ (e.target).value,
    })}
        >
          <option value="" disabled ?selected=${!customFontFamily}>Choose an installed font…</option>
          ${this.localFontFamilies.map(family => html`
            <option .value=${family} ?selected=${family === customFontFamily}>${family}</option>
          `)}
        </select>
      ` : ''}
      ${this.localFontsError ? html`<p class="error">${this.localFontsError}</p>` : ''}
    `;
  }

  render() {
    const { fontSize, fontFamily, theme, highlightLowConfidence } = this.settings;
    return html`
      <section>
        <h4>Font size</h4>
        <div class="font-size">
          <button
            class="font-size__smaller"
            title="Decrease font size"
            ?disabled=${fontSize <= FONT_SIZE.min}
            @click=${() => this.dispatchSettingsChange({ fontSize: clampFontSize(fontSize - FONT_SIZE.step) })}
          >A</button>
          <span class="font-size__value">${fontSize}px</span>
          <button
            class="font-size__larger"
            title="Increase font size"
            ?disabled=${fontSize >= FONT_SIZE.max}
            @click=${() => this.dispatchSettingsChange({ fontSize: clampFontSize(fontSize + FONT_SIZE.step) })}
          >A</button>
        </div>
      </section>

      <section>
        <h4>Theme</h4>
        <div class="themes" role="radiogroup" aria-label="Theme">
          ${THEMES.map(t => html`
            <button
              class="theme theme--${t.id}"
              role="radio"
              aria-checked=${t.id === theme}
              @click=${() => this.dispatchSettingsChange({ theme: t.id })}
            >${t.label}</button>
          `)}
        </div>
      </section>

      <details class="advanced">
        <summary>Advanced</summary>
        <section>
          <h4>Font</h4>
          <div class="fonts" role="radiogroup" aria-label="Font">
            ${FONT_FAMILIES.map(f => html`
              <button
                class="font"
                role="radio"
                aria-checked=${f.id === fontFamily}
                style="font-family: ${f.css}"
                @click=${() => this.dispatchSettingsChange({ fontFamily: f.id })}
              >${f.label}</button>
            `)}
            ${canQueryLocalFonts ? this.renderCustomFont() : ''}
          </div>
        </section>

        ${this.renderChoices('Line spacing', 'lineHeight', LINE_HEIGHTS)}
        ${this.renderChoices('Margins', 'margins', MARGINS)}
        ${this.renderChoices('Text alignment', 'textAlign', TEXT_ALIGNS)}

        <section>
          <label class="toggle">
            <input
              type="checkbox"
              .checked=${highlightLowConfidence}
              @change=${(/** @type {Event} */ e) => this.dispatchSettingsChange({ highlightLowConfidence: /** @type {HTMLInputElement} */ (e.target).checked })}
            />
            Highlight low-confidence OCR words in red
          </label>
        </section>
      </details>

      <section>
        <button
          class="reset"
          @click=${() => this.dispatchSettingsChange({
      ...DEFAULT_TEXT_DISPLAY_SETTINGS,
      // Keep the chosen local font around so "Custom" can restore it
      customFontFamily: this.settings.customFontFamily,
    })}
        >Reset to defaults</button>
      </section>
    `;
  }

  static styles = css`
    :host {
      display: block;
      padding: 0 10px 10px 0;
      font-size: 1.4rem;
    }

    h4 {
      margin: 16px 0 8px;
      font-size: 1.4rem;
      font-weight: bold;
    }

    button {
      appearance: none;
      cursor: pointer;
      font: inherit;
      color: inherit;
      background: transparent;
      border: 1px solid #fff6;
      border-radius: 4px;
      padding: 6px 10px;
    }
    button:hover:not(:disabled) {
      border-color: #fff;
    }
    button:disabled {
      opacity: 0.4;
      cursor: default;
    }
    button:not(.theme)[aria-checked="true"] {
      background: #fff;
      color: #000;
      border-color: #fff;
    }
    /* Theme buttons show the theme's own colours, so mark the selected one with a ring instead */
    .theme[aria-checked="true"] {
      outline: 3px solid #fff;
      outline-offset: 2px;
    }

    .font-size {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .font-size button {
      font-family: Georgia, serif;
      width: 44px;
      height: 36px;
      padding: 0;
    }
    .font-size__smaller {
      font-size: 1.3rem;
    }
    .font-size__larger {
      font-size: 2rem;
    }
    .font-size__value {
      min-width: 4ch;
      text-align: center;
    }

    .themes {
      display: flex;
      gap: 8px;
      /* room for the selected theme's outline */
      padding-left: 5px;
    }
    .theme {
      flex: 1;
    }
    .theme--light {
      background: #fdfdfb;
      color: #1d1d1d;
    }
    .theme--sepia {
      background: #e6dfc7;
      color: #39313d;
    }
    .theme--dark {
      background: #1e1e1e;
      color: #ddd8d0;
    }

    .fonts {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
    }
    .font {
      font-size: 1.6rem;
    }

    .choices {
      display: flex;
      gap: 8px;
    }
    .choices button {
      flex: 1;
      padding: 6px 4px;
    }

    .advanced {
      margin-top: 16px;
    }
    .advanced summary {
      cursor: pointer;
      font-weight: bold;
    }

    .reset {
      width: 100%;
      margin-top: 20px;
    }
    .font--custom {
      grid-column: 1 / -1;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .custom-font-select {
      grid-column: 1 / -1;
      font: inherit;
      padding: 6px;
    }
    .error {
      grid-column: 1 / -1;
      margin: 0;
      color: #ff8a8a;
    }

    .toggle {
      display: flex;
      gap: 8px;
      align-items: center;
      margin-top: 16px;
      cursor: pointer;
    }
  `;
}
