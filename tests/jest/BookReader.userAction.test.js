import BookReader from '@/src/BookReader.js';

/** @type {BookReader} */
let br;

beforeEach(() => {
  document.body.innerHTML = '<div id="BookReader">';
  br = new BookReader({ data: [
    [{ width: 123, height: 123, uri: 'https://archive.org/image0.jpg', pageNum: '1' }],
    [{ width: 123, height: 123, uri: 'https://archive.org/image1.jpg', pageNum: '2' }],
  ] });
  br.init();
});

const USER_ACTION_EVENT = `BookReader:${BookReader.eventNames.userAction}`;
/** @type {jest.Mock[]} */
let listeners = [];

afterEach(() => {
  for (const listener of listeners) window.removeEventListener(USER_ACTION_EVENT, listener);
  listeners = [];
  jest.restoreAllMocks();
});

/** @returns {jest.Mock} */
function listenForUserAction() {
  const listener = jest.fn();
  window.addEventListener(USER_ACTION_EVENT, listener);
  listeners.push(listener);
  return listener;
}

test('clicking anywhere in the BookReader signals a user action', () => {
  const listener = listenForUserAction();
  br.refs.$brContainer[0].dispatchEvent(new Event('pointerdown', { bubbles: true }));
  expect(listener).toHaveBeenCalled();
});

test('typing anywhere in the BookReader signals a user action', () => {
  const listener = listenForUserAction();
  br.refs.$brContainer[0].dispatchEvent(new KeyboardEvent('keydown', { bubbles: true }));
  expect(listener).toHaveBeenCalled();
});

test('a click alone signals a user action, as some assistive tech sends', () => {
  const listener = listenForUserAction();
  br.refs.$brContainer[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
  expect(listener).toHaveBeenCalled();
});

test('signals a user action even when a control stops propagation', () => {
  const $button = br.refs.$br.find('nav.BRcontrols button').first();
  expect($button.length).toBe(1);
  $button.on('pointerdown', (ev) => ev.stopPropagation());

  const listener = listenForUserAction();
  $button[0].dispatchEvent(new Event('pointerdown', { bubbles: true }));
  expect(listener).toHaveBeenCalled();
});

test('does not signal a user action for events outside the BookReader', () => {
  const listener = listenForUserAction();
  document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
  expect(listener).not.toHaveBeenCalled();
});

describe('when a shell wraps the BookReader', () => {
  /** @type {HTMLElement} */
  let shell;

  beforeEach(() => {
    shell = document.createElement('div');
    br.refs.$br[0].replaceWith(shell);
    shell.appendChild(br.refs.$br[0]);
    br.initShell(shell);
  });

  test('signals a user action for UI outside the BookReader element', () => {
    const sibling = shell.appendChild(document.createElement('nav'));
    const listener = listenForUserAction();
    sibling.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(listener).toHaveBeenCalled();
  });

  test('signals a user action exactly once for UI inside the BookReader', () => {
    // Without the throttle, a listener left bound on both elements would fire twice.
    jest.replaceProperty(BookReader, 'USER_ACTION_THROTTLE_MS', 0);
    const listener = listenForUserAction();
    br.refs.$brContainer[0].dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(listener).toHaveBeenCalledTimes(1);
  });

  test('does not signal a user action for UI the shell says is not the book', () => {
    shell.isBookUiEvent = () => false;
    const listener = listenForUserAction();
    shell.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(listener).not.toHaveBeenCalled();
  });

  test('UI that is not the book does not use up the throttle window', () => {
    jest.spyOn(performance, 'now').mockReturnValue(10_000);
    shell.isBookUiEvent = jest.fn().mockReturnValueOnce(false).mockReturnValue(true);
    const listener = listenForUserAction();
    shell.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    shell.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe('throttling', () => {
  test('signals at most once per throttle window', () => {
    const now = jest.spyOn(performance, 'now').mockReturnValue(10_000);
    const listener = listenForUserAction();
    const keydown = () => br.refs.$brContainer[0].dispatchEvent(new KeyboardEvent('keydown', { bubbles: true }));

    keydown();
    keydown();
    expect(listener).toHaveBeenCalledTimes(1);

    now.mockReturnValue(10_000 + BookReader.USER_ACTION_THROTTLE_MS);
    keydown();
    expect(listener).toHaveBeenCalledTimes(2);
  });

  test('the page change a click causes adds no second signal', () => {
    jest.spyOn(performance, 'now').mockReturnValue(10_000);
    const listener = listenForUserAction();
    br.refs.$brContainer[0].dispatchEvent(new Event('pointerdown', { bubbles: true }));
    br.updateFirstIndex(br.firstIndex + 1);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  test('page changes are throttled among themselves', () => {
    jest.spyOn(performance, 'now').mockReturnValue(10_000);
    const listener = listenForUserAction();
    br.updateFirstIndex(br.firstIndex + 1);
    br.updateFirstIndex(br.firstIndex - 1);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  test('a page change BookReader makes on its own does not swallow the next click', () => {
    // e.g. the jump to a deep-linked page just after init
    jest.spyOn(performance, 'now').mockReturnValue(10_000);
    const listener = listenForUserAction();
    br.updateFirstIndex(br.firstIndex + 1);
    br.refs.$brContainer[0].dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(listener).toHaveBeenCalledTimes(2);
  });

  test('signals during init do not use up the window', () => {
    jest.spyOn(performance, 'now').mockReturnValue(10_000);
    const listener = listenForUserAction();
    br.init.initComplete = false;
    br.updateFirstIndex(br.firstIndex + 1);
    br.init.initComplete = true;
    br.updateFirstIndex(br.firstIndex - 1);
    expect(listener).toHaveBeenCalledTimes(2);
  });
});
