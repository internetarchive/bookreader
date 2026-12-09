import * as entry from '@/src/ia-bookreader/ia-bookreader.js';

describe('ESM entry exports', () => {
  test('exports IaBookReader', () => {
    expect(typeof entry.IaBookReader).toBe('function');
  });

  test('exports the same BookReader class as window.BookReader', () => {
    expect(typeof entry.BookReader).toBe('function');
    expect(entry.BookReader).toBe(window.BookReader);
  });
});
