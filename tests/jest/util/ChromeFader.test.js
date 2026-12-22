import { ChromeFader } from '@/src/util/ChromeFader.js';

/** @type {HTMLElement} */
let scrollEl;
/** @type {ChromeFader} */
let fader;

const isFaded = () => document.body.classList.contains('BRfaded');
const fadeProgress = () => document.body.style.getPropertyValue('--br-fade-progress');

/**
 * jsdom has no PointerEvent, so fake one from a MouseEvent
 * @param {EventTarget} target
 * @param {string} type
 * @param {object} [opts]
 * @param {'mouse' | 'touch'} [opts.pointerType]
 * @param {number} [opts.clientX]
 * @param {number} [opts.clientY]
 * @param {EventTarget | null} [opts.relatedTarget]
 */
function dispatchPointer(target, type, { pointerType = 'mouse', clientX = 0, clientY = 0, relatedTarget = null } = {}) {
  const ev = new MouseEvent(type, { bubbles: true, clientX, clientY, relatedTarget });
  Object.defineProperty(ev, 'pointerType', { value: pointerType });
  target.dispatchEvent(ev);
}

/** @param {EventTarget} target */
function click(target) {
  dispatchPointer(target, 'pointerdown');
  target.dispatchEvent(new MouseEvent('click', { bubbles: true }));
}

/** @param {number} scrollTop */
function scrollTo(scrollTop) {
  scrollEl.scrollTop = scrollTop;
  scrollEl.dispatchEvent(new Event('scroll'));
}

/** Attach, then let the inactivity timer hide the chrome */
function attachAndHide() {
  fader.attach();
  jest.advanceTimersByTime(2000);
  expect(isFaded()).toBe(true);
}

/** @param {string} className */
function addChild(parent, className) {
  const el = document.createElement('div');
  el.className = className;
  parent.append(el);
  return el;
}

beforeEach(() => {
  jest.useFakeTimers();
  document.body.innerHTML = '';
  document.body.className = '';
  document.body.style.removeProperty('--br-fade-progress');
  scrollEl = addChild(document.body, 'scroll');
  // jsdom does no layout, so scrollTop wouldn't otherwise stick
  let scrollTop = 0;
  Object.defineProperty(scrollEl, 'scrollTop', { get: () => scrollTop, set: (v) => { scrollTop = v; } });
  Object.defineProperty(scrollEl, 'scrollHeight', { value: 5000, writable: true });
  fader = new ChromeFader(scrollEl);
});

afterEach(() => {
  fader.detach();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('inactivity', () => {
  test('shows on attach, then hides after 2s without interaction', () => {
    fader.attach();
    expect(isFaded()).toBe(false);
    jest.advanceTimersByTime(1999);
    expect(isFaded()).toBe(false);
    jest.advanceTimersByTime(1);
    expect(isFaded()).toBe(true);
    expect(fader.isShowing).toBe(false);
  });

  test('scrolling up resets the hide timer', () => {
    scrollTo(500);
    fader.attach();
    jest.advanceTimersByTime(1500);
    scrollTo(450);
    jest.advanceTimersByTime(1500);
    expect(isFaded()).toBe(false);
    jest.advanceTimersByTime(500);
    expect(isFaded()).toBe(true);
  });

  test('scrolling down does not delay hiding', () => {
    fader.attach();
    jest.advanceTimersByTime(1500);
    scrollTo(300);
    jest.advanceTimersByTime(500);
    expect(isFaded()).toBe(true);
  });

  test('attaching twice does not double up listeners', () => {
    fader.attach();
    fader.attach();
    click(scrollEl);
    // Doubled click listeners would hide then immediately re-show
    expect(isFaded()).toBe(true);
  });
});

describe('scrolling while hidden', () => {
  beforeEach(() => {
    scrollTo(1000);
    attachAndHide();
  });

  test('zooming out, which moves the scroll position up, does not reveal the chrome', () => {
    scrollEl.scrollHeight = 4000;
    scrollTo(800);
    expect(isFaded()).toBe(true);
    expect(fadeProgress()).toBe('0');
    // A normal scroll at the new zoom still works
    scrollTo(720);
    expect(isFaded()).toBe(false);
  });

  test('scrolling up fades the chrome in gradually, fully showing after 80px', () => {
    scrollTo(960);
    expect(fadeProgress()).toBe('0.5');
    expect(fader.isShowing).toBe(false);
    scrollTo(920);
    expect(isFaded()).toBe(false);
    expect(fader.isShowing).toBe(true);
  });

  test('scrolling back down through a partial reveal hides immediately', () => {
    scrollTo(960);
    scrollTo(1000);
    expect(isFaded()).toBe(true);
    expect(fadeProgress()).toBe('0');
  });

  test('a partial reveal hides again on the inactivity timer', () => {
    scrollTo(960);
    jest.advanceTimersByTime(2000);
    expect(isFaded()).toBe(true);
    expect(fadeProgress()).toBe('0');
  });

  test('scrolling down further keeps it hidden', () => {
    scrollTo(1200);
    expect(isFaded()).toBe(true);
    expect(fadeProgress()).toBe('0');
  });
});

describe('clicks', () => {
  test('a click toggles the chrome', () => {
    fader.attach();
    click(scrollEl);
    expect(isFaded()).toBe(true);
    click(scrollEl);
    expect(isFaded()).toBe(false);
  });

  test('a click that shows the chrome keeps it showing until the next scroll', () => {
    attachAndHide();
    click(scrollEl);
    jest.advanceTimersByTime(10000);
    expect(isFaded()).toBe(false);

    scrollTo(10);
    expect(isFaded()).toBe(false);
    jest.advanceTimersByTime(2000);
    expect(isFaded()).toBe(true);
  });

  test('a click after a partial scroll reveal keeps the chrome showing', () => {
    attachAndHide();
    scrollTo(1000);
    scrollTo(960);
    click(scrollEl);
    jest.advanceTimersByTime(10000);
    expect(isFaded()).toBe(false);
  });

  test('clicking content (eg a 2up page) does not toggle the chrome', () => {
    fader.clickableContentSelector = '.page';
    const page = addChild(scrollEl, 'page');
    fader.attach();
    click(page);
    expect(isFaded()).toBe(false);

    jest.advanceTimersByTime(2000);
    click(page);
    expect(isFaded()).toBe(true);
  });

  test('clicking content hides the chrome when a click locked it showing', () => {
    fader.clickableContentSelector = '.page';
    const page = addChild(scrollEl, 'page');
    attachAndHide();
    click(scrollEl);
    expect(isFaded()).toBe(false);
    click(page);
    expect(isFaded()).toBe(true);
  });

  test('clicking to clear a text selection does not toggle the chrome', () => {
    fader.attach();
    const getSelection = jest.spyOn(window, 'getSelection');
    getSelection.mockReturnValue(/** @type {any} */ ({ toString: () => 'some text' }));
    dispatchPointer(scrollEl, 'pointerdown');
    // The click itself collapses the selection before the click event fires
    getSelection.mockReturnValue(/** @type {any} */ ({ toString: () => '' }));
    scrollEl.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(isFaded()).toBe(false);
  });
});

describe('mouse near an edge', () => {
  const center = () => ({ clientX: window.innerWidth / 2, clientY: window.innerHeight / 2 });

  test.each([
    ['top', () => ({ ...center(), clientY: 40 })],
    ['bottom', () => ({ ...center(), clientY: window.innerHeight - 40 })],
    ['left', () => ({ ...center(), clientX: 40 })],
  ])('the %s edge reveals the chrome', (_edge, getPos) => {
    attachAndHide();
    dispatchPointer(scrollEl, 'pointermove', getPos());
    expect(isFaded()).toBe(false);
    expect(fader.isShowing).toBe(true);
  });

  test('approaching an edge reveals the chrome gradually', () => {
    attachAndHide();
    dispatchPointer(scrollEl, 'pointermove', { ...center(), clientY: window.innerHeight - 115 });
    expect(fadeProgress()).toBe('0.5');
    expect(fader.isShowing).toBe(false);
  });

  test('the centre and right edge reveal nothing', () => {
    attachAndHide();
    dispatchPointer(scrollEl, 'pointermove', center());
    dispatchPointer(scrollEl, 'pointermove', { ...center(), clientX: window.innerWidth - 40 });
    expect(isFaded()).toBe(true);
    expect(fadeProgress()).toBe('0');
  });

  test('touches are ignored', () => {
    attachAndHide();
    dispatchPointer(scrollEl, 'pointermove', { ...center(), clientY: 40, pointerType: 'touch' });
    expect(isFaded()).toBe(true);
    expect(fadeProgress()).toBe('0');
  });
});

describe('leaving the book', () => {
  test('the pointer leaving shows the chrome until it comes back', () => {
    attachAndHide();
    dispatchPointer(scrollEl, 'pointerleave');
    expect(isFaded()).toBe(false);
    jest.advanceTimersByTime(10000);
    expect(isFaded()).toBe(false);

    dispatchPointer(scrollEl, 'pointerenter');
    jest.advanceTimersByTime(2000);
    expect(isFaded()).toBe(true);
  });

  test('a touch pointerleave is ignored', () => {
    attachAndHide();
    dispatchPointer(scrollEl, 'pointerleave', { pointerType: 'touch' });
    expect(isFaded()).toBe(true);
  });

  test('leaving onto an ignored element (eg the select menu) is ignored', () => {
    fader.ignorePointerLeaveOnSelector = '.menu';
    const menu = addChild(document.body, 'menu');
    attachAndHide();
    dispatchPointer(scrollEl, 'pointerleave', { relatedTarget: menu });
    expect(isFaded()).toBe(true);
  });

  test('a pointerdown outside the book shows the chrome and stops auto-hiding', () => {
    const outside = addChild(document.body, 'toolbar');
    attachAndHide();
    dispatchPointer(outside, 'pointerdown');
    expect(isFaded()).toBe(false);
    jest.advanceTimersByTime(10000);
    expect(isFaded()).toBe(false);
  });

  test('a pointerdown on an ignored element outside the book is ignored', () => {
    fader.ignorePointerLeaveOnSelector = '.menu';
    const menu = addChild(document.body, 'menu');
    attachAndHide();
    dispatchPointer(menu, 'pointerdown');
    expect(isFaded()).toBe(true);
  });

  describe('with the book in a shadow root', () => {
    /** @type {ShadowRoot} */
    let outerRoot;
    /** @type {ShadowRoot} */
    let innerRoot;

    /** @param {EventTarget} target */
    const pointerDown = (target) => target.dispatchEvent(
      new MouseEvent('pointerdown', { bubbles: true, composed: true }),
    );

    beforeEach(() => {
      outerRoot = addChild(document.body, 'outer-host').attachShadow({ mode: 'open' });
      innerRoot = addChild(outerRoot, 'inner-host').attachShadow({ mode: 'open' });
      innerRoot.append(scrollEl);
      attachAndHide();
    });

    test('a pointerdown on the book is not an outside one', () => {
      pointerDown(addChild(scrollEl, 'page'));
      expect(isFaded()).toBe(true);
    });

    test('a pointerdown beside the book shows the chrome', () => {
      pointerDown(addChild(innerRoot, 'toolbar'));
      expect(isFaded()).toBe(false);
    });

    test('a pointerdown on an ignored element outside the inner shadow root is ignored', () => {
      fader.ignorePointerLeaveOnSelector = '.menu';
      pointerDown(addChild(addChild(outerRoot, 'menu'), 'item'));
      expect(isFaded()).toBe(true);
    });
  });
});

describe('keyboard focus', () => {
  test('focus moving into the chrome by keyboard shows it', () => {
    const button = document.body.appendChild(document.createElement('button'));
    attachAndHide();
    jest.spyOn(button, 'matches').mockReturnValue(true);
    button.dispatchEvent(new FocusEvent('focusin', { bubbles: true, composed: true }));
    expect(isFaded()).toBe(false);
    jest.advanceTimersByTime(10000);
    expect(isFaded()).toBe(false);
  });

  test('Escape from the chrome moves focus to the book and hides the chrome', () => {
    const button = document.body.appendChild(document.createElement('button'));
    attachAndHide();
    jest.spyOn(button, 'matches').mockReturnValue(true);
    button.focus();
    button.dispatchEvent(new FocusEvent('focusin', { bubbles: true, composed: true }));
    expect(isFaded()).toBe(false);
    const fullscreenHandler = jest.fn();
    document.addEventListener('keyup', fullscreenHandler);
    button.dispatchEvent(new KeyboardEvent('keyup', { key: 'Escape', bubbles: true, composed: true }));
    document.removeEventListener('keyup', fullscreenHandler);
    expect(document.activeElement).toBe(scrollEl);
    expect(isFaded()).toBe(true);
    expect(fullscreenHandler).not.toHaveBeenCalled();
  });

  test('Escape with focus in the book is left alone', () => {
    fader.attach();
    const fullscreenHandler = jest.fn();
    document.addEventListener('keyup', fullscreenHandler);
    scrollEl.dispatchEvent(new KeyboardEvent('keyup', { key: 'Escape', bubbles: true, composed: true }));
    document.removeEventListener('keyup', fullscreenHandler);
    expect(fullscreenHandler).toHaveBeenCalled();
    expect(isFaded()).toBe(false);
  });

  test('clicking the book after focusing the chrome returns to auto-hiding', () => {
    const button = document.body.appendChild(document.createElement('button'));
    attachAndHide();
    jest.spyOn(button, 'matches').mockReturnValue(true);
    button.dispatchEvent(new FocusEvent('focusin', { bubbles: true, composed: true }));
    expect(isFaded()).toBe(false);
    click(scrollEl);
    jest.advanceTimersByTime(2000);
    expect(isFaded()).toBe(true);
  });

  test('focus not from the keyboard is ignored', () => {
    const button = document.body.appendChild(document.createElement('button'));
    attachAndHide();
    jest.spyOn(button, 'matches').mockReturnValue(false);
    button.dispatchEvent(new FocusEvent('focusin', { bubbles: true, composed: true }));
    expect(isFaded()).toBe(true);
  });

  test('focus inside the book is ignored', () => {
    const child = addChild(scrollEl, 'page');
    attachAndHide();
    jest.spyOn(child, 'matches').mockReturnValue(true);
    child.dispatchEvent(new FocusEvent('focusin', { bubbles: true, composed: true }));
    expect(isFaded()).toBe(true);
  });
});

describe('detach', () => {
  test('shows the chrome and clears the fade progress', () => {
    scrollTo(1000);
    attachAndHide();
    scrollTo(960);
    fader.detach();
    expect(isFaded()).toBe(false);
    expect(fadeProgress()).toBe('');
    expect(fader.isShowing).toBe(true);
  });

  test('a detached fader never hides the chrome again', () => {
    fader.attach();
    jest.advanceTimersByTime(1000);
    fader.detach();
    jest.advanceTimersByTime(10000);
    expect(isFaded()).toBe(false);

    click(scrollEl);
    scrollTo(500);
    dispatchPointer(scrollEl, 'pointermove', { clientX: 40, clientY: 40 });
    dispatchPointer(scrollEl, 'pointerleave');
    dispatchPointer(scrollEl, 'pointerenter');
    jest.advanceTimersByTime(10000);
    expect(isFaded()).toBe(false);
    expect(fadeProgress()).toBe('');
  });

  test('changeScrollElement moves the listeners to the new element', () => {
    const newEl = addChild(document.body, 'scroll2');
    fader.attach();
    fader.changeScrollElement(newEl);
    fader.attach();

    // Only a click: a pointerdown outside the new element would deactivate the fader
    scrollEl.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(isFaded()).toBe(false);
    click(newEl);
    expect(isFaded()).toBe(true);
  });
});

test('the fade state goes on the given state element instead of the body', () => {
  fader.detach();
  const stateEl = addChild(document.body, 'host');
  fader = new ChromeFader(scrollEl, stateEl);
  fader.attach();
  jest.advanceTimersByTime(2000);
  expect(stateEl.classList.contains('BRfaded')).toBe(true);
  expect(isFaded()).toBe(false);

  dispatchPointer(scrollEl, 'pointermove', { clientX: 400, clientY: 100 });
  expect(stateEl.style.getPropertyValue('--br-fade-progress')).not.toBe('');
  expect(fadeProgress()).toBe('');

  fader.detach();
  expect(stateEl.classList.contains('BRfaded')).toBe(false);
  expect(stateEl.style.getPropertyValue('--br-fade-progress')).toBe('');
});

test('changeStateElement moves the fade state to the new element', () => {
  const stateEl = addChild(document.body, 'host');
  attachAndHide();
  fader.changeStateElement(stateEl);
  expect(isFaded()).toBe(false);

  fader.attach();
  jest.advanceTimersByTime(2000);
  expect(stateEl.classList.contains('BRfaded')).toBe(true);
  expect(isFaded()).toBe(false);
});
