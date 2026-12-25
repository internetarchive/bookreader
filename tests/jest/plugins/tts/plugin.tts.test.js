import sinon from 'sinon';
import BookReader from '@/src/BookReader.js';
import { TtsPlugin } from '@/src/plugins/tts/plugin.tts.js';
import { eventTargetMixin } from '../../utils.js';

describe('scrollToChunk', () => {
  function makePlugin($found) {
    const plugin = Object.create(TtsPlugin.prototype);
    plugin.br = {
      constModeThumb: 3,
      mode: 2,
      $: sinon.stub().returns($found),
      scrollIntoView: sinon.spy(),
    };
    return plugin;
  }

  test('Looks up the highlight with br.$ and scrolls to it', () => {
    const rect = {};
    const plugin = makePlugin({ last: () => [rect] });
    plugin.scrollToChunk({ leafIndex: 4 });
    expect(plugin.br.$.calledWith('.pagediv4 .ttsHiliteLayer rect')).toBe(true);
    expect(plugin.br.scrollIntoView.calledOnce).toBe(true);
    expect(plugin.br.scrollIntoView.firstCall.args[0]).toBe(rect);
  });

  test('Does not scroll when the highlight is not rendered', () => {
    const plugin = makePlugin({ last: () => [] });
    plugin.scrollToChunk({ leafIndex: 4 });
    expect(plugin.br.scrollIntoView.called).toBe(false);
  });
});

describe('media session controls', () => {
  const USER_ACTION_EVENT = `BookReader:${BookReader.eventNames.userAction}`;

  /** @type {BookReader} */
  let br;
  /** @type {jest.Mock} */
  let listener;

  beforeEach(() => {
    window.speechSynthesis = {
      cancel: sinon.stub(),
      speak: sinon.stub(),
      pause: sinon.stub(),
      resume: sinon.stub(),
      getVoices: () => [],
      ...eventTargetMixin(),
    };
    document.body.innerHTML = '<div id="BookReader">';
    br = new BookReader({ data: [[{ width: 123, height: 123, uri: 'https://archive.org/image0.jpg', pageNum: '1' }]] });
    br.init();
    listener = jest.fn();
    window.addEventListener(USER_ACTION_EVENT, listener);
  });

  afterEach(() => {
    window.removeEventListener(USER_ACTION_EVENT, listener);
    delete window.speechSynthesis;
    jest.restoreAllMocks();
  });

  test('signal a user action', () => {
    br.plugins.tts.ttsEngine.events.trigger('mediaSessionAction');
    expect(listener).toHaveBeenCalledTimes(1);
  });

  test('signal once per press after BookReader re-inits', () => {
    // Without the throttle, a listener bound again on each init would fire repeatedly.
    jest.replaceProperty(BookReader, 'USER_ACTION_THROTTLE_MS', 0);
    br.init();
    br.init();
    br.plugins.tts.ttsEngine.events.trigger('mediaSessionAction');
    expect(listener).toHaveBeenCalledTimes(1);
  });

  test('share the throttle window with other user actions', () => {
    jest.spyOn(performance, 'now').mockReturnValue(10_000);
    br.refs.$brContainer[0].dispatchEvent(new Event('pointerdown', { bubbles: true }));
    br.plugins.tts.ttsEngine.events.trigger('mediaSessionAction');
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
