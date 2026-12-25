import BookReader from '@/src/BookReader.js';
import { ExperimentsPlugin } from '@/src/plugins/plugin.experiments.js';

/** A stand-in for a lazily loaded plugin, so the test doesn't pull in its runtime. */
class FakePlugin {
  options = { enabled: true };
  setup() {}
  init() {}
}

// Each mock registers its plugin when "loaded", like the real modules do;
// throwing from these simulates a failed chunk load.
const mockLoadTranslate = jest.fn(() => BookReader.registerPlugin('translate', FakePlugin));
const mockLoadAnnotations = jest.fn(() => BookReader.registerPlugin('annotations', FakePlugin));
jest.mock('@/src/plugins/translate/plugin.translate.js', () => {
  mockLoadTranslate();
  return {};
});
jest.mock('@/src/plugins/plugin.annotations.js', () => {
  mockLoadAnnotations();
  return {};
});

/** @type {import('@/src/BookReader.js').default} */
let br;
/** @type {ExperimentsPlugin} */
let plugin;

function createPlugin(options = {}) {
  const p = new ExperimentsPlugin(br);
  p.setup({ availableExperiments: ['translate', 'annotateHighlight'], ...options });
  p.init();
  p._panel = { requestUpdate: jest.fn() };
  return p;
}

const translate = () => plugin.allExperiments.find(e => e.name === 'translate');
const annotateHighlight = () => plugin.allExperiments.find(e => e.name === 'annotateHighlight');
const flushPromises = () => new Promise(resolve => setTimeout(resolve, 0));

beforeEach(() => {
  // Re-evaluate the mocked plugin modules on every import, so each test sees a fresh load
  jest.resetModules();
  delete BookReader.PLUGINS.translate;
  delete BookReader.PLUGINS.annotations;
  localStorage.clear();
  jest.spyOn(console, 'error').mockImplementation(() => {});
  br = new BookReader({ imagesBaseURL: '/BookReader/images/' });
  br.shell = { menuProviders: {}, updateMenuContents: jest.fn() };
  br.plugins.textSelection = { textSelectionManager: { selectMenu: {} } };
  br.initializePlugin = jest.fn();
});

afterEach(() => {
  jest.restoreAllMocks();
  mockLoadTranslate.mockClear();
  mockLoadAnnotations.mockClear();
  delete BookReader.PLUGINS.translate;
  delete BookReader.PLUGINS.annotations;
});

describe('loading a plugin for an experiment', () => {
  test('imports the translate plugin, then initializes it', async () => {
    plugin = createPlugin();

    await plugin._toggleExperiment(translate(), true);

    expect(mockLoadTranslate).toHaveBeenCalledTimes(1);
    expect(br.initializePlugin).toHaveBeenCalledWith('translate');
    expect(translate().enabled).toBe(true);
    expect(translate().error).toBe('');
  });

  test('imports the annotations plugin, then initializes it', async () => {
    plugin = createPlugin();

    await plugin._toggleExperiment(annotateHighlight(), true);

    expect(mockLoadAnnotations).toHaveBeenCalledTimes(1);
    expect(br.initializePlugin).toHaveBeenCalledWith('annotations');
    expect(br.plugins.textSelection.textSelectionManager.selectMenu.highlightAnnotationEnabled).toBe(true);
    expect(annotateHighlight().enabled).toBe(true);
  });

  test('does not load anything until the experiment is enabled', () => {
    plugin = createPlugin();

    expect(mockLoadTranslate).not.toHaveBeenCalled();
    expect(mockLoadAnnotations).not.toHaveBeenCalled();
    expect(translate().enabled).toBe(false);
  });

  test('loads the plugin once the experiment was saved as enabled', async () => {
    localStorage.setItem('BrExperiments', JSON.stringify({ translate: true }));
    plugin = createPlugin();
    await flushPromises();

    expect(mockLoadTranslate).toHaveBeenCalledTimes(1);
    expect(br.initializePlugin).toHaveBeenCalledWith('translate');
    expect(translate().enabled).toBe(true);
  });

  test('skips loading when the plugin is already registered', async () => {
    BookReader.registerPlugin('translate', FakePlugin);
    plugin = createPlugin();

    await plugin._toggleExperiment(translate(), true);

    expect(mockLoadTranslate).not.toHaveBeenCalled();
    expect(br.initializePlugin).not.toHaveBeenCalled();
    expect(translate().enabled).toBe(true);
  });
});

describe('where lazily loaded chunks come from', () => {
  beforeEach(() => global.__webpack_public_path__ = '/bundles/');

  afterEach(() => {
    delete global.__webpack_public_path__;
    delete global.BOOKREADER_PREBUILT;
  });

  test.each([
    ['/BookReader/images/', 'http://localhost/BookReader/'],
    ['/BookReader/images', 'http://localhost/BookReader/'],
    ['../BookReader/images/', 'http://localhost/BookReader/'],
    ['https://cdn.example.com/br/images/', 'https://cdn.example.com/br/'],
  ])('the prebuilt files load them from the parent of %s', (imagesBaseURL, expected) => {
    global.BOOKREADER_PREBUILT = true;
    br.options.imagesBaseURL = imagesBaseURL;
    plugin = createPlugin();

    expect(global.__webpack_public_path__).toBe(expected);
  });

  test('the prebuilt files keep the default path for a custom images folder', () => {
    global.BOOKREADER_PREBUILT = true;
    br.options.imagesBaseURL = '/static/br-icons/';
    plugin = createPlugin();

    expect(global.__webpack_public_path__).toBe('/bundles/');
  });

  test('other builds keep their own chunk path', () => {
    plugin = createPlugin();

    expect(global.__webpack_public_path__).toBe('/bundles/');
  });
});

describe('when loading the plugin fails', () => {
  test('stops the loading state, reports the error and stays disabled', async () => {
    mockLoadTranslate.mockImplementationOnce(() => { throw new Error('boom'); });
    plugin = createPlugin();

    await plugin._toggleExperiment(translate(), true);

    expect(translate().enabledLoading).toBe(false);
    expect(translate().enabled).toBe(false);
    expect(translate().error).not.toBe('');
    expect(br.initializePlugin).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalled();
    expect(plugin._panel.requestUpdate).toHaveBeenCalled();
  });

  test('clears the error on the next attempt', async () => {
    mockLoadTranslate.mockImplementationOnce(() => { throw new Error('boom'); });
    plugin = createPlugin();

    await plugin._toggleExperiment(translate(), true);
    await plugin._toggleExperiment(translate(), true);

    expect(mockLoadTranslate).toHaveBeenCalledTimes(2);
    expect(translate().error).toBe('');
    expect(translate().enabled).toBe(true);
  });

  test('a saved experiment that fails to load ends up disabled', async () => {
    mockLoadTranslate.mockImplementationOnce(() => { throw new Error('boom'); });
    localStorage.setItem('BrExperiments', JSON.stringify({ translate: true }));
    plugin = createPlugin();
    await flushPromises();

    expect(translate().enabled).toBe(false);
    expect(translate().error).not.toBe('');
  });

  test('an auto-enabled experiment that fails to load ends up disabled and the menu still renders', async () => {
    mockLoadTranslate.mockImplementationOnce(() => { throw new Error('boom'); });
    plugin = createPlugin({ autoEnabledExperiments: ['translate'] });
    await flushPromises();

    expect(translate().enabled).toBe(false);
    expect(translate().error).not.toBe('');
    expect(br.shell.menuProviders.experiments).toBeDefined();
  });
});
