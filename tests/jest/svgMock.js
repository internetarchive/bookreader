// Stub for .svg imports in tests (see jest.moduleNameMapper in package.json).
// @internetarchive/elements imports some glyphs for their URL; tests only need
// the import to resolve, not the artwork.
module.exports = 'data:image/svg+xml,';
