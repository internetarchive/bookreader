/**
 * Demo controls for the archive.org lending bar (<ia-book-actions>, loaded from
 * BookReader/demo/ia-book-actions.js). On archive.org, BookReaderJSIAinit
 * injects it into #IABookReaderMessageWrapper for lendable books.
 */

/** Mirrors the lendingStatus shape BookReaderJSIAinit passes to the bar */
const BASE_LENDING_STATUS = {
  is_lendable: true,
  is_printdisabled: false,
  is_readable: false,
  is_login_required: false,
  max_lendable_copies: 1,
  available_lendable_copies: 1,
  max_browsable_copies: 1,
  available_browsable_copies: 1,
  max_borrowable_copies: 0,
  available_borrowable_copies: 0,
  users_on_waitlist: 0,
  available_to_browse: false,
  available_to_borrow: false,
  available_to_waitlist: false,
  user_is_printdisabled: false,
  user_loan_count: 0,
  user_at_max_loans: false,
  user_has_browsed: false,
  user_has_borrowed: false,
  user_loan_record: [],
  user_on_waitlist: false,
  user_can_claim_waitlist: false,
  user_has_acs_borrowed: false,
  isAdmin: false,
  isPrintDisabledOnly: false,
  loanCount: 0,
  maxLoans: 10,
};

/**
 * Lending states that don't start a loan, since an active loan polls
 * archive.org for page access tokens.
 */
export const LENDING_BAR_STATES = {
  'Available for 1 hour (logged out)': {
    userid: null,
    status: { available_to_browse: true },
  },
  'Available for 1 hour or 14 days': {
    userid: '@demo-user',
    status: { available_to_browse: true, available_to_borrow: true },
  },
  'Borrowed by another patron, waitlist open': {
    userid: '@demo-user',
    status: { available_lendable_copies: 0, available_browsable_copies: 0, available_to_waitlist: true, users_on_waitlist: 3 },
  },
  'User is on the waitlist': {
    userid: '@demo-user',
    status: { available_lendable_copies: 0, available_browsable_copies: 0, user_on_waitlist: true, users_on_waitlist: 3 },
  },
  'Print-disabled access only': {
    userid: null,
    status: { is_lendable: false, is_printdisabled: true, max_lendable_copies: 0, available_lendable_copies: 0, max_browsable_copies: 0, available_browsable_copies: 0, isPrintDisabledOnly: true },
  },
  'Title only (embed)': {
    userid: null,
    barType: 'title',
    status: {},
  },
};

/**
 * Shows the lending bar in a mock state, without re-initializing BookReader.
 * @param {keyof LENDING_BAR_STATES} stateName
 */
export async function showLendingBar(stateName) {
  const { userid, status, barType = 'action' } = LENDING_BAR_STATES[stateName];
  const wrapper = document.querySelector('#IABookReaderMessageWrapper');
  const bar = wrapper.querySelector('ia-book-actions') || document.createElement('ia-book-actions');
  bar.userid = userid;
  bar.identifier = window.br?.bookId;
  bar.bookTitle = window.br?.bookTitle;
  bar.bwbPurchaseUrl = 'https://www.betterworldbooks.com/';
  bar.barType = barType;
  bar.lendingStatus = { ...BASE_LENDING_STATUS, ...status, userid };
  bar.classList.add('focus-on-child-only');
  wrapper.append(bar);
  wrapper.style.display = '';
  await bar.updateComplete;
  await refreshHeaderHeight();
}

export async function hideLendingBar() {
  const wrapper = document.querySelector('#IABookReaderMessageWrapper');
  wrapper.querySelector('ia-book-actions')?.remove();
  wrapper.style.display = 'none';
  await refreshHeaderHeight();
}

/**
 * iaux-item-navigator pins its header slot to the header's height as of its
 * last render, so it must re-render when the bar appears or disappears.
 */
async function refreshHeaderHeight() {
  const navigator = document.querySelector('ia-bookreader').shadowRoot.querySelector('iaux-item-navigator');
  navigator.requestUpdate();
  await navigator.updateComplete;
  window.br?.resize();
}
