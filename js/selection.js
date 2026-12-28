/*
 * Aligned random verse selection.
 *
 * Each roll makes two independent picks:
 *   1. All-verses pick: one verse chosen uniformly from every verse of the riwaya
 *      (6,236 in Hafs, 6,214 in Warsh).
 *   2. Page pick: one page chosen uniformly from the 604 pages, then one verse
 *      chosen uniformly from the verses that appear on that page.
 * If both picks land on the same verse, they are "aligned" and that verse is the
 * result. Otherwise both picks are made again.
 *
 * Works in the browser (window.QuranSelection) and in Node (module.exports).
 */
(function (root) {
  'use strict';

  /** Returns a function producing uniformly random 32-bit unsigned ints (crypto-backed). */
  function cryptoSource() {
    const buf = new Uint32Array(4096);
    let pos = buf.length;
    return function next() {
      if (pos >= buf.length) {
        root.crypto.getRandomValues(buf);
        pos = 0;
      }
      return buf[pos++];
    };
  }

  /** Unbiased integer in [0, n) using rejection sampling (avoids modulo bias). */
  function randomInt(n, next) {
    const limit = Math.floor(0x100000000 / n) * n;
    let x;
    do {
      x = next();
    } while (x >= limit);
    return x % n;
  }

  /**
   * pageIndex[page] = verse indices appearing on that page, in order.
   * Verse tuple: [surah, ayah, pageStart, pageEnd, ...]. A verse that runs over
   * a page break (a few in Warsh) is listed on both pages.
   */
  function buildPageIndex(verses) {
    const pageIndex = [];
    verses.forEach(function (v, i) {
      for (let p = v[2]; p <= v[3]; p++) (pageIndex[p] = pageIndex[p] || []).push(i);
    });
    return pageIndex;
  }

  /**
   * Rolls until the all-verses pick and the page pick agree.
   * @param {number} [traceSize] keep the last N attempts as [globalPick, page, pagePick]
   * @returns {{index:number, page:number, attempts:number, trace:Array}}
   */
  function rollAligned(verses, pageIndex, next, traceSize) {
    next = next || cryptoSource();
    traceSize = traceSize || 0;
    const totalVerses = verses.length;
    const totalPages = pageIndex.length - 1; // pages are 1-based
    const trace = [];
    let attempts = 0;
    for (;;) {
      attempts++;
      const globalPick = randomInt(totalVerses, next);
      const page = 1 + randomInt(totalPages, next);
      const onPage = pageIndex[page];
      const pagePick = onPage[randomInt(onPage.length, next)];
      if (traceSize) {
        trace.push([globalPick, page, pagePick]);
        if (trace.length > traceSize) trace.shift();
      }
      if (globalPick === pagePick) {
        return { index: globalPick, page: page, attempts: attempts, trace: trace };
      }
    }
  }

  const api = { cryptoSource, randomInt, buildPageIndex, rollAligned };
  root.QuranSelection = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
