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
