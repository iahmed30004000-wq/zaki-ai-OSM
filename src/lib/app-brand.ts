/**
 * THE APP'S NAME AND ITS LINE, FROM ONE PLACE.
 *
 * «Zaki OMS» and the Arabic line under it are drawn by the sidebar, the
 * sign-in / register / password screens, the tab title, the installed app's
 * title, the passkey and the authenticator label. They used to be typed in
 * each — which is how «Zaki AI OMS» outlived its rename in four of them.
 * There is no «system name» setting in the app; this file IS the source.
 *
 * Two static files cannot import it — `public/manifest.webmanifest` and
 * `public/offline.html` — so `app-brand.test.ts` holds them to the same
 * words.
 */

/** The wordmark in two pieces: the second is the one drawn in the accent colour. */
export const APP_NAME_LEAD = 'Zaki';
export const APP_NAME_ACCENT = 'OMS';

/** What the name reads as when it is plain text (a title, a label). */
export const APP_NAME = `${APP_NAME_LEAD} ${APP_NAME_ACCENT}`;

/** The line under the wordmark. Arabic: it is a sentence, not a Latin tagline. */
export const APP_TAGLINE = 'مدير الطلبات';
