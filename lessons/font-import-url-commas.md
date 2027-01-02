Commas in the Google Fonts `@import` URL must be written as `%2C`; with literal commas `next build` drops the whole import and every web font with it, without a warning.

The first line of [src/app/globals.css](../src/app/globals.css) imports Inter, JetBrains Mono and Bricolage Grotesque from Google Fonts. Bricolage Grotesque needs several axes (`opsz,wdth,wght@12..96,75,800`), which puts commas in the URL. With Next.js 16.5.3 (Turbopack) a URL with literal commas makes the production build emit CSS with no `@import` at all: the site falls back to system fonts on every screen. The dev server, Jest, `tsc`, ESLint and the build's exit code all look fine, so nothing flags it.

What to do:

1. Percent-encode the commas (`opsz%2Cwdth%2Cwght@12..96%2C75%2C800`). Google Fonts answers the encoded URL with the same faces. The `..` range and the `;` weight lists are fine as they are.
2. After any edit to that line, check the built CSS, not the dev server: `npm run build`, then `grep -rl fonts.googleapis out/_next` must list a CSS file.
3. In the browser, `document.fonts.check()` is not proof a font loaded: it returns `true` for a family that was never requested. List `document.fonts` entries whose `status` is `loaded` instead.

Why it matters: the welcome banner was first judged on the dev server, where the fallback font hid the problem; an independent review of the built output caught that production had lost all three fonts.
