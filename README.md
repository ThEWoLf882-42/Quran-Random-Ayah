# Random Ayah

An offline-ready web app (PWA) that picks a random Quran verse using a two-draw alignment rule and displays it highlighted on its full 604-page Madinah Mushaf page—supporting both **Hafs** (`حفص عن عاصم`) and **Warsh** (`ورش عن نافع`).

Built with plain HTML, CSS, and JavaScript—zero frameworks, zero build step, and works completely offline once cached.

---

## How a Verse Is Picked

Each roll performs two independent draws using `crypto.getRandomValues` with rejection sampling (no modulo bias):

1. **All-verses draw:** pick one verse uniformly from the entire riwaya (**6,236** verses in Hafs · **6,214** in Warsh).
2. **Page draw:** pick one of the **604** Madinah Mushaf pages uniformly, then pick one verse uniformly from that page.

If both draws land on the exact same verse, that verse is kept and shown on its Mushaf page; otherwise both draws repeat until they align. A match takes ~6,200 draws on average and completes in under a millisecond.

- In **Warsh**, 4 verses span a page break (`4:44`, `20:86`, `24:36`, `24:42`); they are indexed on both pages and marked with a subtle dotted underline.
- The selection logic lives in [`js/selection.js`](js/selection.js).

---

## Features

- **Hafs & Warsh with exact verse mapping** — Each riwaya uses its own KFGQPC text, verse numbering, 604-page layout, and Uthmanic font. Switching riwaya keeps the exact same verse instead of re-rolling, mapping across shifted numbers and split/merged boundaries (for example, Ayat al-Kursi `2:255` in Hafs maps to `2:253–254` in Warsh).
- **Full Mushaf page view** — Displays the complete page with surah headers, Basmala, authentic verse-end ornaments, page-by-page navigation, and a **Back to the verse** button.
- **Draw transparency** — The **How it was picked** panel shows both aligned draws and the final attempts leading to the match.
- **Offline mobile app (PWA)** — Installable on Android and iOS; caches all 14 files (~3.4 MB, both riwayas and fonts) for full offline use.
- **Reading comfort** — Light and dark themes with a seamless calligraphic background, adjustable Arabic text size, recent picks history, one-tap Copy and Share.
- **Direct & shareable links:**
  - `#hafs/2:255` or `#warsh/2:253` — open a specific verse directly
  - `#roll` or `#warsh/roll` — roll a fresh aligned verse on load

### Keyboard Shortcuts

| Key | Action |
| --- | --- |
| `Space` / `Enter` | Pick a new verse |
| `←` / `→` | Next / previous Mushaf page (right-to-left) |
| `H` / `W` | Switch to Hafs / Warsh |
| `C` | Copy current verse and reference |
| `?` | Open help and shortcuts |

---

## Install on a Phone (Offline Use)

1. Open the deployed `https://` URL once while online and wait for the **"Ready to use offline"** notice.
2. Add it to your home screen:
   - **Android (Chrome):** tap **Install** in the top bar (or menu `⋮` → **Add to Home screen**).
   - **iPhone (Safari):** tap **Share** → **Add to Home Screen**.
3. Open **Random Ayah** from your home screen—both Hafs and Warsh now work with no internet connection.

> [!NOTE]
> Service workers only run over `https://` or `localhost`, not when opening `index.html` directly via `file://`. Updates refresh in the background whenever the app is opened online and appear on the next launch. Bump `VERSION` in [`sw.js`](sw.js) when adding or removing cached files.

---

## Run Locally & Deploy

### Local

Open `index.html` directly in a browser, or serve the folder over HTTP to test the service worker and offline mode:

```bash
python -m http.server 8080
```

### Deploy to Vercel

No build step or environment variables are needed. [`vercel.json`](vercel.json) configures cache headers (`no-cache` for `/sw.js`, immutable caching for `/fonts/`) and [`.vercelignore`](.vercelignore) excludes `scripts/`.

- **From GitHub:** import the repository at [vercel.com/new](https://vercel.com/new) with **Application Preset: Other**, empty Build Command, and root `./` directory.
- **From CLI:**

```bash
npx vercel
npx vercel --prod
```

Any static host (GitHub Pages, Netlify, Cloudflare Pages) works the same way.

---

## Development & Tests

Run data integrity, Hafs ↔ Warsh alignment, and statistical distribution checks:

```bash
node scripts/test-selection.js
```

Rebuild `data/hafs.js` and `data/warsh.js` (including the 114-surah cross-riwaya verse map) from the raw KFGQPC JSON files:

```bash
node scripts/build-data.js
```

### Project Structure

```text
├── index.html               # App shell, welcome screen, verse card & Mushaf layout
├── css/style.css            # Light/dark themes, calligraphic backdrop & responsive styles
├── js/
│   ├── selection.js         # Aligned two-draw random selection (browser + Node)
│   └── app.js               # UI state, Mushaf renderer, riwaya switching, PWA wiring
├── data/
│   ├── hafs.js              # Generated Hafs data (6,236 verses, 604 pages, Warsh map)
│   └── warsh.js             # Generated Warsh data (6,214 verses, 604 pages, Hafs map)
├── fonts/                   # KFGQPC Uthmanic fonts (Hafs v18 & Warsh v10)
├── icons/                   # App icons & seamless calligraphic background tile
├── manifest.webmanifest     # PWA manifest
├── sw.js                    # Offline service worker
├── vercel.json              # Vercel static caching & content-type headers
└── scripts/
    ├── build-data.js        # Generates data/*.js from scripts/raw/
    └── test-selection.js    # Unit & statistical verification suite
```

---

## Sources & Credits

- Quran text, 604-page Madinah Mushaf layouts, and Uthmanic fonts: **King Fahd Glorious Quran Printing Complex (KFGQPC)** ([qurancomplex.gov.sa](https://qurancomplex.gov.sa/en/techquran/dev/)), Hafs v18 and Warsh v10, packaged via [thetruetruth/quran-data-kfgqpc](https://github.com/thetruetruth/quran-data-kfgqpc).
