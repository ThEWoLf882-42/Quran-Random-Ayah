# Random Ayah

Open `index.html` in a browser. It needs no server and no internet. Hosted over https (for example on Vercel), it can also be installed on a phone and used fully offline.

## Host on Vercel

It is a plain static site with no build step. `vercel.json` sets cache headers, and `.vercelignore` leaves out `scripts/`.

- **CLI:** in this folder run `npx vercel` (first time: log in and accept the defaults), then `npx vercel --prod`.
- **GitHub:** push this folder to a repo, then in Vercel choose *Add New → Project → Import*. Framework preset: **Other**. Leave the build command empty and the output directory as the root.

Any static host works the same way (Netlify, GitHub Pages, Cloudflare Pages).

## Use it offline on a phone

1. Open the https link on the phone once while online. The service worker (`sw.js`) caches every file (about 3.4 MB: both riwayas, fonts, icons).
2. Install it: on **Android/Chrome**, tap **Install** at the top (or menu → *Add to Home screen*). On **iPhone/Safari**, tap Share → *Add to Home Screen*.
3. It now opens from the home screen like an app and works with no connection.

Updates: phones show the cached version immediately and download any newer files in the background, so changes appear on the next launch. To force every device to re-download everything, change `VERSION` in `sw.js`.

> Offline mode needs https or `localhost`. It does not run when `index.html` is opened directly as a file.

## How a verse is picked

Each roll makes two independent draws:

1. **All-verses draw:** one verse out of every verse of the selected riwaya (Hafs 6,236 · Warsh 6,214).
2. **Page draw:** one of the 604 Mushaf pages, then one verse on that page.

If both draws land on the same verse, it is shown with its full Mushaf page and highlighted. Otherwise both draws repeat. A match takes about 6,200 draws on average, which runs in under a millisecond. In Warsh, 4 verses run over a page break (4:44, 20:86, 24:36, 24:42); they count as being on both pages.

The logic is in `js/selection.js`. Random numbers come from `crypto.getRandomValues`, with no modulo bias.

## Features

- **Hafs / Warsh switch**: each riwaya uses its own KFGQPC text, verse numbering, 604-page layout and font. Switching keeps the same verse (mapped across both riwayas, including verses whose numbering or boundaries differ).
- Mushaf page view with page-by-page browsing and a "Back to the verse" button.
- "How it was picked" panel showing the last draws and the match.
- Recent picks, copy, share link, light/dark theme, Arabic text size.
- Keyboard: `Space`/`Enter` new verse · `←`/`→` next/previous page · `H`/`W` riwaya · `C` copy · `?` help.
- Links: `index.html#warsh/2:255` opens a verse. `index.html#roll` or `#warsh/roll` picks a new one on open.

## Files

- `index.html`, `css/style.css`, `js/app.js`: the website
- `manifest.webmanifest`, `sw.js`, `icons/`: installable app and offline support
- `vercel.json`, `.vercelignore`: Vercel hosting config
- `js/selection.js`: the aligned selection algorithm
- `data/hafs.js`, `data/warsh.js`: generated data (loaded only when that riwaya is used)
- `fonts/kfgqpc-hafs.woff2`, `fonts/kfgqpc-warsh.woff2`: KFGQPC Uthmanic fonts
- `scripts/build-data.js`: rebuilds `data/*.js` from `scripts/raw/` (KFGQPC data, via github.com/thetruetruth/quran-data-kfgqpc)
- `scripts/test-selection.js`: data and algorithm checks for both riwayas (`node scripts/test-selection.js`)

## Source

Text, page layout and fonts: King Fahd Glorious Quran Printing Complex (KFGQPC), Hafs v18 and Warsh v10.
