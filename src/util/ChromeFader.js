// @ts-check

/**
 * Hides the BookReader chrome when the user is not using it; eg when
 * they are scrolling down through the book, and haven't touched anything in a while.
 */
export class ChromeFader {
    /**
     * @type {string | null}
     * Selector for clickable elements of the content. Clicking won't
     * trigger showing the chrome to stay immersive, but clicking will
     * *hide* the chrome if it is locked into showing -- basically
     * clicking on these is considered "entering" the content
     */
    clickableContentSelector = null;

    /**
     * @type {string | null}
     * If the pointer leaves the container onto elements matching this CSS selector, it
     * will not trigger showing the chrome
     */
    ignorePointerLeaveOnSelector = null;

    /** Whether the chrome is currently visible */
    isShowing = true;

    /**
     * If chrome was shown via an explicit click/tap, it should stay shown
     * until the user taps or scrolls again, instead of auto-hiding on the
     * usual inactivity timer.
     */
    _lockedShowing = false;

    /**
     * @type {HTMLElement}
     * The element we will be monitoring for the scroll-triggered showing/hiding
     */
    _scrollElement;

    /**
     * @type {HTMLElement}
     * Gets the `BRfaded` class and `--br-fade-progress` variable; the chrome's
     * styles must be able to select it as an ancestor
     */
    stateElement;

    /** @type {ReturnType<typeof setTimeout> | null} */
    _hideTimeout = null;

    /** Pixels of scroll needed to go from fully hidden↔shown */
    _scrollShowDistance = 80;
    _lastScrollTop = 0;
    _lastScrollHeight = 0;
    /** Current scroll-driven reveal progress, from 0 (hidden) to 1 (shown) */
    _scrollFadeProgress = 0;

    /**
     * Whether there was a text selection when the pointer went down. A plain click
     * collapses any selection on pointerdown, before the click event fires, so by
     * click time `getSelection()` alone can no longer tell us the user was clicking
     * to clear a selection rather than to toggle the chrome.
     */
    _hadSelectionOnPointerDown = false;

    /** @type {(...args: any[]) => void} */
    log = () => {};

    /**
     * @param {HTMLElement} scrollElement
     * @param {HTMLElement} [stateElement]
     */
    constructor(scrollElement, stateElement = document.body) {
      this._scrollElement = scrollElement;
      this.stateElement = stateElement;
      this.isShowing = !stateElement.classList.contains('BRfaded');
      if (new URLSearchParams(location.search).get('debug') === 'true') {
        this.log = console.log.bind(console);
      }
    }

    attach() {
      this.log('ScrollFader attach');
      this.modeAwake();
    }

    detach() {
      this.log('ScrollFader detach');
      this._scrollElement.removeEventListener('pointerleave', this._handlePointerLeave);
      document.removeEventListener('pointerdown', this._handleOutsidePointerDown, { capture: true });
      document.removeEventListener('focusin', this._handleFocusIn);
      document.removeEventListener('keyup', this._handleChromeKeyUp, { capture: true });
      this._scrollElement.removeEventListener('pointermove', this._handlePointerMove);
      this._scrollElement.removeEventListener('pointerdown', this._handlePointerDown);
      this._scrollElement.removeEventListener('scroll', this._handleScroll);
      this._scrollElement.removeEventListener('click', this._handleClick);
      this._scrollElement.removeEventListener('pointerenter', this.modeAwake);
      this._scrollElement.removeEventListener('pointerdown', this.modeAwake);

      if (this._hideTimeout) {
        clearTimeout(this._hideTimeout);
        this._hideTimeout = null;
      }

      this.stateElement.classList.remove('BRfaded');
      this.stateElement.style.removeProperty('--br-fade-progress');
      this.isShowing = true;
    }

    /** @param {HTMLElement} el */
    changeScrollElement(el) {
      this.detach();
      this._scrollElement = el;
    }

    /** @param {HTMLElement} el */
    changeStateElement(el) {
      this.detach();
      this.stateElement = el;
    }

    /**
     * In this mode, the events are monitored and the UI is auto-hidden when not
     * interacted with.
     *
     * We transition to modeInactive when the user leaves the scrollElement -- in
     * this case, leave BookReader, or starts interacting with the chrome itself.
     */
    modeAwake = () => {
      this.log('ScrollFader modeAwake', this._scrollElement);
      this.detach();
      this._lastScrollTop = this._scrollElement.scrollTop;
      this._lastScrollHeight = this._scrollElement.scrollHeight;
      this.keepShowing('modeAwake');
      this._scrollElement.addEventListener('pointerleave', this._handlePointerLeave);
      document.addEventListener('pointerdown', this._handleOutsidePointerDown, { capture: true, passive: true });
      document.addEventListener('focusin', this._handleFocusIn);
      document.addEventListener('keyup', this._handleChromeKeyUp, { capture: true });
      this._scrollElement.addEventListener('pointermove', this._handlePointerMove, { passive: true });
      this._scrollElement.addEventListener('pointerdown', this._handlePointerDown, { passive: true });
      this._scrollElement.addEventListener('scroll', this._handleScroll, { passive: true });
      this._scrollElement.addEventListener('click', this._handleClick, { passive: true });
    }

    modeInactive = () => {
      this.log('ScrollFader modeInactive');
      this.detach();
      this.show('modeInactive');
      this._scrollElement.addEventListener('pointerenter', this.modeAwake, { once: true });
      // Eg after focus moved into the chrome while the pointer stayed over the book
      this._scrollElement.addEventListener('pointerdown', this.modeAwake, { once: true });
      document.addEventListener('keyup', this._handleChromeKeyUp, { capture: true });
    }

    /** @param {PointerEvent} ev */
    _handlePointerLeave = (ev) => {
      if (ev.pointerType === 'touch') return;
      if (this.ignorePointerLeaveOnSelector && /** @type {Element} */ (ev.relatedTarget)?.closest(this.ignorePointerLeaveOnSelector)) return;
      this.log('ScrollFader pointerleave');
      this.modeInactive();
    }

    /** @param {PointerEvent} ev */
    _handleOutsidePointerDown = (ev) => {
      // ev.target is retargeted to the outermost shadow host here, so check the whole path
      const path = ev.composedPath();
      if (path.includes(this._scrollElement)) return;
      const ignored = this.ignorePointerLeaveOnSelector;
      if (ignored && path.some(el => /** @type {Element} */ (el).matches?.(ignored))) return;
      this.log('ScrollFader outside pointerdown');
      this.modeInactive();
    }

    /**
     * Keyboard focus moving into the chrome shows it, since CSS `:focus-visible`
     * can't see focus inside shadow DOM (eg the lending bar's buttons).
     * @param {FocusEvent} ev
     */
    _handleFocusIn = (ev) => {
      const target = /** @type {Element} */ (ev.composedPath()[0]);
      if (this._scrollElement.contains(target) || !target.matches?.(':focus-visible')) return;
      this.log('ScrollFader focusin');
      this.modeInactive();
    }

    /**
     * Escape while the chrome is showing and has focus moves focus to the book and
     * hides the chrome. Stopped here so it doesn't also reach BookReader's
     * Escape-to-exit-fullscreen handler.
     * @param {KeyboardEvent} ev
     */
    _handleChromeKeyUp = (ev) => {
      if (ev.key !== 'Escape' || ev.defaultPrevented || !this.isShowing) return;
      const target = /** @type {Element} */ (ev.composedPath()[0]);
      if (target === document.body || this._scrollElement.contains(target)) return;
      ev.stopPropagation();
      if (!this._scrollElement.hasAttribute('tabindex')) this._scrollElement.tabIndex = -1;
      this._scrollElement.focus({ preventScroll: true });
      this.modeAwake();
      this.hide('escape');
    }

    /** @param {PointerEvent} ev */
    _handlePointerMove = (ev) => {
      if (ev.pointerType === 'touch') return;

      // Approaching an edge with chrome (toolbar, sidebar, header) progressively reveals it
      const edgeProgress = Math.max(
        ...[window.innerHeight - ev.clientY, ev.clientX, ev.clientY]
          .map(dist => dist <= 150 ? Math.min(1, (150 - dist) / 70) : 0),
      );
      if (edgeProgress > 0) {
        this.stateElement.style.setProperty('--br-fade-progress', String(edgeProgress));
        if (edgeProgress >= 1) this.keepShowing('pointermove-edge');
        return;
      }
    };

    _handlePointerDown = () => {
      this._hadSelectionOnPointerDown = !!window.getSelection()?.toString();
    };

    _handleScroll = () => {
      const st = this._scrollElement.scrollTop;
      const delta = this._lastScrollTop - st; // positive: scrolled up, negative: scrolled down
      this._lastScrollTop = st;
      // Zooming (eg pinching) also moves the scroll position, but isn't the user scrolling.
      // Only zooming changes the scrollable height.
      const { scrollHeight } = this._scrollElement;
      if (scrollHeight !== this._lastScrollHeight) {
        this._lastScrollHeight = scrollHeight;
        return;
      }

      if (this.isShowing) {
        if (this._lockedShowing) {
          // Scroll unlocks it, reverting to normal auto-hide, without hiding immediately.
          if (delta !== 0) {
            this._lockedShowing = false;
            this.keepShowing('scroll');
          }
          return;
        }
        // Already fully shown; a scroll-up just resets the hide timer, same as before.
        if (delta > 0) this.keepShowing('scroll');
        return;
      }

      if (delta === 0) return;

      this._scrollFadeProgress = Math.min(1, Math.max(0, this._scrollFadeProgress + delta / this._scrollShowDistance));

      if (this._scrollFadeProgress >= 1) {
        this.keepShowing('scroll');
      } else if (this._scrollFadeProgress <= 0) {
        // Scrolled back down through the whole reveal distance -- hide immediately.
        this.hide('scroll');
      } else {
        this.stateElement.style.setProperty('--br-fade-progress', String(this._scrollFadeProgress));
        // Left mid-reveal; if nothing else happens, hide on the same timer as a normal hide.
        this._scheduleHide('scroll');
      }
    }

    /** @param {MouseEvent} ev */
    _handleClick = (ev) => {
      const hadSelection = this._hadSelectionOnPointerDown;
      this._hadSelectionOnPointerDown = false;
      if (hadSelection || window.getSelection()?.toString()) return; // don't toggle when (clearing a) selection
      if (
        !this._lockedShowing &&
        this.clickableContentSelector &&
        ev.target.closest(this.clickableContentSelector)
      ) return;

      if (this.isShowing) {
        this.hide('click');
      } else {
        this._lockedShowing = true;
        this.keepShowing('click');
      }
    };

    /**
     * @param {string} source debug source of the event that triggered this
     */
    keepShowing = (source) => {
      this.log('Show UI ...', source);
      if (!this.isShowing) this.show(source);
      this._scrollFadeProgress = 1;
      if (this._lockedShowing) {
        // Eg a hide scheduled by a partial scroll reveal
        if (this._hideTimeout) clearTimeout(this._hideTimeout);
        this._hideTimeout = null;
        return;
      }
      this._scheduleHide(source);
    };

    /**
     * (Re)schedules a hide() after the standard delay, unless something else happens first.
     * @param {string} source debug source of the event that triggered this
     */
    _scheduleHide = (source) => {
      if (this._hideTimeout) clearTimeout(this._hideTimeout);
      this._hideTimeout = setTimeout(() => {
        this._hideTimeout = null;
        this.hide(source);
      }, 2000);
    };

    /**
     * @param {string} source debug source of the event that triggered this
     */
    show = (source) => {
      this.log('Show UI ...', source);
      this.isShowing = true;
      this.stateElement.classList.remove('BRfaded');
    };

    /**
     * @param {string} source debug source of the event that triggered this
     */
    hide = (source) => {
      this.log('Hide UI ...', source);
      this.isShowing = false;
      this._scrollFadeProgress = 0;
      this._lockedShowing = false;
      this._lastScrollTop = this._scrollElement.scrollTop;
      this._lastScrollHeight = this._scrollElement.scrollHeight;
      if (this._hideTimeout) {
        clearTimeout(this._hideTimeout);
        this._hideTimeout = null;
      }
      this.stateElement.style.setProperty('--br-fade-progress', '0');
      this.stateElement.classList.add('BRfaded');
    };
}
