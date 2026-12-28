// Builds data/hafs.js and data/warsh.js from the King Fahd Complex (KFGQPC)
// datasets in scripts/raw (github.com/thetruetruth/quran-data-kfgqpc).
// Both are the 604-page Madinah Mushaf layout of their riwaya, plus a verified
// Hafs <-> Warsh verse map so switching riwaya keeps the exact same verse.
//
// Usage: node scripts/build-data.js
const fs = require('fs');
const path = require('path');

const RAW = path.join(__dirname, 'raw');
const OUT = path.join(__dirname, '..', 'data');

// English surah-name translations (from the earlier alquran.cloud dump), if present.
let translations = [];
try {
  translations = require('./raw-quran.json').data.surahs.map((s) => s.englishNameTranslation);
} catch {
  /* optional */
}

const SOURCES = {
  hafs: {
    file: 'hafs_data_hafsData_v18.json',
    label: 'Hafs',
    labelAr: 'حفص عن عاصم',
    get: (r) => ({ surah: r.sora, nameEn: r.sora_name_en, nameAr: r.sora_name_ar }),
    expectedVerses: 6236,
  },
  warsh: {
    file: 'warsh_data_warshData_v10.json',
    label: 'Warsh',
    labelAr: 'ورش عن نافع',
    get: (r) => ({ surah: r.sura_no, nameEn: r.sura_name_en, nameAr: r.sura_name_ar }),
    expectedVerses: 6214,
  },
};

// Splits on regular and non-breaking spaces.
const words = (t) => t.split(/[\s\u00A0]+/).filter(Boolean);

// Strips diacritics, verse numbers, pauses and normalizes letter variants for alignment.
function skeleton(s) {
  return s
    .replace(/[\u0660-\u0669\u06DE\u06E9\u06DD\u0615-\u061A\u0640\u064B-\u065F\u0670\u06D6-\u06ED\u06E5\u06E6\u00A0\s]+/g, '')
    .replace(/[أإآٱء]/g, 'ا')
    .replace(/[ىيےئ]/g, 'ي')
    .replace(/[ؤو]/g, 'و')
    .replace(/ة/g, 'ه');
}

// Fast edit distance with common prefix/suffix trim and letter-bag lower bound.
function editDistance(a, b) {
  if (a === b) return 0;
  let s = 0;
  let ea = a.length;
  let eb = b.length;
  while (s < ea && s < eb && a.charCodeAt(s) === b.charCodeAt(s)) s++;
  while (ea > s && eb > s && a.charCodeAt(ea - 1) === b.charCodeAt(eb - 1)) {
    ea--;
    eb--;
  }
  const n = ea - s;
  const m = eb - s;
  if (!n) return m;
  if (!m) return n;
  const maxAllowed = Math.max(a.length, b.length) * 0.25 + 6;
  if (Math.abs(n - m) > maxAllowed) return 1e9;

  // Lower bound from character frequency difference (skips unrelated verses in O(n)).
  const counts = new Int32Array(64);
  for (let i = s; i < ea; i++) counts[a.charCodeAt(i) & 63]++;
  for (let j = s; j < eb; j++) counts[b.charCodeAt(j) & 63]--;
  let diff = 0;
  for (let k = 0; k < 64; k++) diff += Math.abs(counts[k]);
  if (diff / 2 > maxAllowed) return 1e9;

  let prev = new Int32Array(m + 1);
  for (let j = 0; j <= m; j++) prev[j] = j;
  for (let i = 1; i <= n; i++) {
    const cur = new Int32Array(m + 1);
    cur[0] = i;
    const ca = a.charCodeAt(s + i - 1);
    for (let j = 1; j <= m; j++) {
      const cost = ca === b.charCodeAt(s + j - 1) ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
    }
    prev = cur;
  }
  return prev[m];
}

// Aligns every surah between Hafs and Warsh so switching riwaya keeps the same verse.
// Returns maps of target verse index (or [startIdx, endIdx] when one verse splits into 2+).
function buildCrossMap(hafsVerses, warshVerses) {
  const hafsToWarsh = new Array(hafsVerses.length);
  const warshToHafs = new Array(warshVerses.length);
  const steps = [
    [1, 1],
    [1, 2],
    [2, 1],
    [1, 3],
    [3, 1],
    [2, 2],
  ];

  // Surah 1: Hafs 1:1 is the Basmala, which is unnumbered in Warsh (starts at 1:1 = index 0).
  hafsToWarsh[0] = 0;

  let hBase = 0;
  let wBase = 0;
  for (let s = 1; s <= 114; s++) {
    let hCount = 0;
    while (hBase + hCount < hafsVerses.length && hafsVerses[hBase + hCount][0] === s) hCount++;
    let wCount = 0;
    while (wBase + wCount < warshVerses.length && warshVerses[wBase + wCount][0] === s) wCount++;

    const skipH = s === 1 ? 1 : 0;
    const N = hCount - skipH;
    const M = wCount;
    const hs = Array.from({ length: N }, (_, k) => skeleton(hafsVerses[hBase + skipH + k][5]));
    const ws = Array.from({ length: M }, (_, k) => skeleton(warshVerses[wBase + k][5]));

    const dp = Array.from({ length: N + 1 }, () => new Float64Array(M + 1).fill(1e12));
    const bt = Array.from({ length: N + 1 }, () => new Array(M + 1));
    dp[0][0] = 0;

    for (let i = 0; i <= N; i++) {
      const jMin = Math.max(0, i - 10);
      const jMax = Math.min(M, i + 10);
      for (let j = jMin; j <= jMax; j++) {
        if (dp[i][j] >= 1e11) continue;
        for (const [di, dj] of steps) {
          if (i + di > N || j + dj > M || Math.abs(i + di - (j + dj)) > 10) continue;
          const a = di === 1 ? hs[i] : hs.slice(i, i + di).join('');
          const b = dj === 1 ? ws[j] : ws.slice(j, j + dj).join('');
          const d = editDistance(a, b);
          if (d >= 1e8) continue;
          const pen = di === 1 && dj === 1 ? 0 : 0.1;
          if (dp[i][j] + d + pen < dp[i + di][j + dj]) {
            dp[i + di][j + dj] = dp[i][j] + d + pen;
            bt[i + di][j + dj] = [di, dj, d, Math.max(a.length, b.length)];
          }
        }
      }
    }

    if (dp[N][M] >= 1e11) throw new Error(`Alignment failed for surah ${s}`);
    let i = N;
    let j = M;
    while (i > 0 || j > 0) {
      const [di, dj, d, len] = bt[i][j];
      if (d / Math.max(1, len) > 0.2) {
        throw new Error(`Low-confidence alignment in surah ${s} (d=${d}/${len})`);
      }
      const hi0 = hBase + skipH + i - di;
      const wi0 = wBase + j - dj;
      if (di === 2 && dj === 2) {
        // Shifted boundary between two adjacent verses (e.g. 11:82-83, 56:49-50).
        hafsToWarsh[hi0] = wi0;
        hafsToWarsh[hi0 + 1] = wi0 + 1;
        warshToHafs[wi0] = hi0;
        warshToHafs[wi0 + 1] = hi0 + 1;
      } else {
        const wTarget = dj === 1 ? wi0 : [wi0, wi0 + dj - 1];
        const hTarget = di === 1 ? hi0 : [hi0, hi0 + di - 1];
        for (let k = 0; k < di; k++) hafsToWarsh[hi0 + k] = wTarget;
        for (let k = 0; k < dj; k++) warshToHafs[wi0 + k] = hTarget;
      }
      i -= di;
      j -= dj;
    }
    hBase += hCount;
    wBase += wCount;
  }

  if (hafsToWarsh.some((x) => x === undefined) || warshToHafs.some((x) => x === undefined)) {
    throw new Error('Incomplete Hafs <-> Warsh mapping');
  }
  return { hafs: hafsToWarsh, warsh: warshToHafs };
}

const built = {};
for (const [key, src] of Object.entries(SOURCES)) {
  const rows = require(path.join(RAW, src.file));
  const surahs = [];
  const verses = []; // [surah, ayah, pageStart, pageEnd, juz, text]

  for (const r of rows) {
    const { surah, nameEn, nameAr } = src.get(r);
    // "85-86" means the verse starts on page 85 and ends on page 86 (Warsh only).
    const [p1, p2 = p1] = String(r.page).split(/[-–]/).map(Number);
    const text = String(r.aya_text).replace(/^\uFEFF/, '').trim();
    verses.push([surah, r.aya_no, p1, p2, r.jozz, text]);

    if (!surahs[surah - 1]) {
      surahs[surah - 1] = { n: surah, ar: nameAr.trim(), en: nameEn.trim(), tr: translations[surah - 1] || '', count: 0 };
    }
    surahs[surah - 1].count++;
  }

  if (verses.length !== src.expectedVerses) throw new Error(`${key}: ${verses.length} verses`);
  const pages = new Set(verses.flatMap((v) => [v[2], v[3]]));
  if (pages.size !== 604) throw new Error(`${key}: ${pages.size} pages`);

  // Basmala in this riwaya's spelling: the last four words of An-Naml 27:30 (before the ayah number).
  const naml = verses.find((v) => v[0] === 27 && v[1] === 30)[5];
  const bismillah = words(naml).slice(-5, -1).join(' ');

  built[key] = {
    key,
    label: src.label,
    labelAr: src.labelAr,
    totalVerses: verses.length,
    totalPages: 604,
    // In Hafs, the Basmala of Al-Fatiha is its first verse; in Warsh it is not counted.
    fatihaBasmalaIsVerse: key === 'hafs',
    bismillah,
    surahs,
    verses,
  };
}

const t0 = Date.now();
const maps = buildCrossMap(built.hafs.verses, built.warsh.verses);
console.log(`Built Hafs <-> Warsh verse map in ${Date.now() - t0} ms`);

for (const [key, data] of Object.entries(built)) {
  data.map = maps[key];
  const out =
    `// Generated by scripts/build-data.js from KFGQPC ${data.label} data.\n` +
    '// Verse tuple: [surah, ayah, pageStart, pageEnd, juz, text]\n' +
    `(window.QURAN_DATA = window.QURAN_DATA || {}).${key} = ${JSON.stringify(data)};\n`;
  fs.writeFileSync(path.join(OUT, `${key}.js`), out, 'utf8');
  console.log(`${key}: ${data.verses.length} verses, ${data.totalPages} pages, ${(out.length / 1024).toFixed(0)} KB`);
}
