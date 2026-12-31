import sinon from 'sinon';
import WebTTSEngine, { WebTTSSound } from '@/src/plugins/tts/WebTTSEngine.js';
import AbstractTTSEngine from '@/src/plugins/tts/AbstractTTSEngine.js';
import { afterEventLoop, eventTargetMixin } from '../../utils.js';

beforeEach(() => {
  window.speechSynthesis = {
    cancel: sinon.stub(),
    speak: sinon.stub(),
    pause: sinon.stub(),
    resume: sinon.stub(),

    ...eventTargetMixin(),
  };
  window.SpeechSynthesisUtterance = function (text) {
    this.text = text;
    Object.assign(this, eventTargetMixin());
  };
  // mockSomeConstantValueGetter.mockReturnValue(false);
});

afterEach(() => {
  delete window.speechSynthesis;
  delete window.SpeechSynthesisUtterance;
  // mockSomeConstantValueGetter.mockReset();
});

describe('WebTTSEngine', () => {
  test('isGoodVoice excludes known macOS joke voices', () => {
    const voices = [
      { voiceURI: 'com.apple.speech.synthesis.voice.BadNews', name: 'Bad News' },
      { voiceURI: 'com.apple.speech.synthesis.voice.Alex', name: 'Alex' },
      { voiceURI: 'com.apple.eloquence.Eddy', name: 'Eddy' },
      { voiceURI: 'com.apple.voice.super-compact.en-US.Samantha', name: 'Samantha (SC)' },
      { voiceURI: 'com.apple.voice.compact.en-US.Samantha', name: 'Samantha' },
      { voiceURI: 'urn:moz-tts:sapi:David', name: 'David' },
      { name: 'No URI Voice' },
    ];

    const filteredVoices = voices.filter(WebTTSEngine.isGoodVoice);

    expect(filteredVoices).toEqual([
      { voiceURI: 'com.apple.speech.synthesis.voice.Alex', name: 'Alex' },
      { voiceURI: 'com.apple.voice.super-compact.en-US.Samantha', name: 'Samantha (SC)' },
      { voiceURI: 'com.apple.voice.compact.en-US.Samantha', name: 'Samantha' },
      { voiceURI: 'urn:moz-tts:sapi:David', name: 'David' },
    ]);
  });

  test('getVoices should include default voice when no actual default', () => {
    // iOS devices set all the voices to default -_-
    speechSynthesis.getVoices = () => [
      {
        default: true,
        lang: "ar-001",
        localService: true,
        name: "Majed",
        voiceURI: "com.apple.voice.compact.ar-001.Maged",
      },
      {
        default: true,
        lang: "bg-BG",
        localService: true,
        name: "Daria",
        voiceURI: "com.apple.voice.compact.bg-BG.Daria",
      },
    ];
    const voices = WebTTSEngine.prototype.getVoices();
    expect(voices.length).toBe(3);
    expect(voices[0].voiceURI).toBe('bookreader.SystemDefault');
  });

  test('getVoices should not include default voice when there is a default', () => {
    speechSynthesis.getVoices = () => [
      {
        default: true,
        lang: "ar-001",
        localService: true,
        name: "Majed",
        voiceURI: "com.apple.voice.compact.ar-001.Maged",
      },
      {
        default: false,
        lang: "bg-BG",
        localService: true,
        name: "Daria",
        voiceURI: "com.apple.voice.compact.bg-BG.Daria",
      },
    ];
    const voices = WebTTSEngine.prototype.getVoices();
    expect(voices.length).toBe(2);
  });

  test('getVoices should include default voice when all-default is masked by filtering', () => {
    speechSynthesis.getVoices = () => [
      { default: true, lang: "en-US", name: "Bubbles", voiceURI: "com.apple.speech.synthesis.voice.Bubbles" },
      { default: true, lang: "en-US", name: "Samantha", voiceURI: "com.apple.voice.compact.en-US.Samantha" },
    ];
    const voices = WebTTSEngine.prototype.getVoices();
    expect(voices.map(v => v.voiceURI)).toEqual([
      'bookreader.SystemDefault',
      'com.apple.voice.compact.en-US.Samantha',
    ]);
  });

  test('getVoices should include default voice when the default is filtered out', () => {
    speechSynthesis.getVoices = () => [
      { default: true, lang: "en-US", name: "Bubbles", voiceURI: "com.apple.speech.synthesis.voice.Bubbles" },
      { default: false, lang: "en-US", name: "Samantha", voiceURI: "com.apple.voice.compact.en-US.Samantha" },
    ];
    const voices = WebTTSEngine.prototype.getVoices();
    expect(voices.map(v => v.voiceURI)).toEqual([
      'bookreader.SystemDefault',
      'com.apple.voice.compact.en-US.Samantha',
    ]);
  });
});

describe('WebTTSEngine media session', () => {
  /** @type {Object<string, Function>} */
  let handlers;

  beforeEach(() => {
    handlers = {};
    speechSynthesis.getVoices = () => [];
    navigator.mediaSession = {
      setActionHandler: (action, handler) => { handlers[action] = handler; },
      setPositionState: sinon.stub(),
    };
    window.MediaMetadata = function (init) { Object.assign(this, init); };
    window.Audio = function () { this.play = sinon.stub().resolves(); this.pause = sinon.stub(); };
    window.br = { options: { imagesBaseURL: '/images/', metadata: [], thumbnail: '' }, bookTitle: 'Book' };
    sinon.stub(AbstractTTSEngine.prototype, 'start');
  });

  afterEach(() => {
    delete navigator.mediaSession;
    delete window.MediaMetadata;
    delete window.Audio;
    delete window.br;
    sinon.restore();
  });

  test.each(['play', 'pause', 'previoustrack', 'nexttrack'])('%s signals mediaSessionAction', async (action) => {
    const engine = new WebTTSEngine({});
    for (const method of ['resume', 'pause', 'jumpBackward', 'jumpForward']) sinon.stub(engine, method);
    const onAction = sinon.fake();
    engine.events.on('mediaSessionAction', onAction);

    engine.start(0, 1);
    await afterEventLoop();
    handlers[action]();

    expect(onAction.callCount).toBe(1);
  });
});

describe('WebTTSSound', () => {
  describe('setPlaybackRate', () => {
    test('works if not playing', () => {
      const sound = new WebTTSSound('hello world');
      sound.load();
      expect(sound.rate).toBe(1);
      sound.setPlaybackRate(2);
      expect(sound.rate).toBe(2);
    });

    test('reloading does not resolve the original promise', async () => {
      const sound = new WebTTSSound('hello world');
      sound.load();
      const finishSpy = sinon.spy();
      sound.play().then(finishSpy);
      sound.reload();
      sound.utterance.dispatchEvent('pause', {});
      await afterEventLoop();
      sound.utterance.dispatchEvent('end', {});
      await afterEventLoop();
      expect(finishSpy.callCount).toBe(0);
    });
  });

  test('reloading should store the charIndex for the sound', async () => {
    const sound = new WebTTSSound('hello world');
    sound.load();
    sound.play();
    sound.utterance.dispatchEvent('pause', {target: {text: 'hello world'}});
    await afterEventLoop();
    sound.reload();
    await afterEventLoop();
    expect(sound._charIndex).not.toBe(0);
  });

  describe('_chromePausingBugFix', () => {
    /** @type {sinon.SinonFakeTimers} */
    let clock = null;

    beforeEach(() => {
      clock = sinon.useFakeTimers();
    });

    afterEach(() => {
      clock.restore();
    });

    test('if speech less than 15s, nothing special', async () => {
      const sound = new WebTTSSound('hello world foo bar');
      sound.load();
      sound.play();
      sound._chromePausingBugFix();
      clock.tick(10000);
      sound.utterance.dispatchEvent('end', {});
      await afterEventLoop();
      expect(speechSynthesis.pause.callCount).toBe(0);
    });

    test('if speech greater than 15s, pause called', async () => {
      const sound = new WebTTSSound('foo bah');
      sound.load();
      sound.play();
      sound._chromePausingBugFix();
      clock.tick(20000);

      await afterEventLoop();
      expect(speechSynthesis.pause.callCount).toBe(1);
    });

    test('on pause, stops sound if timed out', async () => {
      const sound = new WebTTSSound('foo bah');
      sound.load();
      sound.play();
      sound.stop = sinon.stub();
      sound._chromePausingBugFix();
      clock.tick(5000);
      sound.utterance.dispatchEvent('pause', {});
      await afterEventLoop();
      clock.tick(15000);

      await afterEventLoop();
      expect(sound.stop.callCount).toBe(1);
    });
  });

  test('fire pause if browser does not do it', async () => {
    const clock = sinon.useFakeTimers();
    const sound = new WebTTSSound('foo bah');
    sound.load();
    sound.play();
    const dispatchSpy = sinon.spy(sound.utterance, 'dispatchEvent');
    sound.pause();
    clock.tick(1000);
    clock.restore();

    await afterEventLoop();
    expect(dispatchSpy.callCount).toBe(1);
    expect(dispatchSpy.args[0][0].type).toBe('pause');
  });

  test('fire resume if browser does not do it', async () => {
    const clock = sinon.useFakeTimers();
    const languageGetter = jest.spyOn(window.navigator, 'userAgent', 'get');
    languageGetter.mockReturnValue('firefox android');
    const sound = new WebTTSSound('foo bah');
    sound.load();
    sound.play();
    sound.started = true;
    sound.paused = true;
    const dispatchSpy = sinon.spy(sound.utterance, 'dispatchEvent');
    sound.play = sinon.stub();
    sound.resume();
    clock.tick(1000);
    sound.stop = sinon.stub();
    clock.restore();

    await afterEventLoop();
    expect(dispatchSpy.callCount).toBe(1);
    expect(sound.play.callCount).toBe(1);
    expect(dispatchSpy.args[0][0].type).toBe('resume');
  });

  test('resume continues playing if not started or stopped', async() => {
    const sound = new WebTTSSound('hello world');
    sound.load();
    sound.play = sinon.stub();
    sound.resume();
    await afterEventLoop();
    expect(sound.play.callCount).toBe(1);
  });

  test('fire finish event', async () => {
    const sound = new WebTTSSound('hello world');
    sound.load();
    const dispatchSpy = sinon.spy(sound.utterance, 'dispatchEvent');
    sound.play();
    sound.stop = sinon.stub();
    sound.finish();
    await afterEventLoop();
    expect(dispatchSpy.args[0][0].type).toBe('finish');
  });

  test('pause immediately fails if already in paused state', async() => {
    const sound = new WebTTSSound('pausing on a pause');
    sound.load();
    sound.play();
    const checkSpeech = jest.spyOn(speechSynthesis, 'pause');
    sound.paused = true;
    sound.pause();
    expect(checkSpeech).toHaveBeenCalledTimes(0);
  });
});

const mockSomeConstantValueGetter = jest.fn();
jest.mock('../../../../src/plugins/tts/utils', () => ({
  ...jest.requireActual('../../../../src/plugins/tts/utils'),
  get DEBUG_READ_ALOUD() {
    return mockSomeConstantValueGetter;
  },
}));

describe('DEBUG_READ_ALOUD', () => {
  test('debug listeners should be added', async () => {
    mockSomeConstantValueGetter.mockReturnValue(true);
    const sound = new WebTTSSound('debug world');
    console.log = sinon.stub();
    expect(console.log.callCount).toBe(0);
    sound.load();
    const EVENTS = ['pause', 'resume', 'start', 'end', 'error', 'boundary', 'mark', 'finish'];

    EVENTS.forEach((event) => {
      sound.utterance.dispatchEvent(event);
    });
    expect(console.log.callCount).toBe(EVENTS.length);
  });
});
