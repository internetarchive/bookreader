import '@/src/BookReader.js';
import { TtsPlugin } from '@/src/plugins/tts/plugin.tts.js';
import sinon from 'sinon';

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
