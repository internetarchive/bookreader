import sinon from 'sinon';

import BookReader from '@/src/BookReader.js';
import '@/src/plugins/plugin.text_selection.js';
import {
  BookReaderTextFragment,
  findRangeForRegExp,
  getFirstWords,
  getLastWords,
  replaceTextFragmentDelimiters,
  treeWalkRange,
  isBRVisibleTextNode,
  getFirstMostNode,
  getLastMostNode,
  chooseSelectMenuLayout,
} from '@/src/util/TextSelectionManager.js';
import { genFilter } from '@/src/util/generators.js';

// djvu.xml copied from https://ia803103.us.archive.org/14/items/goodytwoshoes00newyiala/goodytwoshoes00newyiala_djvu.xml
const FAKE_XML_MULT_LINES = `
  <OBJECT data="file://localhost//tmp/derive/goodytwoshoes00newyiala//goodytwoshoes00newyiala.djvu" height="3192" type="image/x.djvu" usemap="goodytwoshoes00newyiala_0001.djvu" width="2454">
    <PARAGRAPH>
      <LINE>
        <WORD coords="119,2050,230,2014" x-confidence="29">way </WORD>
        <WORD coords="230,2038,320,2002" x-confidence="30">can  </WORD>
        <WORD coords="320,2039,433,2002" x-confidence="28">false </WORD>
        <WORD coords="433,2051,658,2003" x-confidence="29">judgment </WORD>
        <WORD coords="658,2039,728,2002" x-confidence="30">be, </WORD>
        <WORD coords="658,2039,728,2002" x-confidence="30">-</WORD>
        <WORD coords="728,2039,939,2001" x-confidence="29"> formed. </WORD>
        <WORD coords="939,2039,1087,2001" x-confidence="29">There </WORD>
        <WORD coords="1087,2039,1187,2002" x-confidence="29">: </WORD>
        <WORD coords="1187,2038,1370,2003" x-confidence="29">remains: </WORD>
        <WORD coords="1370,2037,1433,2014" x-confidence="28">an-</WORD>
      </LINE>
      <LINE>
        <WORD coords="244,2099,370,2063" x-confidence="29">other mode </WORD>
        <WORD coords="370,2100,427,2064" x-confidence="29">in </WORD>
        <WORD coords="427,2100,566,2063" x-confidence="29">which </WORD>
        <WORD coords="566,2100,670,2063" x-confidence="29">false </WORD>
        <WORD coords="670,2112,907,2063" x-confidence="29">judgments </WORD>
        <WORD coords="907,2112,1006,2064" x-confidence="29">may </WORD>
        <WORD coords="1006,2100,1071,2063" x-confidence="29">be </WORD>
        <WORD coords="1071,2100,1266,2062" x-confidence="29">formed. </WORD>
        <WORD coords="1266,2110,1435,2062" x-confidence="29">Suppose</WORD>
      </LINE>
      <LINE>
        <WORD coords="118,2160,217,2123" x-confidence="29">that </WORD>
        <WORD coords="217,2160,289,2124" x-confidence="29">we </WORD>
        <WORD coords="289,2160,400,2124" x-confidence="29">have </WORD>
        <WORD coords="400,2160,456,2124" x-confidence="30">in </WORD>
        <WORD coords="456,2161,542,2136" x-confidence="29">our </WORD>
        <WORD coords="542,2161,660,2124" x-confidence="29">souls </WORD>
        <WORD coords="660,2160,700,2136" x-confidence="29">a </WORD>
        <WORD coords="700,2160,847,2129" x-confidence="28">waxen </WORD>
        <WORD coords="847,2160,983,2123" x-confidence="29">tablet </WORD>
        <WORD coords="983,2160,1045,2124" x-confidence="29">of </WORD>
        <WORD coords="1045,2160,1211,2124" x-confidence="29">various </WORD>
        <WORD coords="1211,2171,1398,2122" x-confidence="29">qualities </WORD>
        <WORD coords="1398,2157,1434,2122" x-confidence="29">lastWord</WORD>
      </LINE>
    </PARAGRAPH>
  </OBJECT>`;

const MULTIPLE_REPEAT_LINES = `
  <OBJECT data="file://localhost/var/tmp/autoclean/derive/adventureofsherl0000unse/adventureofsherl0000unse.djvu" height="2559" type="image/x.djvu" usemap="adventureofsherl0000unse_0120.djvu" width="1587">
    <PARAGRAPH>
      <LINE>
        <WORD coords="180,1412,313,1378" x-confidence="82">“That</WORD>
        <WORD coords="331,1425,412,1378" x-confidence="96">clay</WORD>
        <WORD coords="431,1413,505,1378" x-confidence="96">and</WORD>
        <WORD coords="526,1413,637,1378" x-confidence="96">chalk</WORD>
        <WORD coords="657,1414,814,1378" x-confidence="96">mixture,</WORD>
        <WORD coords="836,1414,957,1378" x-confidence="96">which</WORD>
        <WORD coords="976,1414,994,1380" x-confidence="96">I</WORD>
        <WORD coords="1017,1414,1080,1390" x-confidence="96">see</WORD>
        <WORD coords="1102,1426,1204,1391" x-confidence="96">upon</WORD>
        <WORD coords="1231,1425,1325,1391" x-confidence="96">your</WORD>
        <WORD coords="1349,1417,1418,1385" x-confidence="96">toe</WORD>
      </LINE>
      <LINE>
        <WORD coords="130,1482,218,1447" x-confidence="96">caps</WORD>
        <WORD coords="237,1472,267,1437" x-confidence="96">is</WORD>
        <WORD coords="287,1483,389,1438" x-confidence="96">quite</WORD>
        <WORD coords="408,1474,654,1437" x-confidence="96">distinctive.”</WORD>
      </LINE>
    </PARAGRAPH>
    <PARAGRAPH>
      <LINE>
        <WORD coords="177,1591,308,1556" x-confidence="84">“That</WORD>
        <WORD coords="327,1592,359,1556" x-confidence="96">is</WORD>
        <WORD coords="376,1604,493,1556" x-confidence="96">easily</WORD>
        <WORD coords="509,1603,610,1557" x-confidence="96">got.”</WORD>
      </LINE>
    </PARAGRAPH>
    <PARAGRAPH>
      <LINE>
        <WORD coords="178,1711,308,1676" x-confidence="93">“That</WORD>
        <WORD coords="326,1711,357,1676" x-confidence="96">is</WORD>
        <WORD coords="375,1712,441,1683" x-confidence="96">not</WORD>
        <WORD coords="459,1724,594,1677" x-confidence="96">always</WORD>
        <WORD coords="613,1713,655,1689" x-confidence="95">so</WORD>
        <WORD coords="673,1726,798,1679" x-confidence="95">easy.”</WORD>
      </LINE>
    </PARAGRAPH>
  </OBJECT>`;

const FAKE_DIALOGUE = `
  <OBJECT data="file://localhost/var/tmp/autoclean/derive/adventureofsherl0000unse/adventureofsherl0000unse.djvu" type="image/x.djvu" usemap="adventureofsherl0000unse_0021.djvu" width="1587" height="2559">
    <PARAGRAPH>
      <LINE>
        <WORD coords="149,1891,348,1855" x-confidence="69">“Stolen.”</WORD>
      </LINE>
    </PARAGRAPH>
    <PARAGRAPH>
      <LINE>
        <WORD coords="181,1962,249,1916" x-confidence="96">“My</WORD>
        <WORD coords="266,1951,348,1928" x-confidence="95">own</WORD>
        <WORD coords="367,1953,481,1917" x-confidence="76">seal.”</WORD>
      </LINE>
    </PARAGRAPH>
    <PARAGRAPH>
      <LINE>
        <WORD coords="180,2013,393,1976" x-confidence="41">“Imitated.”</WORD>
      </LINE>
    </PARAGRAPH>
    <PARAGRAPH>
      <LINE>
        <WORD coords="143,2084,243,2037" x-confidence="88">“My</WORD>
        <WORD coords="255,2086,530,2038" x-confidence="86">photograph.”</WORD>
      </LINE>
    </PARAGRAPH>
    <PARAGRAPH>
      <LINE>
        <WORD coords="175,2145,358,2098" x-confidence="96">“Bought.”</WORD>
      </LINE>
    </PARAGRAPH>
    <PARAGRAPH>
      <LINE>
        <WORD coords="143,2084,243,2037" x-confidence="88">“My</WORD>
        <WORD coords="255,2086,530,2038" x-confidence="86">photograph.”</WORD>
      </LINE>
    </PARAGRAPH>
    <PARAGRAPH>
      <LINE>
        <WORD coords="181,1962,249,1916" x-confidence="96">“My</WORD>
        <WORD coords="266,1951,348,1928" x-confidence="95">own</WORD>
        <WORD coords="367,1953,481,1917" x-confidence="76">seal.”</WORD>
      </LINE>
    </PARAGRAPH>
  </OBJECT>
`;
const PAGE_ONE = `
  <OBJECT>
    <PARAGRAPH>
      <LINE>
        <WORD coords="177,1591,308,1556" x-confidence="84">Book</WORD>
        <WORD coords="327,1592,359,1556" x-confidence="96">header</WORD>
        <WORD coords="376,1604,493,1556" x-confidence="96">test</WORD>
        <WORD coords="509,1603,610,1557" x-confidence="96">replica</WORD>
      </LINE>
    </PARAGRAPH>
    <PARAGRAPH>
      <LINE>
        <WORD coords="177,1591,308,1556" x-confidence="84">This</WORD>
        <WORD coords="327,1592,359,1556" x-confidence="96">is</WORD>
        <WORD coords="376,1604,493,1556" x-confidence="96">page</WORD>
        <WORD coords="509,1603,610,1557" x-confidence="96">one</WORD>
      </LINE>
    </PARAGRAPH>
  </OBJECT>
`;
const PAGE_TWO = `
  <OBJECT>
    <PARAGRAPH>
      <LINE>
        <WORD coords="177,1591,308,1556" x-confidence="84">Book</WORD>
        <WORD coords="327,1592,359,1556" x-confidence="96">header</WORD>
        <WORD coords="376,1604,493,1556" x-confidence="96">test</WORD>
        <WORD coords="509,1603,610,1557" x-confidence="96">replica</WORD>
      </LINE>
    </PARAGRAPH>
    <PARAGRAPH>
      <LINE>
        <WORD coords="177,1591,308,1556" x-confidence="84">Currently</WORD>
        <WORD coords="327,1592,359,1556" x-confidence="96">on</WORD>
        <WORD coords="376,1604,493,1556" x-confidence="96">page</WORD>
        <WORD coords="509,1603,610,1557" x-confidence="96">two</WORD>
      </LINE>
    </PARAGRAPH>
  </OBJECT>
`;
document.body.innerHTML = '<div id="BookReader">';
const br = window.br = new BookReader({
  data: [
    [
      { width: 800, height: 1200,
        uri: '//archive.org/download/BookReader/img/page001.jpg' },
    ],
    [
      { width: 800, height: 1200,
        uri: '//archive.org/download/BookReader/img/page002.jpg' },
      { width: 800, height: 1200,
        uri: '//archive.org/download/BookReader/img/page003.jpg' },
    ],
    [
      { width: 800, height: 1200,
        uri: '//archive.org/download/BookReader/img/page004.jpg' },
      { width: 800, height: 1200,
        uri: '//archive.org/download/BookReader/img/page005.jpg' },
    ],
  ],
});
br.init();

describe("Generic tests", () => {

  afterEach(() => {
    sinon.restore();
    $('.BRtextLayer').remove();
  });

  test("_limitSelection handles short selection", async () => {
    const $container = br.refs.$brContainer;
    br.plugins.textSelection.textSelectionManager.options.maxProtectedWords = 5;
    sinon.stub(br.plugins.textSelection, "getPageText")
      .returns($(new DOMParser().parseFromString(FAKE_XML_MULT_LINES, "text/xml")));
    await br.plugins.textSelection.createTextLayer({ $container, page: { index: 3, width: 100, height: 100 }});

    const rangeBefore = document.createRange();
    rangeBefore.setStart($container.find(".BRwordElement")[0].firstChild, 0);
    rangeBefore.setEnd($container.find(".BRwordElement")[4].firstChild, 1);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(rangeBefore);

    br.plugins.textSelection.textSelectionManager._limitSelection();

    const rangeAfter = window.getSelection().getRangeAt(0);
    expect(rangeAfter.startContainer).toBe(rangeBefore.startContainer);
    expect(rangeAfter.startOffset).toBe(0);
    expect(rangeAfter.endContainer).toBe(rangeBefore.endContainer);
    expect(rangeAfter.endOffset).toBe(1);

    window.getSelection().removeAllRanges();
  });
  test("_limitSelection shrinks selection", async () => {
    const $container = br.refs.$brContainer;
    br.plugins.textSelection.textSelectionManager.options.maxProtectedWords = 5;

    sinon.stub(br.plugins.textSelection, "getPageText")
      .returns($(new DOMParser().parseFromString(FAKE_XML_MULT_LINES, "text/xml")));

    await br.plugins.textSelection.createTextLayer({ $container, page: { index: 3, width: 100, height: 100 }});

    const rangeBefore = document.createRange();
    rangeBefore.setStart($container.find(".BRwordElement")[0].firstChild, 0);
    rangeBefore.setEnd($container.find(".BRwordElement")[12].firstChild, 1);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(rangeBefore);

    br.plugins.textSelection.textSelectionManager._limitSelection();

    const rangeAfter = window.getSelection().getRangeAt(0);
    expect(rangeAfter.startContainer).toBe(rangeBefore.startContainer);
    expect(rangeAfter.endContainer).toBe($container.find(".BRwordElement")[4].firstChild);
  });

  const LONG_PRESS_DURATION = 500;
  test("calling stopPageFlip does not allow long click to flip the page", () => {
    const $container = br.refs.$brContainer;
    br.plugins.textSelection.textSelectionManager.stopPageFlip($container);
    const currIndex = br.currentIndex();
    $container.find(".BRwordElement").trigger("mousedown");
    // Waits for long press
    setTimeout(() => {
      $container.find(".BRwordElement").trigger("mousedown");
      // Waits for flipping animation
      setTimeout(() => {
        expect(br.currentIndex()).toBe(currIndex);
      }, 2000);
    }, LONG_PRESS_DURATION);
  });
});

describe("BookReaderTextFragment.fromSelection", () => {

  afterEach(() => {
    sinon.restore();
    $('.BRtextLayer').remove();
    $('.BRpage').remove();
    window.getSelection().direction = null;
  });

  test("Text fragment generation accounts for text at the end of the first page/beginning of second page", async () => {
    sinon.stub(br.plugins.textSelection, "getPageText")
      .returns($(new DOMParser().parseFromString(PAGE_ONE, "text/xml")));
    const $pageContainer1 = $("<div class='BRpagecontainer' data-page-num='12' data-index='15'></div>").appendTo(br.refs.$brContainer);
    await br.plugins.textSelection.createTextLayer({ $container: $pageContainer1, page: {index: 1, width: 100, height: 100 }});

    sinon.restore();

    sinon.stub(br.plugins.textSelection, "getPageText")
      .returns($(new DOMParser().parseFromString(PAGE_TWO, "text/xml")));
    const $pageContainer2 = $("<div class='BRpagecontainer' data-page-num='13' data-index='16'></div>").appendTo(br.refs.$brContainer);
    await br.plugins.textSelection.createTextLayer({ $container: $pageContainer2, page: {index: 2, width: 100, height: 100 }});

    Array.from($(br.refs.$brContainer).find(".BRtextLayer")).forEach((layer) => {
      layer.parentElement.classList.add("BRpage-visible");
    });

    const rangePageOne = document.createRange();
    rangePageOne.setStart($(br.refs.$brContainer).find(".BRtextLayer").find(".BRparagraphElement").find(".BRwordElement")[0].firstChild, 0);
    rangePageOne.setEnd($(br.refs.$brContainer).find(".BRtextLayer").find(".BRparagraphElement").find(".BRwordElement")[3].firstChild, 7);

    const selectionPageOne = window.getSelection();
    selectionPageOne.removeAllRanges();
    selectionPageOne.addRange(rangePageOne);

    const pageOneUrlParam = BookReaderTextFragment.fromSelection(selectionPageOne, Array.from(br.refs.$brContainer.find(".BRtextLayer")));
    expect(pageOneUrlParam.toNormalizedString()).toMatch("12:Book header test replica,-This is page");

    const rangePageTwo = document.createRange();
    rangePageTwo.setStart($($(br.refs.$brContainer).find(".BRtextLayer")[1]).find(".BRparagraphElement").find(".BRwordElement")[0].firstChild, 0);
    rangePageTwo.setEnd($($(br.refs.$brContainer).find(".BRtextLayer")[1]).find(".BRparagraphElement").find(".BRwordElement")[3].firstChild, 6);
    const selectionPageTwo = window.getSelection();
    selectionPageTwo.removeAllRanges();
    selectionPageTwo.addRange(rangePageTwo);

    const pageTwoUrlParam = BookReaderTextFragment.fromSelection(selectionPageTwo, Array.from(br.refs.$brContainer.find(".BRtextLayer")));

    expect(pageTwoUrlParam.toNormalizedString()).toMatch("13:is page one-,Book header test replica,-Currently on page");
  });

  test("Forward and Backward selection without prefix", async () => {
    const $container = $("<div class='BRpagecontainer' data-page-num='12' data-index='15'></div>").appendTo(br.refs.$brContainer);
    sinon.stub(br.plugins.textSelection, "getPageText")
      .returns($(new DOMParser().parseFromString(FAKE_XML_MULT_LINES, "text/xml")));
    await br.plugins.textSelection.createTextLayer({ $container, page: {index: 3, width: 100, height: 100 }});

    const forwardRange = document.createRange();
    forwardRange.setStart($container.find(".BRwordElement")[0].firstChild, 0);
    forwardRange.setEnd($container.find(".BRwordElement")[2].firstChild, 1);
    const backwardRange = document.createRange();
    backwardRange.setStart($container.find(".BRwordElement")[2].firstChild, 0);
    backwardRange.setEnd($container.find(".BRwordElement")[2].firstChild, 5);

    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(forwardRange);
    const forwardTest = BookReaderTextFragment.fromSelection(selection, Array.from(document.querySelectorAll('.BRtextLayer')));
    expect(forwardTest.toNormalizedString()).toMatch("way can false,-judgment be -");

    selection.removeAllRanges();
    backwardRange.collapse(false);
    selection.addRange(backwardRange);
    selection.extend(forwardRange.startContainer, 0);
    window.getSelection().direction = 'backward';
    const backwardTest = BookReaderTextFragment.fromSelection(selection, Array.from(document.querySelectorAll('.BRtextLayer')));
    expect(backwardTest.toNormalizedString()).toMatch(forwardTest.toNormalizedString());
  });

  test("Forward and Backward selection without suffix", async () => {
    const $container = $("<div class='BRpagecontainer' data-page-num='12' data-index='15'></div>").appendTo(br.refs.$brContainer);
    sinon.stub(br.plugins.textSelection, "getPageText")
      .returns($(new DOMParser().parseFromString(FAKE_XML_MULT_LINES, "text/xml")));
    await br.plugins.textSelection.createTextLayer({ $container, page: {index: 3, width: 100, height: 100 }});

    const forwardRange = document.createRange();
    forwardRange.setStart($container.find(".BRwordElement")[30].firstChild, 0);
    forwardRange.setEnd($container.find(".BRwordElement")[32].firstChild, 1);
    const backwardRange = document.createRange();
    backwardRange.setStart($container.find(".BRwordElement")[32].firstChild, 0);
    backwardRange.setEnd($container.find(".BRwordElement")[32].firstChild, 1);

    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(forwardRange);
    const forwardTest = BookReaderTextFragment.fromSelection(selection, Array.from(document.querySelectorAll('.BRtextLayer')));
    selection.removeAllRanges();
    backwardRange.collapse(false);
    selection.addRange(backwardRange);
    selection.extend(forwardRange.startContainer, 0);
    selection.direction = 'backward';

    const backwardTest = BookReaderTextFragment.fromSelection(selection, Array.from(document.querySelectorAll('.BRtextLayer')));

    expect(forwardTest.toNormalizedString()).toMatch("12:our souls a waxen tablet of-,various qualities lastWord");
    expect(backwardTest.toNormalizedString()).toMatch(forwardTest.toNormalizedString());
  });

  test("Handle start/end word with space before/after meaningful text content", async () => {
    const $container = $("<div class='BRpagecontainer' data-page-num='12' data-index='15'></div>").appendTo(br.refs.$brContainer);
    sinon.stub(br.plugins.textSelection, "getPageText")
      .returns($(new DOMParser().parseFromString(FAKE_XML_MULT_LINES, "text/xml")));
    await br.plugins.textSelection.createTextLayer({ $container, page: {index: 1, width: 100, height: 100 }});

    const startWordRange = document.createRange();
    startWordRange.setStart($container.find(".BRwordElement")[1].firstChild, 3);
    startWordRange.setEnd($container.find(".BRwordElement")[6].firstChild, 4);

    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(startWordRange);
    const startingSpaceTextFragmentUrl = BookReaderTextFragment.fromSelection(selection, Array.from(document.querySelectorAll('.BRtextLayer')));
    expect(startingSpaceTextFragmentUrl.toNormalizedString()).toBe(`12:way-,can false judgment be - formed.,-There remains another mode`);

    const endWordRange = document.createRange();
    endWordRange.setStart($container.find(".BRwordElement")[1].firstChild, 0);
    endWordRange.setEnd($container.find(".BRwordElement")[6].firstChild, 0);

    selection.removeAllRanges();
    selection.addRange(endWordRange);
    const endingSpaceTextFragmentUrl = BookReaderTextFragment.fromSelection(selection, Array.from(document.querySelectorAll('.BRtextLayer')));

    expect(endingSpaceTextFragmentUrl.toNormalizedString()).toBe("12:way-,can false judgment be -,-formed. There remains another");
  });

  test("Handle range end node not text node", async () => {
    const $container = $("<div class='BRpagecontainer' data-page-num='12' data-index='15'></div>").appendTo(br.refs.$brContainer);
    sinon.stub(br.plugins.textSelection, "getPageText")
      .returns($(new DOMParser().parseFromString(FAKE_XML_MULT_LINES, "text/xml")));
    await br.plugins.textSelection.createTextLayer({ $container, page: {index: 1, width: 100, height: 100 }});

    const range = document.createRange();
    range.setStart($container.find(".BRwordElement")[8].firstChild, 0);
    range.setEnd($container.find(".BRlineElement")[1].firstChild, 0);

    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    const startingSpaceTextFragmentUrl = BookReaderTextFragment.fromSelection(selection, Array.from(document.querySelectorAll('.BRtextLayer')));
    expect(startingSpaceTextFragmentUrl.toNormalizedString()).toBe("12:- formed. There-,remains an,-other mode in");
  });

  test("Commas in text selection are replaced with spaces", async () => {
    const $container = $("<div class='BRpagecontainer' data-page-num='12' data-index='15'></div>").appendTo(br.refs.$brContainer);
    sinon.stub(br.plugins.textSelection, "getPageText")
      .returns($(new DOMParser().parseFromString(MULTIPLE_REPEAT_LINES, "text/xml")));
    await br.plugins.textSelection.createTextLayer({ $container, page: {index: 1, width: 100, height: 100 }});

    const rangeIncludesComma = document.createRange();
    rangeIncludesComma.setStart(
      $($container.find('.BRparagraphElement')[0]).find(".BRwordElement")[0].firstChild, 0);
    rangeIncludesComma.setEnd($($container.find('.BRparagraphElement')[0]).find(".BRwordElement")[4].firstChild, 0);

    const commaSelection = window.getSelection();
    commaSelection.removeAllRanges();
    commaSelection.addRange(rangeIncludesComma);
    const commaTextFragmentUrl = BookReaderTextFragment.fromSelection(commaSelection, Array.from(document.querySelectorAll('.BRtextLayer')));

    expect(commaTextFragmentUrl.toNormalizedString()).not.toContain("mixture,");
    expect(commaTextFragmentUrl.toNormalizedString()).toContain("mixture which");
  });

  test("Should be able to differentiate overlapping matches", async () => {
    const $container = $("<div class='BRpagecontainer' data-page-num='12' data-index='15'></div>").appendTo(br.refs.$brContainer);
    sinon.stub(br.plugins.textSelection, "getPageText")
      .returns($(new DOMParser().parseFromString(MULTIPLE_REPEAT_LINES, "text/xml")));
    await br.plugins.textSelection.createTextLayer({ $container, page: {index: 1, width: 100, height: 100 }});

    const rangeBefore = document.createRange();
    rangeBefore.setStart($($container.find('.BRparagraphElement')[1]).find(".BRwordElement")[0].firstChild, 0);
    rangeBefore.setEnd($($container.find('.BRparagraphElement')[1]).find(".BRwordElement")[1].firstChild, 2);

    const sameKeyHighlightRange = document.createRange();
    sameKeyHighlightRange.setStart($($container.find('.BRparagraphElement')[0]).find(".BRwordElement")[0].firstChild, 0);
    sameKeyHighlightRange.setEnd($($container.find('.BRparagraphElement')[0]).find(".BRwordElement")[12].firstChild, 2);

    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(rangeBefore);
    const multipleHighlights = BookReaderTextFragment.fromSelection(selection, Array.from(document.querySelectorAll('.BRtextLayer')));

    selection.removeAllRanges();
    selection.addRange(sameKeyHighlightRange);
    const similarHighlight = BookReaderTextFragment.fromSelection(selection, Array.from(document.querySelectorAll('.BRtextLayer')));

    expect(multipleHighlights.toNormalizedString()).toBe(`12:is quite distinctive.”-,“That is,-easily got.” “That`);
    expect(multipleHighlights.toNormalizedString()).not.toBe(similarHighlight.toNormalizedString());
  });

  test("Create text fragment without spanning multiple new lines", async () => {
    const $container = $("<div class='BRpagecontainer' data-page-num='12' data-index='15'></div>").appendTo(br.refs.$brContainer);
    sinon.stub(br.plugins.textSelection, "getPageText")
      .returns($(new DOMParser().parseFromString(FAKE_DIALOGUE, "text/xml")));
    await br.plugins.textSelection.createTextLayer({ $container, page: {index: 1, width: 100, height: 100 }});

    const rangeBefore = document.createRange();

    rangeBefore.setStart($($container.find(".BRparagraphElement")[1]).find(".BRwordElement")[0].firstChild, 0);
    rangeBefore.setEnd($($container.find(".BRparagraphElement")[1]).find(".BRwordElement")[2].firstChild, 6);

    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(rangeBefore);

    const multiLineBehavior = BookReaderTextFragment.fromSelection(selection, Array.from(document.querySelectorAll('.BRtextLayer')));
    // “Stolen.”-,“My own seal.”,-“Imitated.”
    expect(multiLineBehavior.toNormalizedString()).toMatch("12:“Stolen.”-,“My own seal.”,-“Imitated.”");
  });

  test("Prefix extended when < 3 words for suffix", async () => {
    const $container = $("<div class='BRpagecontainer' data-page-num='12' data-index='15'></div>").appendTo(br.refs.$brContainer);
    sinon.stub(br.plugins.textSelection, "getPageText")
      .returns($(new DOMParser().parseFromString(FAKE_DIALOGUE, "text/xml")));
    await br.plugins.textSelection.createTextLayer({ $container, page: {index: 1, width: 100, height: 100 }});

    const rangeBefore = document.createRange();
    rangeBefore.setStart($($container.find(".BRparagraphElement")[6]).find(".BRwordElement")[0].firstChild, 0);
    rangeBefore.setEnd($($container.find(".BRparagraphElement")[6]).find(".BRwordElement")[1].firstChild, 3);

    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(rangeBefore);

    // “My photograph.” “Bought.” “My photograph.”-,“My own,-seal.”
    const endShortSuffix = BookReaderTextFragment.fromSelection(selection, Array.from(document.querySelectorAll('.BRtextLayer')));

    expect(endShortSuffix.toNormalizedString()).toMatch("12:“My photograph.” “Bought.” “My photograph.”-,“My own,-seal.”");
  });

  test("Able to match one non-unique highlighted word", async() => {
    const $container = $("<div class='BRpagecontainer' data-page-num='12' data-index='15'></div>").appendTo(br.refs.$brContainer);
    sinon.stub(br.plugins.textSelection, "getPageText")
      .returns($(new DOMParser().parseFromString(FAKE_DIALOGUE, "text/xml")));
    await br.plugins.textSelection.createTextLayer({ $container, page: {index: 1, width: 100, height: 100 }});

    const rangeBefore = document.createRange();
    rangeBefore.setStart($($container.find(".BRparagraphElement")[3]).find(".BRwordElement")[0].firstChild, 0);
    rangeBefore.setEnd($($container.find(".BRparagraphElement")[3]).find(".BRwordElement")[0].firstChild, 3);

    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(rangeBefore);

    // own seal. “Imitated.”-, “My,-photograph.”
    const singleTextFragment = BookReaderTextFragment.fromSelection(selection, Array.from(document.querySelectorAll('.BRtextLayer')));

    expect(singleTextFragment.toNormalizedString()).toMatch("12:own seal.” “Imitated.”-,“My,-photograph.” “Bought.” “My");
  });
});

describe('BookReaderTextFragment.fromString', () => {
  test('parses all fields and decodes encoded values', () => {
    const book = {
      getPageIndex: sinon.stub().withArgs('12').returns(42),
    };

    const fragment = BookReaderTextFragment.fromString(
      '12:before text-,quoted text,-after text',
      book,
      7,
    );

    expect(fragment.pageNumber).toBe('12');
    expect(fragment.pageIndex).toBe(42);
    expect(fragment.prefix).toBe('before text');
    expect(fragment.quote).toBe('quoted text');
    expect(fragment.suffix).toBe('after text');
  });

  test('uses fallback page index when page number is omitted', () => {
    const book = {
      getPageIndex: sinon.stub(),
    };

    const fragment = BookReaderTextFragment.fromString('just a quote', book, 9);

    expect(book.getPageIndex.called).toBe(false);
    expect(fragment.pageNumber).toBeNull();
    expect(fragment.pageIndex).toBe(9);
    expect(fragment.prefix).toBeNull();
    expect(fragment.quote).toBe('just a quote');
    expect(fragment.suffix).toBeNull();
  });

  test('throws when page number exists but no page index can be resolved', () => {
    const book = {
      getPageIndex: sinon.stub().withArgs('missing').returns(undefined),
    };

    expect(() => BookReaderTextFragment.fromString('missing:quote', book, 3))
      .toThrow('Could not determine page index for text fragment with page number missing');
  });

  test('parses quoteStart/quoteEnd quote region', () => {
    const book = {
      getPageIndex: sinon.stub().withArgs('12').returns(42),
    };

    const fragment = BookReaderTextFragment.fromString(
      '12:before text-,The quick brown,the lazy dog,-after text',
      book,
      7,
    );

    expect(fragment.pageNumber).toBe('12');
    expect(fragment.pageIndex).toBe(42);
    expect(fragment.prefix).toBe('before text');
    expect(fragment.quote).toBeNull();
    expect(fragment.quoteStart).toBe('The quick brown');
    expect(fragment.quoteEnd).toBe('the lazy dog');
    expect(fragment.suffix).toBe('after text');
  });

  test('throws when quote region has more than one separator comma', () => {
    const book = {
      getPageIndex: sinon.stub().withArgs('12').returns(42),
    };

    expect(() => BookReaderTextFragment.fromString('12:a,b,c', book, 7))
      .toThrow('Invalid text fragment quote format: 12:a,b,c');
  });
});

describe('BookReaderTextFragment.toNormalizedString', () => {
  test('serializes short quote as full quote', () => {
    const fragment = new BookReaderTextFragment({
      pageNumber: '12',
      pageIndex: 5,
      prefix: 'before text',
      quote: 'short quote',
      suffix: 'after text',
    });

    expect(fragment.toNormalizedString()).toBe('12:before text-,short quote,-after text');
  });

  test('serializes long quote as quoteStart/quoteEnd', () => {
    const fragment = new BookReaderTextFragment({
      pageNumber: '12',
      pageIndex: 5,
      prefix: 'before text',
      quote: 'alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omicron pi rho sigma tau',
      suffix: 'after text',
    });

    expect(fragment.toNormalizedString()).toBe('12:before text-,alpha beta gamma,rho sigma tau,-after text');
  });

  test('serializes long quote with fewer than 6 words as full quote', () => {
    const fragment = new BookReaderTextFragment({
      pageNumber: '12',
      pageIndex: 5,
      prefix: 'before text',
      quote: 'antidisestablishmentarianism supercalifragilisticexpialidocious pneumonoultramicroscopicsilicovolcanoconiosis hippopotomonstrosesquipedaliophobia floccinaucinihilipilification',
      suffix: 'after text',
    });

    expect(fragment.toNormalizedString()).toBe('12:before text-,antidisestablishmentarianism supercalifragilisticexpialidocious pneumonoultramicroscopicsilicovolcanoconiosis hippopotomonstrosesquipedaliophobia floccinaucinihilipilification,-after text');
  });

  test('serializes explicit quoteStart/quoteEnd when quote is missing', () => {
    const fragment = new BookReaderTextFragment({
      pageNumber: '12',
      pageIndex: 5,
      prefix: null,
      quoteStart: 'The quick brown',
      quoteEnd: 'the lazy dog',
      suffix: null,
    });

    expect(fragment.toNormalizedString()).toBe('12:The quick brown,the lazy dog');
  });
});


describe('BookReaderTextFragment.toUrl', () => {
  const book = { getPageIndex: (pageNum) => (pageNum === '12' ? 42 : undefined) };

  afterEach(() => {
    window.history.pushState({}, '', '/');
  });

  test('round trips text containing URL-special characters', () => {
    const fragment = new BookReaderTextFragment({
      pageNumber: '12',
      pageIndex: 42,
      prefix: 'before 100% & more',
      quote: 'a%41 b+c &x=y “quoted” #hash',
      suffix: 'after 50% of it',
    });

    const url = new URL(fragment.toUrl());
    const parsed = BookReaderTextFragment.fromString(url.searchParams.get('text'), book, 0);

    expect(parsed.pageNumber).toBe('12');
    expect(parsed.pageIndex).toBe(42);
    expect(parsed.prefix).toBe('before 100% & more');
    expect(parsed.quote).toBe('a%41 b+c &x=y “quoted” #hash');
    expect(parsed.suffix).toBe('after 50% of it');
  });

  test('history mode: points at the fragment page in the path, dropping everything after /page/', () => {
    window.history.pushState({}, '', '/details/foo/page/3/mode/2up');
    const fragment = new BookReaderTextFragment({
      pageNumber: '12', pageIndex: 42, prefix: null, quote: 'hello', suffix: null,
    });

    const url = new URL(fragment.toUrl());
    expect(url.pathname).toBe('/details/foo/page/12');
    expect(url.hash).toBe('');
  });

  test('hash mode: points at the fragment page in the hash and leaves the path alone', () => {
    window.history.pushState({}, '', '/details/foo#page/4/mode/1up');
    const fragment = new BookReaderTextFragment({
      pageNumber: '12', pageIndex: 42, prefix: null, quote: 'hello', suffix: null,
    });

    const url = new URL(fragment.toUrl());
    expect(url.pathname).toBe('/details/foo');
    expect(url.hash).toBe('#page/12');
  });

  test('url-encodes the page number in the path and hash', () => {
    const fragment = new BookReaderTextFragment({
      pageNumber: '1/2 #a', pageIndex: 42, prefix: null, quote: 'hello', suffix: null,
    });

    window.history.pushState({}, '', '/details/foo/page/3');
    expect(new URL(fragment.toUrl()).pathname).toBe('/details/foo/page/1%2F2%20%23a');

    window.history.pushState({}, '', '/details/foo#page/3');
    expect(new URL(fragment.toUrl()).hash).toBe('#page/1%2F2%20%23a');
  });

  test('strips existing query params and only includes the text param', () => {
    window.history.pushState({}, '', '/details/foo?q=cats&view=theater&text=old');
    const fragment = new BookReaderTextFragment({
      pageNumber: '12', pageIndex: 42, prefix: null, quote: 'hello', suffix: null,
    });

    const params = new URL(fragment.toUrl()).searchParams;
    expect([...params.keys()]).toEqual(['text']);
    expect(params.get('text')).toBe('12:hello');
  });

  test('falls back to n<pageIndex> when there is no page number', () => {
    window.history.pushState({}, '', '/details/foo/page/3');
    const fragment = new BookReaderTextFragment({
      pageNumber: null, pageIndex: 7, prefix: null, quote: 'hello', suffix: null,
    });

    expect(new URL(fragment.toUrl()).pathname).toBe('/details/foo/page/n7');
  });

  test('history mode: adds /page/X when the path has no /page/ segment', () => {
    window.history.pushState({}, '', '/details/foo/');
    const fragment = new BookReaderTextFragment({
      pageNumber: '12', pageIndex: 42, prefix: null, quote: 'hello', suffix: null,
    });

    const url = new URL(fragment.toUrl());
    expect(url.pathname).toBe('/details/foo/page/12');
    expect(url.hash).toBe('');
  });
});

describe("getFirstWords and getLastWords tests", () => {
  test("Handles empty string", () => {
    expect(getFirstWords(3, "")).toBe("");
    expect(getLastWords(3, "")).toBe("");
  });

  test("Handles string with less than 3 words", () => {
    expect(getFirstWords(3, "Hello world")).toBe("Hello world");
    expect(getLastWords(3, "Hello world")).toBe("Hello world");
  });

  test("Handles string with more than 3 words", () => {
    expect(getFirstWords(3, "Hello world this is a test")).toBe("Hello world this");
    expect(getLastWords(3, "Hello world this is a test")).toBe("is a test");
  });

  test("Handles string with punctuation", () => {
    expect(getFirstWords(3, "Hello, world! This is a test.")).toBe("Hello, world! This");
    expect(getLastWords(3, "Hello, world! This is a test.")).toBe("is a test.");
  });
});

describe('treeWalkRange', () => {
  const tree = $(FAKE_XML_MULT_LINES);

  test('handles empty', () => {
    const r = new Range();
    r.setStart(tree[0], 0);
    r.setEnd(tree[0], 0);
    const result = Array.from(treeWalkRange(r));
    expect(result).toHaveLength(1);
    expect(result[0]).toBe(tree[0]);
  });

  test('Words on same line', () => {
    const start = tree.find('WORD')[2];
    const end = tree.find('WORD')[3];
    const r = new Range();
    r.setStart(start.firstChild, 0);
    r.setEnd(end.firstChild, 0);
    // Use first child so we hit the text nodes
    const result = Array.from(treeWalkRange(r));
    expect(result).toHaveLength(5);
    expect(result[0].nodeType).toBe(Node.TEXT_NODE);
    expect(result[0].textContent).toBe('false ');
    expect(result[1]).toBe(start);
    // Whitespace
    expect(result[2].nodeType).toBe(Node.TEXT_NODE);
    expect(result[2].textContent).toMatch(/^\s*$/);
    expect(result[3]).toBe(end);
    expect(result[4].nodeType).toBe(Node.TEXT_NODE);
    expect(result[4].textContent).toBe('judgment ');
  });

  test('Words on different lines', () => {
    const start = tree.find('WORD')[2];
    const end = tree.find('WORD')[19];
    const r = new Range();
    r.setStart(start.firstChild, 0);
    r.setEnd(end.firstChild, 0);
    const result = Array.from(treeWalkRange(r));
    // Expect two LINES in result
    expect(result.filter(x => x.nodeName == 'LINE')).toHaveLength(2);
    // Expect 18 WORDs in result
    expect(result.filter(x => x.nodeName == 'WORD')).toHaveLength(18);
    // First word should be the start word
    expect(result[0].parentElement).toBe(start);
    expect(result[0].textContent).toBe('false ');
    // Last word should be the end word
    expect(result[result.length - 1].parentElement).toBe(end);
    expect(result[result.length - 1].textContent).toBe('Suppose');
  });

  test('Handles filter=text', () => {
    const start = tree.find('WORD')[2];
    const end = tree.find('WORD')[4];
    const r = new Range();
    r.setStart(start, 0);
    r.setEnd(end, 0);
    const result = Array.from(treeWalkRange(r, 'text'));
    expect(result).toHaveLength(4);
    expect(result.map(r => r.nodeType).every(type => type === Node.TEXT_NODE)).toBe(true);
    expect(result[0].textContent).toBe('false ');
    expect(result[1].textContent).toMatch(/^\s*$/);
    expect(result[2].textContent).toBe('judgment ');
    expect(result[3].textContent).toMatch(/^\s*$/);
  });

  test('Handles filter=element', () => {
    const start = tree.find('WORD')[2];
    const end = tree.find('WORD')[4];
    const r = new Range();
    r.setStart(start, 0);
    r.setEnd(end, 0);
    const result = Array.from(treeWalkRange(r, 'element'));
    expect(result).toHaveLength(3);
    expect(result.map(r => r.nodeType).every(type => type === Node.ELEMENT_NODE)).toBe(true);
    expect(result[0].textContent).toBe('false ');
    expect(result[1].textContent).toMatch('judgment ');
    expect(result[2].textContent).toMatch('be, ');
  });
});

describe('replaceTextFragmentDelimiters', () => {
  test('replaces colon delimiter with space', () => {
    expect(replaceTextFragmentDelimiters('page:text')).toBe('page text');
  });

  test('replaces -,  and ,- delimiters with spaces', () => {
    expect(replaceTextFragmentDelimiters('prefix-,quote,-suffix')).toBe('prefix  quote  suffix');
  });

  test('replaces standalone comma delimiter with space', () => {
    expect(replaceTextFragmentDelimiters('start,end')).toBe('start end');
  });

  test('does not collapse multiple whitespace into a single space', () => {
    expect(replaceTextFragmentDelimiters('hello   world')).toBe('hello   world');
  });

  test('returns unchanged string when no delimiters present', () => {
    expect(replaceTextFragmentDelimiters('plain text here')).toBe('plain text here');
  });

  test('handles empty string', () => {
    expect(replaceTextFragmentDelimiters('')).toBe('');
  });
});

describe('BookReaderTextFragment.toRegExp and findRangeForRegExp', () => {
  afterEach(() => {
    sinon.restore();
    $('.BRtextLayer').remove();
  });

  test('includes context text when requested', () => {
    const quote = new BookReaderTextFragment({
      prefix: 'Before',
      quote: 'middle',
      quoteStart: null,
      quoteEnd: null,
      suffix: 'After',
      pageNumber: null,
      pageIndex: 0,
    });

    const nonContextRegex = quote.toRegExp({ context: false });
    const contextRegex = quote.toRegExp({ context: true });

    expect(nonContextRegex.test('middle')).toBe(true);
    expect(nonContextRegex.test('Before middle After')).toBe(true);
    expect(contextRegex.test('Before middle After')).toBe(true);
    expect(contextRegex.test('middle')).toBe(false);
  });

  test('finds single quote matches as ranges', async () => {
    const $container = $("<div class='BRpagecontainer' data-page-num='12' data-index='15'></div>").appendTo(br.refs.$brContainer);
    sinon.stub(br.plugins.textSelection, 'getPageText')
      .returns($(new DOMParser().parseFromString(FAKE_DIALOGUE, 'text/xml')));
    await br.plugins.textSelection.createTextLayer({ $container, page: {index: 1, width: 100, height: 100 }});

    const normalize = replaceTextFragmentDelimiters;
    const textLayer = $container.find('.BRtextLayer')[0];

    // Create a range that encompasses the entire text content
    const firstPageNode = getFirstMostNode(textLayer);
    const lastPageNode = getLastMostNode(textLayer);
    const wholePageRange = new Range();
    wholePageRange.setStart(firstPageNode, 0);
    wholePageRange.setEnd(lastPageNode, lastPageNode.textContent.length);
    const textNodes = Array.from(genFilter(treeWalkRange(wholePageRange, 'text'), isBRVisibleTextNode));
    const tf = BookReaderTextFragment.fromString('“My own seal.”', null, 0);

    const range = findRangeForRegExp(
      tf.toRegExp(),
      wholePageRange,
      textNodes,
      { normalize },
    );

    expect(range).toBeTruthy();
    expect(range[0].toString().replace(/\s+/g, ' ').trim()).toBe('“My own seal.”');
  });
});

describe('select menu layout', () => {
  /** @param {boolean} hoverNone whether `(any-hover: none)` matches */
  function stubAnyHoverNone(hoverNone) {
    window.matchMedia = sinon.stub()
      .withArgs('(any-hover: none)')
      .returns(/** @type {MediaQueryList} */ ({ matches: hoverNone }));
  }

  afterEach(() => {
    sinon.restore();
    delete window.matchMedia;
    delete br.plugins.experiments;
    br.plugins.textSelection.textSelectionManager.hideSelectMenu();
  });

  test('uses the bar on touch-only devices', () => {
    stubAnyHoverNone(true);
    expect(chooseSelectMenuLayout()).toBe('bar');
  });

  test('floats by the selection on devices that can hover', () => {
    stubAnyHoverNone(false);
    expect(chooseSelectMenuLayout()).toBe('floating');
  });

  test('puts the bar in the footer', async () => {
    stubAnyHoverNone(true);
    br.plugins.experiments = /** @type {any} */ ({ isEnabled: () => true });
    const { textSelectionManager } = br.plugins.textSelection;
    const { selectMenu } = textSelectionManager;
    textSelectionManager.showSelectMenu();
    await selectMenu.updateComplete;

    expect(selectMenu.parentElement).toBe(br.refs.$BRfooter[0]);
    expect(selectMenu.getAttribute('layout')).toBe('bar');
    expect(selectMenu.open).toBe(true);
    expect(selectMenu.style.top).toBe('');
  });

  test('puts the floating menu in the body', () => {
    const { textSelectionManager } = br.plugins.textSelection;
    textSelectionManager.selectMenu.layout = 'bar';
    textSelectionManager.placeSelectMenu();
    textSelectionManager.selectMenu.layout = 'floating';
    textSelectionManager.placeSelectMenu();
    expect(textSelectionManager.selectMenu.parentElement).toBe(document.body);
  });
});
