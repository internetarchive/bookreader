import { isChrome, isEdge, isFirefox, isAndroid } from '../../util/browserSniffing.js';
import { DEBUG_READ_ALOUD } from './utils.js';
import { sleep } from '../../BookReader/utils.js';
import AbstractTTSEngine from './AbstractTTSEngine.js';
/** @typedef {import("./AbstractTTSEngine.js").PageChunk} PageChunk */
/** @typedef {import("./AbstractTTSEngine.js").AbstractTTSSound} AbstractTTSSound */
/** @typedef {import("./AbstractTTSEngine.js").TTSEngineOptions} TTSEngineOptions */

/**
 * @extends AbstractTTSEngine
 * TTS using Web Speech APIs
 **/
export default class WebTTSEngine extends AbstractTTSEngine {
  static isSupported() {
    return typeof(window.speechSynthesis) !== 'undefined';
  }

  /**
   * @param {SpeechSynthesisVoice} voice
   * @returns {boolean}
   */
  static isGoodVoice(voice) {
    const badVoicePrefixes = [
      // Legacy macOS voices: mostly novelty (Bubbles, Bad News, ...) or very
      // old low-quality ones (Fred, Vicki, ...)
      'com.apple.speech.synthesis.voice.',
      // Novelty voices (Grandma, Rocko, ...)
      'com.apple.eloquence.',
    ];
    // Good voices that share a prefix with the bad ones
    const goodVoices = [
      'com.apple.speech.synthesis.voice.Alex',
    ];

    return Boolean(
      voice.voiceURI
      && (
        goodVoices.includes(voice.voiceURI)
        || !badVoicePrefixes.some(prefix => voice.voiceURI.startsWith(prefix))
      ),
    );
  }

  /** @param {TTSEngineOptions & { mediaSessionAudioUrl?: string, mediaMetadata?: MediaMetadataInit }} options */
  constructor(options) {
    super(options);

    // SAFARI doesn't have addEventListener on speechSynthesis
    if (speechSynthesis.addEventListener) {
      speechSynthesis.addEventListener('voiceschanged', () => this.events.trigger('voiceschanged'));
    }
  }

  /** @override */
  start(leafIndex, numLeafs) {
    super.start(leafIndex, numLeafs);
    if (this.playing) this._startMediaSession();
  }

  _startMediaSession() {
    const session = navigator.mediaSession;
    if (!session?.setActionHandler || !this.opts.mediaSessionAudioUrl) return;

    // The looping element gives the browser a media source to route media keys to.
    // Start it in the original user gesture, before fetching the first speech chunk.
    const audio = new Audio(this.opts.mediaSessionAudioUrl);
    audio.loop = true;
    const playAudio = () => audio.play()?.catch(() => {
      // Media-key routing can be unavailable even when speech playback works.
    });
    const handlers = [];
    let active = true;
    const stop = () => {
      active = false;
      this.events.off('pause', pause);
      this.events.off('resume', resume);
      for (const action of handlers) session.setActionHandler(action, null);
      session.playbackState = 'none';
      session.metadata = null;
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    };
    const pause = () => {
      session.playbackState = 'paused';
      audio.pause();
    };
    const resume = () => {
      session.playbackState = 'playing';
      playAudio();
    };

    this.events.on('pause', pause);
    this.events.on('resume', resume);
    this.events.one('stop', stop);
    for (const [action, handler] of [
      ['play', () => this.resume()],
      ['pause', () => this.pause()],
      ['previoustrack', () => this.jumpBackward()],
      ['nexttrack', () => this.jumpForward()],
    ]) {
      try {
        session.setActionHandler(action, () => {
          if (!active) return;
          this.events.trigger('mediaSessionAction');
          // A user-action listener can stop playback synchronously.
          if (active) handler();
        });
        handlers.push(action);
      } catch (error) {
        // Browser support varies by action.
        if (error.name !== 'NotSupportedError' && error.name !== 'TypeError') throw error;
      }
    }

    if (typeof MediaMetadata === 'function' && this.opts.mediaMetadata) {
      session.metadata = new MediaMetadata(this.opts.mediaMetadata);
    }
    if (this.paused) pause();
    else resume();
  }

  /** @override */
  getVoices() {
    const allVoices = speechSynthesis.getVoices();
    const voices = allVoices.filter(WebTTSEngine.isGoodVoice);
    if (allVoices.filter(v => v.default).length != 1 || !voices.some(v => v.default)) {
      // iOS bug where the default system voice is sometimes
      // missing from the list. Also covers the default voice
      // being one we've filtered out.
      voices.unshift({
        voiceURI: 'bookreader.SystemDefault',
        name: 'System Default',
        // Not necessarily true, but very likely
        lang: navigator.language,
        default: true,
        localService: true,
      });
    }
    return voices;
  }

  /** @override */
  createSound(chunk) {
    return new WebTTSSound(chunk.text);
  }
}

/** @extends AbstractTTSSound */
export class WebTTSSound {
  /** @param {string} text **/
  constructor(text) {
    this.text = text;
    this.loaded = false;
    this.paused = false;
    this.rate = 1;
    this.utterance = null;
    this.voice = null;
    this._speech = null;
    this._chromeTimer = null;
    this._playbackRequest = 0;
    this._charIndex = 0;
    this._progress = 0;
    this._finishPromise = null;
    this._finishResolver = null;
    this._finishRejecter = null;
  }

  /** @override **/
  load(onload) {
    const utterance = new SpeechSynthesisUtterance(this.text.slice(this._charIndex));
    this.utterance = utterance;
    this._progress = this._charIndex;
    // The synthetic System Default voice is not a browser voice.
    if (this.voice?.voiceURI !== 'bookreader.SystemDefault') {
      utterance.voice = this.voice;
    }
    // Set lang as well so Chrome Android selects the requested voice.
    if (this.voice) utterance.lang = this.voice.lang;
    utterance.rate = this.rate;

    if (DEBUG_READ_ALOUD) {
      for (const event of ['start', 'end', 'error', 'pause', 'resume', 'boundary', 'mark']) {
        utterance.addEventListener(event, ev => console.log(event, ev));
      }
    }

    const trackProgress = ({ charIndex }) => {
      if (this._speech && this.utterance === utterance && Number.isInteger(charIndex)) {
        this._progress = Math.max(this._progress, this._charIndex + charIndex);
      }
    };
    utterance.addEventListener('boundary', trackProgress);
    utterance.addEventListener('pause', trackProgress);
    utterance.addEventListener('end', () => {
      if (this._speech && this.utterance === utterance) this._complete(true);
    });
    utterance.addEventListener('error', ({ error }) => {
      if (!this._speech || this.utterance !== utterance) return;
      if (error === 'interrupted' || error === 'canceled') {
        console.warn('BookReader read-aloud skipped an utterance:', error);
        this._complete(false);
      } else {
        this._complete(false, new Error('Speech synthesis failed (' + error + ')'));
      }
    });

    this.loaded = true;
    onload?.();
  }

  // A rate or voice change replaces the browser utterance while keeping the
  // same chunk completion promise. Fall back to the start without progress events.
  reload() {
    this._charIndex = this._progress;
    this._cancel();
    this.load();
    if (!this.paused && this._finishPromise) this.play();
  }

  play() {
    if (this._speech) return this._finishPromise;
    if (!this._finishPromise) {
      this._finishPromise = new Promise((resolve, reject) => {
        this._finishResolver = resolve;
        this._finishRejecter = reject;
      });
    }
    const finished = this._finishPromise;
    if (!this.utterance.text.trim()) {
      this._complete(false);
      return finished;
    }

    this._speech = new AbortController();
    // cancel() does not reset the browser's paused flag.
    if (speechSynthesis.paused) speechSynthesis.resume();
    speechSynthesis.speak(this.utterance);

    if (this._speech && isChrome() && !this.utterance.voice?.localService) {
      this._chromePausingBugFix();
    }
    return finished;
  }

  // Invalidate the current attempt before cancel(), which can emit a terminal
  // event synchronously, asynchronously, or omit it altogether.
  _cancel() {
    if (!this._speech) return;
    this._endAttempt();
    speechSynthesis.cancel();
  }

  _endAttempt() {
    const speech = this._speech;
    this._speech = null;
    this._playbackRequest++;
    clearTimeout(this._chromeTimer);
    this._chromeTimer = null;
    speech?.abort();
  }

  _complete(completed, error) {
    this._endAttempt();
    if (error) this._finishRejecter(error);
    else this._finishResolver?.(completed);
    this._finishPromise = null;
    this._finishResolver = null;
    this._finishRejecter = null;
  }

  stop() {
    this._cancel();
    this._complete(false);
    return Promise.resolve();
  }

  finish() {
    this._cancel();
    this._complete(true);
  }

  async pause() {
    if (this.paused || !this._speech) return;
    this.paused = true;
    // Native speech on desktop Linux Edge can stay silent after resume().
    // Keep the chunk pending and cancel before the backend enters that state.
    if (isEdge() && /\bLinux\b/i.test(navigator.userAgent) && !isAndroid() &&
        this.utterance.voice?.localService !== false) {
      this.reload();
      return;
    }
    const request = ++this._playbackRequest;
    if (this._chromeTimer !== null) this._chromePausingBugFix();
    if (isFirefox() && isAndroid()) {
      const paused = this._waitForSpeechEvent(['pause', 'resume'], 100);
      speechSynthesis.pause();
      if (await paused === 'timeout' && request === this._playbackRequest) this.reload();
    } else {
      speechSynthesis.pause();
    }
  }

  async resume() {
    if (!this.paused || !this._finishPromise) return;
    this.paused = false;
    const request = ++this._playbackRequest;
    if (this._chromeTimer !== null) this._chromePausingBugFix();
    if (!this._speech) {
      this.play();
    } else if (isAndroid() && (isChrome() || isFirefox())) {
      const resumed = this._waitForSpeechEvent(['resume', 'pause'], 100);
      speechSynthesis.resume();
      if (await resumed === 'timeout' && request === this._playbackRequest) this.reload();
    } else {
      speechSynthesis.resume();
    }
  }

  setPlaybackRate(rate) {
    this.rate = rate;
    this.reload();
  }

  /** @param {SpeechSynthesisVoice} voice */
  setVoice(voice) {
    this.voice = voice;
    this.reload();
  }

  _waitForSpeechEvent(events, timeout) {
    const utterance = this.utterance;
    const signal = this._speech.signal;
    return new Promise(resolve => {
      const done = ({ type }) => {
        clearTimeout(timer);
        for (const event of events) utterance.removeEventListener(event, done);
        signal.removeEventListener('abort', done);
        resolve(type);
      };
      const timer = setTimeout(() => done({ type: 'timeout' }), timeout);
      for (const event of events) utterance.addEventListener(event, done);
      signal.addEventListener('abort', done);
    });
  }

  /**
   * Keep the existing Chrome workaround for remote voices that cut off after
   * 15 seconds. Scope each wait to the current utterance so a canceled sound
   * cannot pause or resume the next one.
   * https://bugs.chromium.org/p/chromium/issues/detail?id=679437
   */
  _chromePausingBugFix() {
    const speech = this._speech;
    if (!speech) return;
    const request = this._playbackRequest;
    clearTimeout(this._chromeTimer);
    this._chromeTimer = setTimeout(async () => {
      if (this.paused) {
        this.reload();
        return;
      }

      speechSynthesis.pause();
      await sleep(25);
      if (this._speech !== speech || this._playbackRequest !== request) return;
      speechSynthesis.resume();
      this._chromePausingBugFix();
    }, 14000);
  }
}
