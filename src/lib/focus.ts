/** The id of the page's `<main>` region (set in the root layout). */
export const MAIN_CONTENT_ID = 'main-content';

/**
 * Hand keyboard focus back when a dialog closes: to the control that opened
 * it or, when that control has left the page, to the main region so focus is
 * not dropped on `<body>`.
 */
export function restoreFocus(opener: HTMLElement | null): void {
  const main = document.getElementById(MAIN_CONTENT_ID);
  if (opener?.isConnected && opener !== main) {
    opener.focus();
    return;
  }
  // Focus rests on <body> once the dialog is gone. Anywhere else, something
  // has taken it already (an autofocused field, say): leave it there.
  if (document.activeElement !== document.body) return;
  // The main region is taller than the screen; focusing it must not scroll the page.
  main?.focus({ preventScroll: true });
}
