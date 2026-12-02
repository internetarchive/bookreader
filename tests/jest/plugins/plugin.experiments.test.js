import BookReader from '@/src/BookReader.js';
import { ExperimentsPlugin } from '@/src/plugins/plugin.experiments.js';

/** A stand-in for the translate plugin, so the test doesn't pull in the translation runtime. */
class FakeTranslatePlugin {
  options = { enabled: true };
  setup() {}
  init() {}
}

/** @type {import('@/src/BookReader.js').default} */
let br;
/** @type {ExperimentsPlugin} */
let plugin;

function createPlugin(options = {}) {
  const p = new ExperimentsPlugin(br);
  p.setup({ availableExperiments: ['translate'], ...options });
  p.init();
  p._panel = { requestUpdate: jest.fn() };
  return p;
}

const translate = () => plugin.allExperiments.find(e => e.name === 'translate');

beforeEach(() => {
  delete BookReader.PLUGINS.translate;
  localStorage.clear();
  jest.spyOn(console, 'error').mockImplementation(() => {});
  br = new BookReader({ imagesBaseURL: '/BookReader/images/' });
  br.shell = { menuProviders: {}, updateMenuContents: jest.fn() };
  br.initializePlugin = jest.fn();
});

afterEach(() => {
  jest.restoreAllMocks();
  delete BookReader.PLUGINS.translate;
});

describe('loading a plugin for an experiment', () => {
  test('uses the loadPlugin option, then initializes the plugin', async () => {
    const loadPlugin = jest.fn(async () => {
      BookReader.registerPlugin('translate', FakeTranslatePlugin);
    });
    plugin = createPlugin({ loadPlugin });

    await plugin._toggleExperiment(translate(), true);

    expect(loadPlugin).toHaveBeenCalledTimes(1);
    expect(loadPlugin).toHaveBeenCalledWith('translate');
    expect(br.initializePlugin).toHaveBeenCalledWith('translate');
    expect(translate().enabled).toBe(true);
    expect(translate().error).toBe('');
  });

  test('does not load anything until the experiment is enabled', () => {
    const loadPlugin = jest.fn();
    plugin = createPlugin({ loadPlugin });

    expect(loadPlugin).not.toHaveBeenCalled();
    expect(translate().enabled).toBe(false);
  });

  test('loads the plugin once the experiment was saved as enabled', async () => {
    localStorage.setItem('BrExperiments', JSON.stringify({ translate: true }));
    const loadPlugin = jest.fn(async () => {
      BookReader.registerPlugin('translate', FakeTranslatePlugin);
    });
    plugin = createPlugin({ loadPlugin });
    await new Promise(resolve => setTimeout(resolve, 0));

    expect(loadPlugin).toHaveBeenCalledWith('translate');
    expect(br.initializePlugin).toHaveBeenCalledWith('translate');
    expect(translate().enabled).toBe(true);
  });

  test('skips loading when the plugin is already registered', async () => {
    BookReader.registerPlugin('translate', FakeTranslatePlugin);
    const loadPlugin = jest.fn();
    plugin = createPlugin({ loadPlugin });

    await plugin._toggleExperiment(translate(), true);

    expect(loadPlugin).not.toHaveBeenCalled();
    expect(br.initializePlugin).not.toHaveBeenCalled();
    expect(translate().enabled).toBe(true);
  });

  test('without the option, loads the plugin script from the assets folder', async () => {
    plugin = createPlugin();
    const appendChild = jest.spyOn(document.head, 'appendChild').mockImplementation((script) => {
      BookReader.registerPlugin('translate', FakeTranslatePlugin);
      script.onload();
      return script;
    });

    await plugin._toggleExperiment(translate(), true);

    expect(appendChild.mock.calls[0][0].src).toContain('/BookReader/plugins/plugin.translate.js');
    expect(br.initializePlugin).toHaveBeenCalledWith('translate');
  });
});

describe('when loading the plugin fails', () => {
  test('stops the loading state, reports the error and stays disabled', async () => {
    const loadPlugin = jest.fn().mockRejectedValue(new Error('boom'));
    plugin = createPlugin({ loadPlugin });

    await plugin._toggleExperiment(translate(), true);

    expect(translate().enabledLoading).toBe(false);
    expect(translate().enabled).toBe(false);
    expect(translate().error).not.toBe('');
    expect(br.initializePlugin).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalled();
    expect(plugin._panel.requestUpdate).toHaveBeenCalled();
  });

  test('clears the error on the next attempt', async () => {
    const loadPlugin = jest.fn()
      .mockRejectedValueOnce(new Error('boom'))
      .mockImplementationOnce(async () => {
        BookReader.registerPlugin('translate', FakeTranslatePlugin);
      });
    plugin = createPlugin({ loadPlugin });

    await plugin._toggleExperiment(translate(), true);
    await plugin._toggleExperiment(translate(), true);

    expect(translate().error).toBe('');
    expect(translate().enabled).toBe(true);
  });

  test('a saved experiment that fails to load ends up disabled', async () => {
    localStorage.setItem('BrExperiments', JSON.stringify({ translate: true }));
    plugin = createPlugin({ loadPlugin: jest.fn().mockRejectedValue(new Error('boom')) });
    await new Promise(resolve => setTimeout(resolve, 0));

    expect(translate().enabled).toBe(false);
    expect(translate().error).not.toBe('');
  });

  test('an auto-enabled experiment that fails to load ends up disabled and the menu still renders', async () => {
    plugin = createPlugin({
      autoEnabledExperiments: ['translate'],
      loadPlugin: jest.fn().mockRejectedValue(new Error('boom')),
    });
    await new Promise(resolve => setTimeout(resolve, 0));

    expect(translate().enabled).toBe(false);
    expect(translate().error).not.toBe('');
    expect(br.shell.menuProviders.experiments).toBeDefined();
  });
});
