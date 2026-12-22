import { html } from 'lit';
import { fixtureSync, fixtureCleanup, elementUpdated } from '@open-wc/testing-helpers';
import sinon from 'sinon';
import { SharedResizeObserver } from '@internetarchive/shared-resize-observer';
import { ModalManager } from '@internetarchive/modal-manager';
import { BookReader } from '@/src/ia-bookreader/ia-bookreader.js';

window.ResizeObserver = class ResizeObserver {
  observe = sinon.fake()
  unobserve = sinon.fake()
  disconnect = sinon.fake()
};
window.requestAnimationFrame = (cb) => setTimeout(cb, 0);

const item = (identifier = 'foo') => ({ metadata: { identifier, title: 'baz' } });
const bookOptions = { server: '', bookId: 'foo', subPrefix: '', bookPath: '', autoResize: false };
const tick = () => new Promise(res => setTimeout(res, 0));

/** @param {Partial<import('@/src/ia-bookreader/ia-bookreader.js').IaBookReader>} props */
const make = (props = {}) => {
  const el = fixtureSync(html`<ia-bookreader
    .item=${item()}
    .sharedObserver=${new SharedResizeObserver()}
    .modal=${new ModalManager()}
  ></ia-bookreader>`);
  return Object.assign(el, props);
};

beforeEach(() => {
  sinon.stub(BookReader.prototype, 'init').callsFake(function() { this.init.initComplete = true; });
  sinon.stub(BookReader.prototype, 'resize');
  window.archive_analytics = { send_event: sinon.fake(), send_event_no_sampling: sinon.fake() };
});

afterEach(() => {
  fixtureCleanup();
  document.body.innerHTML = '';
  sinon.restore();
});

describe('<ia-bookreader> builds BookReader itself', () => {
  test('builds and inits BookReader when bookReaderOptions is set', async () => {
    const el = make();
    const created = sinon.fake();
    const ready = sinon.fake();
    el.addEventListener('bookreader-created', created);
    el.addEventListener('bookreader-ready', ready);

    el.bookReaderOptions = bookOptions;
    const br = await el.ready;

    expect(br).toBeInstanceOf(BookReader);
    expect(el.bookreader).toBe(br);
    expect(br.shell).toBe(el);
    expect(BookReader.prototype.init.calledOnce).toBe(true);
    expect(created.calledOnce).toBe(true);
    expect(ready.calledOnce).toBe(true);
    expect(created.firstCall.args[0].bubbles).toBe(true);
    expect(created.firstCall.args[0].composed).toBe(true);
  });

  test('mounts BookReader in the consumer\'s slot="main" element when there is one', async () => {
    const el = make();
    const mount = document.createElement('div');
    mount.slot = 'main';
    el.append(mount);
    el.bookReaderOptions = bookOptions;
    const br = await el.ready;
    expect(br.options.el).toBe(mount);
    expect(el.querySelectorAll('[slot="main"]').length).toBe(1);
  });

  test('adds a slot="main" mount when there is none', async () => {
    const el = make();
    el.bookReaderOptions = bookOptions;
    const br = await el.ready;
    expect(br.options.el).toBe(el.querySelector(':scope > [slot="main"]'));
  });

  test('awaits plugin loaders before building', async () => {
    const el = make();
    let loaded = false;
    el.plugins = [async () => { await tick(); loaded = true; }];
    const created = sinon.fake(() => expect(loaded).toBe(true));
    el.addEventListener('bookreader-created', created);
    el.bookReaderOptions = bookOptions;
    await el.ready;
    expect(created.calledOnce).toBe(true);
  });

  test('deferInit holds init() until startReading()', async () => {
    const el = make({ deferInit: true });
    el.bookReaderOptions = bookOptions;
    await new Promise(res => el.addEventListener('bookreader-created', res, { once: true }));
    await tick();
    expect(BookReader.prototype.init.called).toBe(false);

    const br = await el.startReading();
    expect(BookReader.prototype.init.calledOnce).toBe(true);
    expect(await el.ready).toBe(br);
    await el.startReading();
    expect(BookReader.prototype.init.calledOnce).toBe(true);
  });

  test('a new identifier destroys the old BookReader and builds another', async () => {
    const el = make();
    const destroy = sinon.spy(BookReader.prototype, 'destroy');
    el.bookReaderOptions = bookOptions;
    const first = await el.ready;

    el.item = item('bar');
    await elementUpdated(el);
    const second = await el.ready;

    expect(destroy.calledOnce).toBe(true);
    expect(destroy.firstCall.thisValue).toBe(first);
    expect(second).not.toBe(first);
    expect(el.bookreader).toBe(second);
  });

  test('a build that is superseded while loading plugins is dropped', async () => {
    const el = make();
    el.plugins = [() => tick()];
    const created = sinon.fake();
    el.addEventListener('bookreader-created', created);
    el.bookReaderOptions = bookOptions;
    await elementUpdated(el);
    el.bookReaderOptions = { ...bookOptions, bookId: 'second' };
    await el.ready;
    await tick();
    expect(created.calledOnce).toBe(true);
    expect(el.bookreader.options.bookId).toBe('second');
  });

  test('destroys BookReader and fires bookreader-destroyed when removed', async () => {
    const el = make();
    el.bookReaderOptions = bookOptions;
    await el.ready;
    const destroy = sinon.spy(BookReader.prototype, 'destroy');
    const destroyed = sinon.fake();
    el.addEventListener('bookreader-destroyed', destroyed);
    el.remove();
    expect(destroy.calledOnce).toBe(true);
    expect(destroyed.calledOnce).toBe(true);
  });

  test('fires bookreader-error when construction throws', async () => {
    const el = make();
    el.plugins = [async () => { throw new Error('nope'); }];
    const error = sinon.fake();
    el.addEventListener('bookreader-error', error);
    el.bookReaderOptions = bookOptions;
    await tick(); await tick();
    expect(error.calledOnce).toBe(true);
    expect(error.firstCall.args[0].detail.error.message).toBe('nope');
  });

  test('ignores BookReader events from other BookReaders', async () => {
    const el = make();
    el.bookReaderOptions = bookOptions;
    const own = await el.ready;
    const other = { resize: sinon.fake() };
    window.dispatchEvent(new CustomEvent('BookReader:PostInit', { detail: { props: other } }));
    expect(el.bookreader).toBe(own);
  });

  test('without bookReaderOptions it still takes over the PostInit of a BookReader it did not build', async () => {
    const el = make();
    await el.updateComplete;
    const other = { resize: sinon.fake(), options: {}, refs: {}, initShell(shell) { this.shell = shell; } };
    window.dispatchEvent(new CustomEvent('BookReader:PostInit', { detail: { props: other } }));
    expect(el.bookreader).toBe(other);
    expect(other.shell).toBe(el);
  });

  test('stops listening to the window when removed', async () => {
    const el = make();
    await el.updateComplete;
    el.remove();
    const other = { resize: sinon.fake(), options: {}, refs: {} };
    window.dispatchEvent(new CustomEvent('BookReader:PostInit', { detail: { props: other } }));
    expect(el.bookreader).toBeUndefined();
  });

  test('builds once when the item arrives after the options', async () => {
    const el = make({ item: undefined });
    const created = sinon.fake();
    el.addEventListener('bookreader-created', created);
    el.bookReaderOptions = bookOptions;
    await el.ready;
    el.item = item('late');
    await elementUpdated(el);
    await tick();
    expect(created.calledOnce).toBe(true);
  });

  test('builds again when the element is moved in the DOM', async () => {
    const el = make();
    el.bookReaderOptions = bookOptions;
    const first = await el.ready;
    const parent = el.parentElement;
    el.remove();
    parent.append(el);
    const second = await el.ready;
    expect(second).not.toBe(first);
    expect(el.bookreader).toBe(second);
  });

  test('startReading reports an init failure', async () => {
    const el = make({ deferInit: true });
    el.bookReaderOptions = bookOptions;
    await new Promise(res => el.addEventListener('bookreader-created', res, { once: true }));
    BookReader.prototype.init.callsFake(() => { throw new Error('bad init'); });
    const error = sinon.fake();
    el.addEventListener('bookreader-error', error);
    await expect(el.startReading()).resolves.toBeUndefined();
    await expect(el.ready).rejects.toThrow('bad init');
    expect(error.calledOnce).toBe(true);
  });

  test('building again after a failure gives a fresh ready promise', async () => {
    const el = make();
    el.plugins = [async () => { throw new Error('nope'); }];
    el.bookReaderOptions = bookOptions;
    await expect(el.ready).rejects.toThrow('nope');
    el.plugins = [];
    el.bookReaderOptions = { ...bookOptions };
    await elementUpdated(el);
    await expect(el.ready).resolves.toBeInstanceOf(BookReader);
  });

  test('still takes download types from BRJSIA:PostInit', async () => {
    const el = make();
    el.bookReaderOptions = bookOptions;
    await el.ready;
    window.dispatchEvent(new CustomEvent('BRJSIA:PostInit', { detail: { isRestricted: true, downloadURLs: [['pdf', 'x']] } }));
    expect(el.bookIsRestricted).toBe(true);
    expect(el.downloadableTypes).toEqual([['pdf', 'x']]);
  });

  test('rebuilds on an identifier change even when the item arrived after the options', async () => {
    const el = make({ item: undefined });
    el.bookReaderOptions = bookOptions;
    await el.ready;
    el.item = item('a');
    await elementUpdated(el);
    el.item = item('b');
    await elementUpdated(el);
    await tick();
    expect(BookReader.prototype.init.callCount).toBe(2);
  });

  test('a retried startReading after a failure resolves a fresh ready', async () => {
    const el = make({ deferInit: true });
    el.bookReaderOptions = bookOptions;
    await new Promise(res => el.addEventListener('bookreader-created', res, { once: true }));
    BookReader.prototype.init.onFirstCall().throws(new Error('bad init'));
    BookReader.prototype.init.callsFake(function() { this.init.initComplete = true; });
    await el.startReading();
    await expect(el.ready).rejects.toThrow('bad init');
    await el.startReading();
    await expect(el.ready).resolves.toBeInstanceOf(BookReader);
    expect(BookReader.prototype.init.callCount).toBe(2);
  });

  test('builds the class a plugin put on window.BookReader', async () => {
    const Original = window.BookReader;
    class PluginBookReader extends BookReader {}
    const el = make({ plugins: [async () => { window.BookReader = PluginBookReader; }] });
    try {
      el.bookReaderOptions = bookOptions;
      expect(await el.ready).toBeInstanceOf(PluginBookReader);
    } finally {
      window.BookReader = Original;
    }
  });

  test('drops the old book\'s side menus when it rebuilds', async () => {
    const el = make();
    el.bookReaderOptions = bookOptions;
    await el.ready;
    el.menuProviders.chapters = { id: 'chapters' };
    el.addMenuShortcut('chapters');

    el.item = item('b');
    await elementUpdated(el);
    await el.ready;

    expect(el.menuProviders.chapters).toBeUndefined();
    expect(el.menuShortcuts.map(m => m.id)).not.toContain('chapters');
  });
});
