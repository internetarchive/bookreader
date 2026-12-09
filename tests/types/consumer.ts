// Type-only consumer check. Compiled by `npm run test:types`, never run.
import type {
  BookReader,
  BookReaderOptions,
  IaBookReader,
  PageData,
} from '../../dist/types/ia-bookreader/ia-bookreader.js';
import { BookReader as BookReaderClass } from '../../dist/types/ia-bookreader/ia-bookreader.js';

const page: PageData = { width: 800, height: 1200, uri: 'x.jpg', leafNum: 1, pageSide: 'R' };
const options: Partial<BookReaderOptions> = { data: [[page]], bookTitle: 'Title' };

declare const Ctor: typeof BookReaderClass;
const br: BookReader = new Ctor(options);
br.init();

declare const el: IaBookReader;
el.fullscreen = true;

el.bookReaderOptions = options;
el.plugins = [async () => undefined];
el.deferInit = true;
el.startReading().then((started) => started?.init());
el.ready.then((reader: BookReader) => reader.destroy());

// Element properties
import type {
  IaBookReaderEventMap,
  IaItem,
  DownloadableType,
} from '../../dist/types/ia-bookreader/ia-bookreader.js';

const item: IaItem = { metadata: { identifier: 'x' } };
el.item = item;
const downloads: DownloadableType[] = [['PDF', 'https://archive.org/download/x/x.pdf']];
el.downloadableTypes = downloads;
el.bookIsRestricted = false;
el.signedIn = true;
el.isAdmin = false;
el.lendingStatus = { user_has_borrowed: true };
const current: BookReader | undefined = el.bookreader;
current?.resize();

// Events carry typed details
el.addEventListener('bookreader-ready', ((e: IaBookReaderEventMap['bookreader-ready']) => {
  e.detail.bookreader.resize();
}) as EventListener);
el.addEventListener('bookreader-error', ((e: IaBookReaderEventMap['bookreader-error']) => {
  console.error(e.detail.error);
}) as EventListener);
el.addEventListener('bookreader-destroyed', ((e: IaBookReaderEventMap['bookreader-destroyed']) => {
  e.detail.bookreader?.destroy();
}) as EventListener);

// querySelector<IaBookReader> gives the full element type
declare const root: ParentNode;
const found = root.querySelector<IaBookReader>('ia-bookreader');
found?.startReading();

// @ts-expect-error a ready promise resolves with a BookReader, not a string
el.ready.then((r: string) => r);
// @ts-expect-error downloadableTypes are [type, url] pairs
el.downloadableTypes = [['PDF']];
