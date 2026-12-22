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
 * Mock lending states. `adminMode` adds `?admin=1` to the URL, which the bar
 * requires (along with `isAdmin`) to show admin access mode.
 * @type {Record<string, { userid: string | null, status: object, barType?: string, adminMode?: boolean }>}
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
  'Checked out for 14 days': {
    userid: '@demo-user',
    status: { available_lendable_copies: 0, available_browsable_copies: 0, user_has_borrowed: true, daysLeftOnLoan: 14, loanCount: 1 },
  },
  'Admin checked out': {
    userid: '@demo-admin',
    adminMode: true,
    status: { isAdmin: true },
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
export function showLendingBar(stateName) {
  const { userid, status, barType = 'action', adminMode = false } = LENDING_BAR_STATES[stateName];
  setAdminModeParam(adminMode);
  const wrapper = document.querySelector('#IABookReaderMessageWrapper');
  const bar = wrapper.querySelector('ia-book-actions') || document.createElement('ia-book-actions');
  bar.userid = userid;
  bar.identifier = window.br?.bookId;
  bar.bookTitle = window.br?.bookTitle;
  bar.bwbPurchaseUrl = 'https://www.betterworldbooks.com/';
  bar.barType = barType;
  bar.lendingStatus = { ...BASE_LENDING_STATUS, ...status, userid };
  bar.classList.add('focus-on-child-only');
  // A mock state isn't a real loan, so it mustn't re-init BookReader the way the
  // archive.org-injected bar's callback does
  bar.lendingBarPostInit = () => {};
  // Nor poll archive.org for page access tokens, which fails without a real loan
  // and resets the bar
  bar.startLoanTokenPoller = () => {};
  wrapper.append(bar);
  wrapper.style.display = '';
}

export function hideLendingBar() {
  const wrapper = document.querySelector('#IABookReaderMessageWrapper');
  wrapper.querySelector('ia-book-actions')?.remove();
  wrapper.style.display = 'none';
  setAdminModeParam(false);
}

/** @param {boolean} adminMode */
function setAdminModeParam(adminMode) {
  const url = new URL(location.href);
  if (adminMode) url.searchParams.set('admin', '1');
  else url.searchParams.delete('admin');
  history.replaceState(history.state, '', url);
}
