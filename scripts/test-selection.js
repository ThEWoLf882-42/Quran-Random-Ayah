// Data and algorithm checks for both riwayas. Usage: node scripts/test-selection.js [rolls]
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { buildPageIndex, rollAligned, randomInt, cryptoSource } = require('../js/selection.js');

const assert = (cond, msg) => {
  if (!cond) throw new Error('FAIL: ' + msg);
};

const ctx = { window: {} };
for (const key of ['hafs', 'warsh']) {
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'data', `${key}.js`), 'utf8'), ctx);
}

const next = cryptoSource();
for (let i = 0; i < 100000; i++) {
  const r = randomInt(7, next);
  assert(r >= 0 && r < 7, 'randomInt range');
}

const ROLLS = Number(process.argv[2] || 3000);
const EXPECTED = { hafs: 6236, warsh: 6214 };

for (const key of ['hafs', 'warsh']) {
  const data = ctx.window.QURAN_DATA[key];
  const { verses, surahs } = data;
  const pageIndex = buildPageIndex(verses);

  assert(verses.length === EXPECTED[key], `${key}: verse count`);
  assert(surahs.length === 114, `${key}: surah count`);
  assert(surahs.reduce((n, s) => n + s.count, 0) === verses.length, `${key}: surah counts add up`);
  assert(pageIndex.length - 1 === 604 && pageIndex.slice(1).every((p) => p && p.length), `${key}: 604 non-empty pages`);
  assert(data.bismillah.split(' ').length === 4, `${key}: basmala`);
  const spanning = verses.filter((v) => v[2] !== v[3]);
  spanning.forEach((v) => {
    const i = verses.indexOf(v);
    assert(pageIndex[v[2]].includes(i) && pageIndex[v[3]].includes(i), `${key}: spanning verse on both pages`);
  });

  const pageHits = new Array(605).fill(0);
  let totalAttempts = 0;
  const t0 = Date.now();
  for (let i = 0; i < ROLLS; i++) {
    const r = rollAligned(verses, pageIndex, next, 5);
    const v = verses[r.index];
    assert(v[2] <= r.page && r.page <= v[3], `${key}: result verse is on the picked page`);
    const last = r.trace[r.trace.length - 1];
    assert(last[0] === r.index && last[2] === r.index && last[1] === r.page, `${key}: trace ends with the match`);
    pageHits[r.page]++;
    totalAttempts += r.attempts;
  }
  const ms = Date.now() - t0;
  const expected = ROLLS / 604;
  let chi = 0;
  for (let p = 1; p <= 604; p++) chi += (pageHits[p] - expected) ** 2 / expected;

  console.log(
    `${key}: OK ${ROLLS} rolls in ${ms} ms | avg draws per match ${(totalAttempts / ROLLS).toFixed(0)} ` +
      `(theory ~${verses.length}) | page chi-square ${chi.toFixed(0)} on 603 df | ${spanning.length} verses span 2 pages`
  );
}

const hafs = ctx.window.QURAN_DATA.hafs.verses.find((v) => v[0] === 2 && v[1] === 255);
assert(hafs[2] === 42, 'Hafs: Ayat al-Kursi on page 42');
console.log('All checks passed.');
