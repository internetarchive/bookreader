import BookReader from '@/src/BookReader.js';

/** @type {BookReader} */
let br;

const newBookReader = () => new BookReader({ data: [
  [{ width: 123, height: 123, uri: 'https://archive.org/image0.jpg', pageNum: '1' }],
  [{ width: 123, height: 123, uri: 'https://archive.org/image1.jpg', pageNum: '2' }],
] });

const hasClass = (name) => document.body.classList.contains(name);
const pressKey = (key, keyCode) => {
  document.dispatchEvent(new KeyboardEvent('keydown', { key }));
  document.dispatchEvent(new KeyboardEvent('keyup', { key, keyCode }));
};

beforeEach(() => {
  document.body.innerHTML = '<div id="BookReader">';
  document.body.className = '';
  br = newBookReader();
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

test('removes the window and document listeners, including after a second init()', () => {
  br.init();
  br.init();
  br.hasKeyFocus = true;
  const next = jest.spyOn(br, 'next').mockImplementation(() => {});
  const resize = jest.spyOn(br, 'resize').mockImplementation(() => {});

  br.destroy();
  pressKey('ArrowRight');
  window.dispatchEvent(new Event('resize'));
  window.dispatchEvent(new Event('orientationchange'));

  expect(next).not.toHaveBeenCalled();
  expect(resize).not.toHaveBeenCalled();
});

test('leaves no chrome auto-hiding state behind when destroyed in fullscreen', async () => {
  // jsdom has neither, and auto-hiding needs both
  window.CSS = { supports: () => true };
  window.matchMedia = () => ({ matches: false });
  br.init();
  await br.enterFullscreen();
  jest.useFakeTimers();
  br.fader.hide('test');
  expect(hasClass('BRautoHidingChrome')).toBe(true);
  expect(hasClass('BRfaded')).toBe(true);
  const toggleFullscreen = jest.spyOn(br, 'toggleFullscreen');
  const removeListener = jest.spyOn(document, 'removeEventListener');

  br.destroy();

  expect(hasClass('BRautoHidingChrome')).toBe(false);
  expect(hasClass('BRfaded')).toBe(false);
  expect(hasClass('BRfullscreenActive')).toBe(false);
  expect(removeListener).toHaveBeenCalledWith('pointerdown', br.fader._handleOutsidePointerDown, { capture: true });
  pressKey('Escape', 27);
  expect(toggleFullscreen).not.toHaveBeenCalled();
});

test('leaves no Escape handler behind after entering fullscreen twice', async () => {
  br.init();
  await br.enterFullscreen();
  await br.enterFullscreen();
  const toggleFullscreen = jest.spyOn(br, 'toggleFullscreen');

  br.destroy();
  pressKey('Escape', 27);

  expect(toggleFullscreen).not.toHaveBeenCalled();
});

test('stops signalling user actions from the shell', () => {
  br.init();
  const shell = document.body.appendChild(document.createElement('div'));
  br.initShell(shell);
  const signal = jest.spyOn(br, '_signalUserAction');

  br.destroy();
  shell.dispatchEvent(new Event('pointerdown', { bubbles: true }));

  expect(signal).not.toHaveBeenCalled();
});

test('unbinds handlers added with on()', () => {
  const handler = jest.fn();
  br.init();
  br.on('fragmentChange', handler);

  br.destroy();
  br.trigger('fragmentChange');

  expect(handler).not.toHaveBeenCalled();
});

test("stops the URL plugin's polling", () => {
  br.init();
  br.locationPollId = 11;
  br.urlPlugin = { urlLocationPollId: 12 };
  const clear = jest.spyOn(window, 'clearInterval');

  br.destroy();

  expect(clear).toHaveBeenCalledWith(11);
  expect(clear).toHaveBeenCalledWith(12);
});

test('empties its container', () => {
  br.init();
  br.destroy();
  expect(br.refs.$br.children().length).toBe(0);
});

test('can be called on a BookReader that was never started', () => {
  expect(() => br.destroy()).not.toThrow();
});
