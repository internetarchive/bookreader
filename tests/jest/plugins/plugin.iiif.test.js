import BookReader from '@/src/BookReader.js';
import '@/src/plugins/plugin.iiif.js';

const makeManifestV2 = (overrides = {}, sequenceOverrides = {}) => ({
  '@context': 'http://iiif.io/api/presentation/2/context.json',
  '@type': 'sc:Manifest',
  label: 'Test book',
  sequences: [{
    canvases: [1, 2, 3].map(n => ({
      label: `${n}`,
      width: 100,
      height: 200,
      images: [{ resource: { service: { '@id': `https://example.com/iiif/${n}` } } }],
    })),
    ...sequenceOverrides,
  }],
  ...overrides,
});

const makeBookReader = (manifest) => {
  document.body.innerHTML = '<div id="BookReader">';
  return new BookReader({ plugins: { iiif: { manifest } } });
};

describe('IIIF v2 viewingDirection', () => {
  test('defaults to left-to-right', () => {
    const br = makeBookReader(makeManifestV2());
    expect(br.pageProgression).toBe('lr');
    expect(br.book.getNumLeafs()).toBe(3);
  });

  test('reads right-to-left from the manifest', () => {
    const br = makeBookReader(makeManifestV2({ viewingDirection: 'right-to-left' }));
    expect(br.pageProgression).toBe('rl');
    expect(br.book.pageProgression).toBe('rl');
  });

  test('reads right-to-left from the sequence', () => {
    const br = makeBookReader(makeManifestV2({}, { viewingDirection: 'right-to-left' }));
    expect(br.pageProgression).toBe('rl');
  });

  test('sequence takes precedence over the manifest', () => {
    const br = makeBookReader(makeManifestV2(
      { viewingDirection: 'right-to-left' },
      { viewingDirection: 'left-to-right' },
    ));
    expect(br.pageProgression).toBe('lr');
  });
});
