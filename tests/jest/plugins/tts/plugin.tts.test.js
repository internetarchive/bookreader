import sinon from 'sinon';
import BookReader from '@/src/BookReader.js';
import '@/src/plugins/tts/plugin.tts.js';
import { eventTargetMixin } from '../../utils.js';

describe('TtsPlugin', () => {
  /** @type {BookReader} */
  let br;

  beforeEach(() => {
    document.body.innerHTML = '<div id="BookReader"></div>';
    window.speechSynthesis = {
      cancel: sinon.stub(),
      speak: sinon.stub(),
      pause: sinon.stub(),
      resume: sinon.stub(),
      getVoices: () => [],
      ...eventTargetMixin(),
    };
    br = new BookReader({
      data: [[{ width: 100, height: 100, uri: 'https://archive.org/image0.jpg' }]],
      el: '#BookReader',
    });
    br.init();
  });

  afterEach(() => {
    sinon.restore();
    delete window.speechSynthesis;
  });

  test('displays error popup and does not start when no voices are available', () => {
    const showPopupSpy = sinon.spy(br, 'showProgressPopup');
    const engineStartStub = sinon.stub(br.plugins.tts.ttsEngine, 'start');

    br.plugins.tts.start();

    expect(showPopupSpy.calledOnce).toBe(true);
    expect(showPopupSpy.firstCall.args[0]).toMatch(/no.*voices/i);
    expect(typeof showPopupSpy.firstCall.args[1]).toBe('function');
    expect(engineStartStub.called).toBe(false);
    expect(br.refs.$BRReadAloudToolbar.hasClass('visible')).toBe(false);
  });

  test('starts TTS engine when a voice is available', () => {
    window.speechSynthesis.getVoices = () => [
      { default: true, lang: 'en-US', localService: true, name: 'Samantha', voiceURI: 'samantha' },
    ];
    const showPopupSpy = sinon.spy(br, 'showProgressPopup');
    const engineStartStub = sinon.stub(br.plugins.tts.ttsEngine, 'start');

    br.plugins.tts.start();

    expect(showPopupSpy.called).toBe(false);
    expect(engineStartStub.calledOnce).toBe(true);
    expect(br.refs.$BRReadAloudToolbar.hasClass('visible')).toBe(true);
  });
});
