import sinon from 'sinon';
import WebTTSEngine, { WebTTSSound } from '@/src/plugins/tts/WebTTSEngine.js';
import PageChunk from '@/src/plugins/tts/PageChunk.js';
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
    const target = new EventTarget();
    this.addEventListener = target.addEventListener.bind(target);
    this.removeEventListener = target.removeEventListener.bind(target);
    this.dispatchEvent = (event, properties) => target.dispatchEvent(
      typeof event === 'string' ? Object.assign(new Event(event), properties) : event,
    );
  };
});

afterEach(() => {
  delete window.speechSynthesis;
  delete window.SpeechSynthesisUtterance;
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

describe('WebTTSSound', () => {
  describe('setPlaybackRate', () => {
    test('works if not playing', () => {
      const sound = new WebTTSSound('hello world');
      sound.load();
      expect(sound.rate).toBe(1);
      sound.setPlaybackRate(2);
      expect(sound.rate).toBe(2);
    });

    test('a canceled attempt cannot complete the replacement utterance', async () => {
      const sound = new WebTTSSound('hello world');
      sound.load();
      const original = sound.utterance;
      const finished = jest.fn();
      sound.play().then(finished);
      original.dispatchEvent('boundary', { charIndex: 6 });
      speechSynthesis.cancel.callsFake(() => original.dispatchEvent('error', { error: 'interrupted' }));
      sound.setPlaybackRate(2);
      original.dispatchEvent('end');
      await afterEventLoop();
      expect(finished).toHaveBeenCalledTimes(0);
      expect(sound.utterance.text).toBe('world');
      expect(sound.utterance.rate).toBe(2);
      sound.utterance.dispatchEvent('end');
      await afterEventLoop();
      expect(finished).toHaveBeenCalledWith(true);
    });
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

    test('a long pause releases the old utterance and resumes with a fresh one', async () => {
      const sound = new WebTTSSound('foo bah');
      sound.load();
      const original = sound.utterance;
      sound.play();
      sound._chromePausingBugFix();
      clock.tick(5000);
      speechSynthesis.pause.callsFake(() => original.dispatchEvent('pause'));
      sound.pause();
      await afterEventLoop();
      clock.tick(15000);

      await afterEventLoop();
      expect(speechSynthesis.cancel.callCount).toBe(1);
      expect(speechSynthesis.speak.callCount).toBe(1);
      expect(sound.paused).toBe(true);
      sound.resume();
      expect(speechSynthesis.speak.callCount).toBe(2);
      expect(speechSynthesis.speak.lastCall.args[0]).not.toBe(original);
    });

    test('an old keepalive cannot resume speech after stop', async () => {
      const sound = new WebTTSSound('foo bah');
      sound.load();
      sound.play();
      sound._chromePausingBugFix();
      clock.tick(14000);
      await afterEventLoop();
      expect(speechSynthesis.pause.callCount).toBe(1);
      await sound.stop();
      speechSynthesis.resume.resetHistory();
      clock.tick(25);
      await afterEventLoop();
      expect(speechSynthesis.resume.callCount).toBe(0);
    });
  });

  test('pause and resume track user intent without native events', () => {
    const sound = new WebTTSSound('foo bah');
    sound.load();
    sound.play();
    speechSynthesis.resume.resetHistory();
    sound.pause();
    expect(sound.paused).toBe(true);
    expect(speechSynthesis.pause.callCount).toBe(1);
    sound.resume();
    expect(sound.paused).toBe(false);
    expect(speechSynthesis.resume.callCount).toBe(1);
    expect(speechSynthesis.speak.callCount).toBe(1);
  });

  describe('Edge on desktop Linux', () => {
    const edgeLinux = 'Mozilla/5.0 (X11; Linux x86_64) Chrome/159.0.0.0 Edg/159.0.0.0';

    test.each([0, 6])('resumes local speech with a fresh utterance from reported progress %i', async charIndex => {
      const userAgent = jest.spyOn(navigator, 'userAgent', 'get').mockReturnValue(edgeLinux);
      try {
        const sound = new WebTTSSound('hello world');
        sound.voice = { name: 'Native voice', localService: true };
        sound.load();
        const original = sound.utterance;
        const finished = jest.fn();
        sound.play().then(finished);
        if (charIndex) original.dispatchEvent('boundary', { charIndex });
        speechSynthesis.cancel.callsFake(() => original.dispatchEvent('error', { error: 'interrupted' }));

        await sound.pause();
        expect(sound.paused).toBe(true);
        expect(speechSynthesis.pause.callCount).toBe(0);
        expect(speechSynthesis.cancel.callCount).toBe(1);
        expect(speechSynthesis.speak.callCount).toBe(1);

        await sound.resume();
        const resumed = speechSynthesis.speak.lastCall.args[0];
        expect(speechSynthesis.speak.callCount).toBe(2);
        expect(resumed).not.toBe(original);
        expect(resumed.text).toBe(sound.text.slice(charIndex));
        expect(speechSynthesis.resume.callCount).toBe(0);
        original.dispatchEvent('end');
        await afterEventLoop();
        expect(finished).not.toHaveBeenCalled();

        resumed.dispatchEvent('end');
        await afterEventLoop();
        expect(finished).toHaveBeenCalledWith(true);
      } finally {
        userAgent.mockRestore();
      }
    });

    test('keeps native pause and resume for a remote voice', async () => {
      const userAgent = jest.spyOn(navigator, 'userAgent', 'get').mockReturnValue(edgeLinux);
      try {
        const sound = new WebTTSSound('hello world');
        sound.voice = { name: 'Remote voice', localService: false };
        sound.load();
        sound.play();

        await sound.pause();
        await sound.resume();
        expect(speechSynthesis.pause.callCount).toBe(1);
        expect(speechSynthesis.resume.callCount).toBe(1);
        expect(speechSynthesis.cancel.callCount).toBe(0);
      } finally {
        userAgent.mockRestore();
      }
    });
  });

  test('Firefox Android falls back to replacing speech if pause does not fire', async () => {
    const clock = sinon.useFakeTimers();
    const userAgent = jest.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Firefox Android');
    try {
      const sound = new WebTTSSound('foo bah');
      sound.load();
      sound.play();
      const pausing = sound.pause();
      clock.tick(100);
      await pausing;
      expect(speechSynthesis.cancel.callCount).toBe(1);
      expect(speechSynthesis.speak.callCount).toBe(1);
      sound.resume();
      expect(speechSynthesis.speak.callCount).toBe(2);
    } finally {
      userAgent.mockRestore();
      clock.restore();
    }
  });

});

describe('WebTTSEngine playback', () => {
  let chunks;
  let engine;
  let options;

  const latestUtterance = () => speechSynthesis.speak.lastCall.args[0];

  beforeEach(() => {
    speechSynthesis.getVoices = () => [];
    chunks = [
      new PageChunk(0, 0, 'First chunk.', []),
      new PageChunk(0, 1, 'Second chunk.', []),
    ];
    jest.spyOn(PageChunk, 'fetch').mockResolvedValue(chunks);
    options = {
      bookLanguage: 'en',
      onLoadingStart: jest.fn(),
      onLoadingComplete: jest.fn(),
      beforeChunkPlay: jest.fn(),
      afterChunkPlay: jest.fn(),
      onDone: jest.fn(),
    };
    engine = new WebTTSEngine(options);
  });

  afterEach(() => {
    delete navigator.mediaSession;
    jest.restoreAllMocks();
  });

  test('reads consecutive chunks and stops at the end of the book', async () => {
    engine.start(0, 1);
    await afterEventLoop();
    expect(latestUtterance().text).toBe(chunks[0].text);
    latestUtterance().dispatchEvent('end');
    await afterEventLoop();
    expect(latestUtterance().text).toBe(chunks[1].text);
    latestUtterance().dispatchEvent('end');
    await afterEventLoop();
    expect(options.afterChunkPlay.mock.calls).toEqual(chunks.map(chunk => [chunk]));
    expect([engine.playing, engine.paused]).toEqual([false, true]);
    expect(options.onDone).toHaveBeenCalledTimes(1);
  });

  test('an unexpected speech interruption advances without counting the interrupted chunk', async () => {
    engine.start(0, 1);
    await afterEventLoop();
    latestUtterance().dispatchEvent('start');
    latestUtterance().dispatchEvent('error', { error: 'interrupted' });
    await afterEventLoop();
    expect(latestUtterance().text).toBe(chunks[1].text);
    expect(engine.playing).toBe(true);
    latestUtterance().dispatchEvent('end');
    await afterEventLoop();
    expect(options.afterChunkPlay.mock.calls).toEqual([[chunks[1]]]);
    expect(options.onDone).toHaveBeenCalledTimes(1);
  });

  test('a synthesis failure stops playback and clears the playing state', async () => {
    engine.start(0, 1);
    await afterEventLoop();
    latestUtterance().dispatchEvent('error', { error: 'synthesis-failed' });
    await afterEventLoop();
    expect([engine.playing, engine.paused]).toEqual([false, true]);
    expect(options.afterChunkPlay).toHaveBeenCalledTimes(0);
    expect(options.onDone).toHaveBeenCalledTimes(1);
  });

  test('an end event during pause permits the next chunk only after resume', async () => {
    engine.start(0, 1);
    await afterEventLoop();
    const first = latestUtterance();
    first.dispatchEvent('start');
    speechSynthesis.pause.callsFake(() => first.dispatchEvent('pause'));
    speechSynthesis.resume.callsFake(() => first.dispatchEvent('resume'));
    engine.pause();
    first.dispatchEvent('end');
    await afterEventLoop();
    expect(speechSynthesis.speak.callCount).toBe(1);
    expect(engine.paused).toBe(true);
    engine.resume();
    await afterEventLoop();
    expect(latestUtterance().text).toBe(chunks[1].text);
    expect(engine.paused).toBe(false);
  });

  test('a stale chunk between loading and play cannot speak after stop and restart', async () => {
    let finishLoading;
    options.beforeChunkPlay.mockReturnValueOnce(new Promise(resolve => finishLoading = resolve));
    engine.start(0, 1);
    await afterEventLoop();
    engine.stop();
    engine.start(0, 1);
    await afterEventLoop();
    const restarted = latestUtterance();
    finishLoading();
    await afterEventLoop();
    expect(speechSynthesis.speak.callCount).toBe(1);
    expect(latestUtterance()).toBe(restarted);
    restarted.dispatchEvent('end');
    await afterEventLoop();
    expect(latestUtterance().text).toBe(chunks[1].text);
  });

  test('skips whitespace-only chunks without asking the browser to speak them', async () => {
    chunks[0].text = '  ';
    engine.start(0, 1);
    await afterEventLoop();
    expect(speechSynthesis.speak.callCount).toBe(1);
    expect(latestUtterance().text).toBe(chunks[1].text);
  });

  test('stops and restarts even without a cancellation event', async () => {
    engine.start(0, 1);
    await afterEventLoop();
    const stoppedUtterance = latestUtterance();
    engine.stop();
    engine.start(0, 1);
    await afterEventLoop();
    const restarted = latestUtterance();
    stoppedUtterance.dispatchEvent('error', { error: 'canceled' });
    stoppedUtterance.dispatchEvent('end');
    await afterEventLoop();
    expect(speechSynthesis.speak.callCount).toBe(2);
    expect(latestUtterance()).toBe(restarted);
    expect(options.afterChunkPlay).toHaveBeenCalledTimes(0);
    expect(engine.playing).toBe(true);
  });

  test('a rejected media audio promise leaves speech playback usable', async () => {
    const mediaSession = { setActionHandler: jest.fn(), playbackState: 'none' };
    Object.defineProperty(navigator, 'mediaSession', { configurable: true, value: mediaSession });
    jest.spyOn(HTMLMediaElement.prototype, 'play').mockRejectedValue(new DOMException('Blocked', 'NotAllowedError'));
    jest.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    jest.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
    options.mediaSessionAudioUrl = '/silence.mp3';

    engine.start(0, 1);
    await afterEventLoop();
    expect(latestUtterance().text).toBe(chunks[0].text);
    expect(mediaSession.playbackState).toBe('playing');
    engine.stop();
    expect(mediaSession.playbackState).toBe('none');
  });

  test.each([
    ['play', 'resume'],
    ['pause', 'pause'],
    ['previoustrack', 'jumpBackward'],
    ['nexttrack', 'jumpForward'],
  ])('%s signals mediaSessionAction before invoking playback', (action, method) => {
    const handlers = {};
    const mediaSession = {
      setActionHandler: jest.fn((name, handler) => { handlers[name] = handler; }),
      setPositionState: jest.fn(() => { throw new TypeError('Duration must be finite'); }),
    };
    Object.defineProperty(navigator, 'mediaSession', { configurable: true, value: mediaSession });
    jest.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
    jest.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    jest.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
    options.mediaSessionAudioUrl = '/silence.mp3';
    const operation = jest.spyOn(engine, method).mockImplementation(() => {});
    const onAction = jest.fn(() => expect(operation).not.toHaveBeenCalled());
    engine.events.on('mediaSessionAction', onAction);

    engine.start(0, 1);
    handlers[action]();

    expect(onAction).toHaveBeenCalledTimes(1);
    expect(operation).toHaveBeenCalledTimes(1);
    expect(mediaSession.setPositionState).not.toHaveBeenCalled();
    engine.stop();
  });

  test('Media Session play/pause actions work without the position API and track restarts', async () => {
    const actions = {};
    const mediaSession = {
      playbackState: 'none',
      setActionHandler: jest.fn((action, handler) => {
        if (action === 'previoustrack') throw new DOMException('Unsupported', 'NotSupportedError');
        actions[action] = handler;
      }),
    };
    Object.defineProperty(navigator, 'mediaSession', { configurable: true, value: mediaSession });
    const playAudio = jest.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
    const pauseAudio = jest.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    jest.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
    options.mediaSessionAudioUrl = '/silence.mp3';
    let finishAudioPlay;
    playAudio.mockReturnValueOnce(new Promise(resolve => finishAudioPlay = resolve));
    const onAction = jest.fn();
    engine.events.on('mediaSessionAction', onAction);

    engine.start(0, 1);
    expect(typeof actions.pause).toBe('function');
    expect(typeof actions.nexttrack).toBe('function');
    expect(mediaSession.playbackState).toBe('playing');

    // A media key can arrive before the first chunk is ready.
    actions.pause();
    await afterEventLoop();
    expect(speechSynthesis.speak.callCount).toBe(0);
    expect(engine.paused).toBe(true);
    expect(mediaSession.playbackState).toBe('paused');
    expect(pauseAudio).toHaveBeenCalledTimes(1);
    actions.play();
    await afterEventLoop();
    expect(latestUtterance().text).toBe(chunks[0].text);
    expect(mediaSession.playbackState).toBe('playing');
    expect(playAudio).toHaveBeenCalledTimes(2);
    finishAudioPlay();

    const stalePause = actions.pause;
    engine.stop();
    expect(mediaSession.playbackState).toBe('none');
    expect(actions.pause).toBeNull();
    engine.start(0, 1);
    stalePause();
    expect(mediaSession.playbackState).toBe('playing');
    expect(engine.paused).toBe(false);
    expect(playAudio).toHaveBeenCalledTimes(3);
    expect(onAction).toHaveBeenCalledTimes(2);
    engine.stop();
  });
});
