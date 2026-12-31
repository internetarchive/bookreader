/* global BookReader, BookReaderJSIAinit */
import { extraVolOptions, custvolumesManifest } from './ia-multiple-volumes-manifest.js';
import { LENDING_BAR_STATES, showLendingBar, hideLendingBar } from './IADemoLendingBar.js';

/**
 * This is how Internet Archive loads bookreader
 */
const urlParams = new URLSearchParams(window.location.search);
function getFromUrl(name, def) {
  if (urlParams.has(name)) {
    return urlParams.get(name);
  } else {
    return def;
  }
}

const isDetailsPage = window.location.pathname.startsWith('/details/');
const ocaid = isDetailsPage ? window.location.pathname.split('/')[2] : urlParams.get('ocaid');
const openFullImmersionTheater = urlParams.get('view') === 'theater';
const ui = urlParams.get('ui');
const searchTerm = urlParams.get('q');
/** @type {import('@/src/util/ocr/index.js').OCRFormat} */
const ocrFormat = getFromUrl('ocr', 'DjVuXML');

if (isDetailsPage) {
  /** @type {NodeListOf<HTMLAnchorElement>} */
  const links = document.querySelectorAll(`a[href^="/BookReaderDemo/demo-internetarchive.html"]`);
  links.forEach(anchor => {
    const url = new URL(anchor.href);
    const anchorOcaid = url.searchParams.get('ocaid');
    url.searchParams.delete('ocaid');
    const paramsString = url.searchParams.toString();
    anchor.href = `/details/${anchorOcaid}` + (paramsString ? '?' + paramsString : '');
  });
}

const iaBookReader = document.querySelector('ia-bookreader');

const downloadListWithLCP = [
  [
    "lcpPDF",
    "link to lcp pdf"
  ],
  [
    "lcpEPUB",
    "link to lcp epub"
  ]
];

if (openFullImmersionTheater) {
  $(document.body).addClass('BRfullscreenActive');
  iaBookReader.fullscreen = openFullImmersionTheater;
}

const modal = document.querySelector('modal-manager');
iaBookReader.modal = modal;

// Override options coming from IA
BookReader.optionOverrides = BookReader.optionOverrides || {};
BookReader.optionOverrides.imagesBaseURL = '/BookReader/images/';

/**
 * IA serves OCR a page at a time out of whichever derive the url names, so the
 * hOCR is reachable by rewriting the djvu xml url the manifest gives us.
 */
const singlePageHocrUrl = (brManifest) =>
  brManifest.data.brOptions.plugins?.textSelection?.singlePageDjvuXmlUrl
    ?.replace('_djvu.xml', '_hocr.html')
    ?.replace('mode=djvu_xml', 'mode=hocr');

const initializeBookReader = (brManifest) => {
  console.log('initializeBookReader', brManifest);

  const options = {
    el: '#BookReader',
    /* Url plugin - IA uses History mode for URL */
    ...(isDetailsPage ? {
      urlHistoryBasePath: `/details/${ocaid}/`,
      urlMode: 'history',
      resumeCookiePath: `/details/${ocaid}/`,
      // Only reflect these params onto the URL
      urlTrackedParams: ['page', 'search', 'mode'],
    } : {}),
    enableBookTitleLink: false,
    bookUri: `https://archive.org/details/${ocaid}`,
    bookUrlText: null,
    startFullscreen: openFullImmersionTheater,
    // leaving this option commented out bc we change given user agent on archive.org
    // onePage: { autofit: <?=json_encode($this->ios ? 'width' : 'auto')?> },
    showToolbar: getFromUrl('options.showToolbar', 'false') === 'true',
    /* Multiple volumes */
    // To show multiple volumes:
    enableMultipleBooks: false, // turn this on
    multipleBooksList: [], // populate this  // TODO: get sample blob and tie into demo
    /* End multiple volumes */
    enableBookmarks: true, // turn this on
    enableFSLogoShortcut: true,
    plugins: {
      search: {
        initialSearchTerm: searchTerm,
      },
      ...(ocrFormat === 'hOCR' && singlePageHocrUrl(brManifest) ? {
        textSelection: {
          format: 'hOCR',
          singlePageDjvuXmlUrl: singlePageHocrUrl(brManifest),
        },
      } : {}),
    },
  };

  // we want to show item as embedded when ?ui=embed is in URI
  if (ui === 'embed') {
    options.mode = 1;
    options.ui = 'embed';
  }

  // we expect this at the global level
  BookReaderJSIAinit(brManifest.data, options);

  const isRestricted = brManifest.data.isRestricted;
  window.dispatchEvent(new CustomEvent('contextmenu', { detail: { isRestricted } }));
};

window.initializeBookReader = initializeBookReader;

const showLCP = document.querySelector('#show-lcp');
showLCP.addEventListener('click', async () => {
  const iaBr = document.querySelector('ia-bookreader');
  iaBr.downloadableTypes = downloadListWithLCP;
  iaBr.updateMenuContents();
  await iaBr.updateComplete;
});

// Lending bar controls; remembered for the tab's session so they survive reloads
const lendingBarState = document.querySelector('#lending-bar-state');
const showLendingBarCheckbox = document.querySelector('#show-lending-bar');
for (const name of Object.keys(LENDING_BAR_STATES)) {
  lendingBarState.add(new Option(name));
}
lendingBarState.value = sessionStorage.getItem('demoLendingBarState') ?? lendingBarState.value;
if (!lendingBarState.value) lendingBarState.selectedIndex = 0;
showLendingBarCheckbox.checked = sessionStorage.getItem('demoShowLendingBar') === 'true';

const updateLendingBar = () => {
  sessionStorage.setItem('demoLendingBarState', lendingBarState.value);
  sessionStorage.setItem('demoShowLendingBar', String(showLendingBarCheckbox.checked));
  if (showLendingBarCheckbox.checked) showLendingBar(lendingBarState.value);
  else hideLendingBar();
};
lendingBarState.addEventListener('change', updateLendingBar);
showLendingBarCheckbox.addEventListener('change', updateLendingBar);
window.addEventListener('BookReader:PostInit', () => {
  if (showLendingBarCheckbox.checked) showLendingBar(lendingBarState.value);
});

const multiVolume = document.querySelector('#multi-volume');
multiVolume.addEventListener('click', () => {
  // remove everything
  $('#BookReader').empty();
  delete window.br;
  // and re-mount with a new book
  BookReaderJSIAinit(custvolumesManifest, extraVolOptions);
});


const fetchBookManifestAndInitializeBookreader = async (iaMetadata) => {
  document.querySelector('input[name="itemMD"]').checked = true;
  iaBookReader.item = iaMetadata;

  const jsiaParams = {
    format: 'jsonp',
    itemPath: iaMetadata.dir,
    id: iaMetadata.metadata.identifier,
    server: iaMetadata.server,
  };

  const jp2File = iaMetadata.files.find(f => f.name.endsWith('_jp2.zip'))
  if (jp2File) {
    jsiaParams.subPrefix = jp2File.name.replace('_jp2.zip', '');
  }

  const iaManifestUrl = `https://${iaMetadata.server}/BookReader/BookReaderJSIA.php?${
    new URLSearchParams(jsiaParams)
  }`;

  const manifest = await fetch(iaManifestUrl).then(response => response.json());
  document.querySelector('input[name="bookManifest"]').checked = true;

  initializeBookReader(manifest);
};

// Temp; Circumvent bug in BookReaderJSIA code
window.Sentry = null;
window.logError = function(e) {
  console.error(e);
};
fetch(`https://archive.org/metadata/${ocaid}`)
  .then(response => response.json())
  .then(iaMetadata => fetchBookManifestAndInitializeBookreader(iaMetadata));
