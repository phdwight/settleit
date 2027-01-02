On the dev server the service worker keeps serving the old bundle after a code change; clear Cache Storage for the localhost origin before judging a change in the browser.

`ServiceWorkerRegistration` registers `sw.js` in development too, and `sw.js` serves everything under `/_next/static/` cache-first. Dev chunk names are not content-hashed (for example `src_app_page_tsx_….js` keeps its name across edits), so once the page has loaded under the worker, a reload returns the cached chunk and the edit appears not to have taken effect, even though Jest and `tsc` see the new code.

What to do when a change does not show up at `localhost`:

1. Confirm it is this: `navigator.serviceWorker.controller` is set and `caches.keys()` lists `settleit-vNN` holding `/_next/static/chunks/…` entries.
2. In that tab only, unregister the worker and delete the caches, then reload. `localStorage` (the events) is untouched by this.

Why it matters: without this check the natural next step is to re-edit code that is already correct. It bit the Share summary work: the browser kept showing the first version of a message after the source, tests and type-check had all moved on. This is a dev-only effect; production bundles are content-hashed.
