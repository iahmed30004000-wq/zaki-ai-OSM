/**
 * A PAGE ACTS FOR THE STORE IT WAS DRAWN FOR (audit F-08 · A-123).
 *
 * The chosen store is one signed cookie for the whole browser, not for a tab. A second tab that picks another store moves every
 * request of the first one — which still shows the first store's name and currency — to the other store. So a page says which store
 * it was drawn for in this header on what it WRITES, and `requireContext` refuses (409 `STORE_CHANGED`) when the cookie says another.
 * A request with no header (the «Zaki Orders» app, jobs, webhooks, bearer callers) is judged as it always was.
 */
export const STORE_HEADER = 'x-zaki-store';

/** The sentence a tab says when its store was changed elsewhere; the shell adds a reload button. */
export const STORE_CHANGED_AR = 'تغيّر المتجر في نافذة أخرى — حمّل الصفحة من جديد قبل ما تكمل.';
export const STORE_CHANGED_CODE = 'STORE_CHANGED';

/** The window event `apiFetch` raises when the server said `STORE_CHANGED`; the shell listens and draws the notice. */
export const STORE_CHANGED_EVENT = 'zaki:store-changed';
