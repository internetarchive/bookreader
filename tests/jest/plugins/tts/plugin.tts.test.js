import sinon from 'sinon';
import BookReader from '@/src/BookReader.js';
import '@/src/plugins/tts/plugin.tts.js';
import { eventTargetMixin } from '../../utils.js';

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

describe('media session controls', () => {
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
