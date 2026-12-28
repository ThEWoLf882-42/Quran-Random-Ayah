(function () {
  'use strict';

  const { buildPageIndex, rollAligned, cryptoSource } = window.QuranSelection;
  const rng = cryptoSource();
  const root = document.documentElement;
  const $ = (id) => document.getElementById(id);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  const store = {
    get(key, fallback) {
      try {
        const v = localStorage.getItem('ayah.' + key);
        return v == null ? fallback : JSON.parse(v);
      } catch {
        return fallback;
      }
    },
    set(key, value) {
      try {
        localStorage.setItem('ayah.' + key, JSON.stringify(value));
      } catch {
        /* storage unavailable (private mode) */
      }
    },
  };

  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
  const ar = (n) => String(n).replace(/\d/g, (d) => AR_DIGITS[d]);
  const fmt = (n) => n.toLocaleString('en-US');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const RIWAYAS = ['hafs', 'warsh'];

  const state = {
    riwaya: RIWAYAS.includes(store.get('riwaya')) ? store.get('riwaya') : 'hafs',
    data: null,
    pageIndex: null,
    current: null, // { index, endIndex, page, draw, origin }
    viewPage: 1,
    rolling: false,
    switching: false,
    fontScale: store.get('fontScale', 1),
    history: store.get('history', []),
  };

  // ---------- data loading (lazy, one script per riwaya; works from file://) ----------

  const loading = {};
  function loadRiwaya(key) {
    const existing = window.QURAN_DATA && window.QURAN_DATA[key];
    if (existing) return Promise.resolve(existing);
    if (!loading[key]) {
      loading[key] = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = `data/${key}.js`;
        s.onload = () => resolve(window.QURAN_DATA[key]);
        s.onerror = () => {
          delete loading[key];
          reject(new Error(`Could not load data/${key}.js`));
        };
        document.head.append(s);
      });
    }
    return loading[key];
  }

  async function setRiwaya(key) {
    const data = await loadRiwaya(key);
    if (!data._pageIndex) data._pageIndex = buildPageIndex(data.verses);
    state.riwaya = key;
    state.data = data;
    state.pageIndex = data._pageIndex;
    store.set('riwaya', key);
    root.dataset.riwaya = key;

    $$('.riwaya-switch [data-riwaya]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.riwaya === key)));
    $$('[data-riwaya-label]').forEach((el) => (el.textContent = data.label));
    $$('[data-total-verses]').forEach((el) => (el.textContent = fmt(data.totalVerses)));
  }

  // ---------- helpers ----------

  const verseAt = (i) => {
    const [s, a, p1, p2, juz, text] = state.data.verses[i];
    return { s, a, p1, p2, juz, text, surah: state.data.surahs[s - 1] };
  };
  const refOf = (i) => {
    const v = state.data.verses[i];
    return `${v[0]}:${v[1]}`;
  };

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  let toastTimer;
  function toast(message) {
    const t = $('toast');
    t.textContent = message;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      const ta = el('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;opacity:0';
      document.body.append(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    }
  }

  // ---------- rendering ----------

  function currentSpan() {
    const start = state.current.index;
    const end = state.current.endIndex;
    const first = verseAt(start);
    const last = verseAt(end);
    const texts = [];
    for (let i = start; i <= end; i++) texts.push(state.data.verses[i][5]);
    return {
      first,
      last,
      multi: start !== end,
      ref: start === end ? `${first.s}:${first.a}` : `${first.s}:${first.a}–${last.a}`,
      text: texts.join(' '),
      p1: first.p1,
      p2: last.p2,
    };
  }

  function renderCard() {
    const span = currentSpan();
    const { first, last, multi } = span;
    $('card-surah-ar').textContent = 'سُورَةُ ' + first.surah.ar;
    $('card-surah-en').textContent = first.surah.tr ? `${first.surah.en} · ${first.surah.tr}` : first.surah.en;
    $('card-verse').textContent = span.text;
    $('chip-ref').textContent = span.ref;
    $('chip-ayah').textContent = multi
      ? `Ayahs ${first.a}–${last.a} of ${first.surah.count}`
      : `Ayah ${first.a} of ${first.surah.count}`;
    $('chip-page').textContent = span.p1 === span.p2 ? `Page ${span.p1}` : `Pages ${span.p1}–${span.p2}`;
    $('chip-juz').textContent = `Juz ${first.juz}`;

    const card = $('verse-card');
    if (!reduceMotion) {
      card.classList.remove('enter');
      void card.offsetWidth; // restart the animation
      card.classList.add('enter');
    }
  }

  function renderDraw(animate) {
    const draw = state.current.draw;
    $('draw-body').hidden = !draw;
    $('draw-note').hidden = !!draw;
    if (!draw) {
      $('draw-pill').textContent = '';
      return Promise.resolve();
    }

    $('draw-total').textContent = fmt(draw.totalVerses);
    const ticker = $('ticker');
    ticker.replaceChildren();
    const rows = draw.rows.map(([attempt, gRef, page, pRef, match]) => {
      const li = el('li', match ? 'match' : '');
      li.append(
        el('span', 'tk-n', '#' + fmt(attempt)),
        el('span', 'tk-g', gRef),
        el('span', 'tk-p', `p.${page} → ${pRef}`),
        el('span', 'tk-r', match ? '✓' : '✕')
      );
      return li;
    });

    const finish = () => {
      $('draw-global').textContent = draw.ref;
      $('draw-page').textContent = draw.page;
      $('draw-pagepick').textContent = draw.ref;
      $('draw-pill').textContent =
        draw.riwaya === state.riwaya
          ? `matched on draw ${fmt(draw.attempts)}`
          : `picked in ${draw.label} · draw ${fmt(draw.attempts)}`;
      $('draw-pill').classList.add('ok');
    };

    if (!animate || reduceMotion) {
      ticker.append(...rows);
      finish();
      return Promise.resolve();
    }

    $('draw-global').textContent = '…';
    $('draw-pagepick').textContent = '…';
    $('draw-page').textContent = '…';
    $('draw-pill').textContent = 'drawing…';
    $('draw-pill').classList.remove('ok');
    return (async () => {
      for (const li of rows) {
        ticker.append(li);
        await sleep(55);
      }
      finish();
    })();
  }

  function fitPage() {
    const container = $('page-text');
    if (!container || !state.current) return;
    container.style.removeProperty('--page-fit');
    if (!matchMedia('(max-width: 1099px)').matches && state.fontScale <= 1) {
      let fit = 1;
      while (container.scrollHeight > container.clientHeight + 2 && fit > 0.62) {
        fit = Math.round((fit - 0.03) * 100) / 100;
        container.style.setProperty('--page-fit', fit);
      }
    }
    const hl = container.querySelector('.ayah.highlight');
    if (hl && container.scrollHeight > container.clientHeight + 2) {
      container.scrollTop = Math.max(0, hl.offsetTop - container.clientHeight / 2 + hl.offsetHeight / 2);
    } else {
      container.scrollTop = 0;
    }
  }

  function renderPage() {
    const page = state.viewPage;
    const { surahs, verses, bismillah, fatihaBasmalaIsVerse } = state.data;
    const indices = state.pageIndex[page];
    const container = $('page-text');
    container.replaceChildren();

    let block = null;
    for (const i of indices) {
      const [s, a, p1, p2, , text] = verses[i];

      if (a === 1 && p1 === page) {
        container.append(el('div', 'surah-header', 'سُورَةُ ' + surahs[s - 1].ar));
        if (s !== 9 && !(s === 1 && fatihaBasmalaIsVerse)) container.append(el('div', 'basmala', bismillah));
        block = null;
      }
      if (!block) {
        block = el('div', 'ayat');
        container.append(block);
      }

      const isCurrent = state.current && i >= state.current.index && i <= state.current.endIndex;
      const span = el('span', 'ayah' + (isCurrent ? ' highlight' : ''), text);
      if (p1 !== p2) {
        span.classList.add('spans');
        span.title = page === p1 ? `Continues on page ${p2}` : `Starts on page ${p1}`;
      }
      block.append(span, ' ');
    }

    const first = verses[indices[0]];
    const last = verses[indices[indices.length - 1]];
    const names = [...new Set([first[0], last[0]])].map((n) => surahs[n - 1].ar);
    $('page-surahs').textContent = names.join(' · ');
    $('page-juz').replaceChildren('الجُزْءُ ', el('span', 'num', ar(first[4])));
    $('page-label-num').textContent = page;
    $('page-prev').disabled = page <= 1;
    $('page-next').disabled = page >= state.data.totalPages;
    $('page-back').hidden = !state.current || page === state.current.page;

    fitPage();
  }

  function renderHistory() {
    const list = $('history');
    list.replaceChildren();
    for (const h of state.history) {
      const li = el('li');
      const b = el('button', 'history-item');
      b.type = 'button';
      b.append(
        el('span', `hi-ar quran font-${h.r}`, h.name),
        el('span', 'hi-ref', `${h.s}:${h.a}`),
        el('span', 'badge badge-sm', h.r === 'warsh' ? 'Warsh' : 'Hafs')
      );
      b.addEventListener('click', () => openRef(h.r, h.s, h.a));
      li.append(b);
      list.append(li);
    }
    $('history-empty').hidden = state.history.length > 0;
    $('history-clear').hidden = state.history.length === 0;
  }

  function addHistory() {
    const v = verseAt(state.current.index);
    const entry = { r: state.riwaya, s: v.s, a: v.a, name: v.surah.ar };
    state.history = [entry, ...state.history.filter((h) => !(h.r === entry.r && h.s === entry.s && h.a === entry.a))].slice(0, 12);
    store.set('history', state.history);
    renderHistory();
  }

  // ---------- actions ----------

  async function show(index, page, draw, animate, opts) {
    opts = opts || {};
    const endIndex = opts.endIndex != null ? opts.endIndex : index;
    const origin = opts.origin || { riwaya: state.riwaya, index, endIndex, page };
    state.current = { index, endIndex, page, draw, origin };
    state.viewPage = page;
    root.dataset.view = 'result';
    $('welcome').hidden = true;
    $('result').hidden = false;
    $('fab').hidden = false;
    const span = currentSpan();
    history.replaceState(null, '', `#${state.riwaya}/${span.first.s}:${span.first.a}`);
    document.title = `${span.first.surah.en} ${span.ref} · Random Ayah`;

    renderCard();
    renderPage();
    if (opts.recordHistory !== false) addHistory();
    if (opts.scrollTop !== false) {
      if (matchMedia('(max-width: 1099px)').matches) {
        if (window.scrollY > 0) window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
      } else {
        const colMain = document.querySelector('.col-main');
        if (colMain && colMain.scrollTop > 0) colMain.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
      }
    }
    await renderDraw(animate);
  }

  async function roll() {
    if (state.rolling || state.switching || !state.data) return;
    state.rolling = true;
    root.classList.add('is-rolling');
    try {
      const r = rollAligned(state.data.verses, state.pageIndex, rng, 7);
      const draw = {
        riwaya: state.riwaya,
        label: state.data.label,
        totalVerses: state.data.totalVerses,
        ref: refOf(r.index),
        page: r.page,
        attempts: r.attempts,
        rows: r.trace.map(([g, page, p], k) => [r.attempts - r.trace.length + k + 1, refOf(g), page, refOf(p), g === p]),
      };
      await show(r.index, r.page, draw, true);
    } finally {
      state.rolling = false;
      root.classList.remove('is-rolling');
    }
  }

  async function openRef(riwaya, s, a) {
    const data = await loadRiwaya(riwaya);
    const idx = data.verses.findIndex((v) => v[0] === s && v[1] === a);
    if (idx < 0) {
      const surah = data.surahs[s - 1];
      toast(surah ? `Surah ${s} has ${surah.count} ayahs in ${data.label}` : `Verse ${s}:${a} not found`);
      return false;
    }
    if (riwaya !== state.riwaya || !state.data) await setRiwaya(riwaya);
    await show(idx, state.data.verses[idx][2], null, false);
    return true;
  }

  async function openPageRef(riwaya, page) {
    const data = await loadRiwaya(riwaya);
    if (page < 1 || page > data.totalPages) {
      toast(`Page must be between 1 and ${data.totalPages}`);
      return false;
    }
    if (riwaya !== state.riwaya || !state.data) await setRiwaya(riwaya);
    const firstIdx = state.pageIndex[page][0];
    await show(firstIdx, page, null, false);
    return true;
  }

  async function switchRiwaya(key) {
    if (key === state.riwaya || state.rolling || state.switching) return;
    state.switching = true;
    try {
      const prevData = state.data;
      const prev = state.current;
      const prevRef = prev ? currentSpan().ref : null;
      await setRiwaya(key);
      if (!prev) return;

      let nextStart;
      let nextEnd;
      let nextPage;
      if (prev.origin && prev.origin.riwaya === key) {
        nextStart = prev.origin.index;
        nextEnd = prev.origin.endIndex;
        nextPage = prev.origin.page;
      } else {
        const mapped = prevData.map[prev.index];
        if (Array.isArray(mapped)) {
          [nextStart, nextEnd] = mapped;
        } else {
          nextStart = nextEnd = mapped;
        }
        nextPage = state.data.verses[nextStart][2];
      }

      await show(nextStart, nextPage, prev.draw, false, {
        endIndex: nextEnd,
        origin: prev.origin,
        recordHistory: false,
        scrollTop: false,
      });
      const nextRef = currentSpan().ref;
      toast(nextRef === prevRef ? `Switched to ${state.data.label}` : `Switched to ${state.data.label} (${nextRef})`);
    } finally {
      state.switching = false;
    }
  }

  function goToPage(p) {
    if (!state.data || !state.current) return;
    state.viewPage = Math.min(state.data.totalPages, Math.max(1, p));
    renderPage();
  }

  function setFontScale(scale) {
    state.fontScale = Math.round(Math.min(1.6, Math.max(0.8, scale)) * 10) / 10;
    root.style.setProperty('--q-scale', state.fontScale);
    store.set('fontScale', state.fontScale);
    $('font-down').disabled = state.fontScale <= 0.8;
    $('font-up').disabled = state.fontScale >= 1.6;
    fitPage();
  }

  async function copyVerse() {
    if (!state.current) return;
    const span = currentSpan();
    const ok = await copyText(`${span.text}\n— ${span.first.surah.en} ${span.ref} (${state.data.label})`);
    toast(ok ? 'Verse copied' : 'Could not copy');
  }

  async function shareVerse() {
    if (!state.current) return;
    const span = currentSpan();
    const url = location.href;
    if (navigator.share && /^https?:/.test(location.protocol)) {
      try {
        await navigator.share({ title: `${span.first.surah.en} ${span.ref}`, text: span.text, url });
        return;
      } catch {
        /* cancelled: fall through to copy */
      }
    }
    toast((await copyText(url)) ? 'Link copied' : 'Could not copy the link');
  }

  // ---------- wiring ----------

  $$('[data-roll]').forEach((b) => b.addEventListener('click', roll));
  $$('.riwaya-switch [data-riwaya]').forEach((b) => b.addEventListener('click', () => switchRiwaya(b.dataset.riwaya)));
  $('copy-btn').addEventListener('click', copyVerse);
  $('share-btn').addEventListener('click', shareVerse);
  $('page-prev').addEventListener('click', () => goToPage(state.viewPage - 1));
  $('page-next').addEventListener('click', () => goToPage(state.viewPage + 1));
  $('page-back').addEventListener('click', () => goToPage(state.current.page));
  $('font-down').addEventListener('click', () => setFontScale(state.fontScale - 0.1));
  $('font-up').addEventListener('click', () => setFontScale(state.fontScale + 0.1));
  $('history-clear').addEventListener('click', () => {
    state.history = [];
    store.set('history', []);
    renderHistory();
  });
  $('theme-toggle').addEventListener('click', () => {
    const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
    root.dataset.theme = next;
    store.set('theme', next);
    syncThemeColor();
  });

  // Browser/phone status-bar color follows the chosen theme, not just the system one.
  function syncThemeColor() {
    const color = root.dataset.theme === 'dark' ? '#111112' : '#f5efe3';
    $$('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', color));
  }
  syncThemeColor();

  // ---------- offline (service worker) and install ----------

  // Service workers only run over https or localhost, not when index.html is opened as a file.
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener('load', () => {
      const hadController = !!navigator.serviceWorker.controller;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (hadController) toast('Updated — reopen or refresh for the latest version');
      });
      navigator.serviceWorker
        .register('sw.js')
        .then(() => navigator.serviceWorker.ready)
        .then(() => {
          root.dataset.offline = 'ready';
          $('offline-status').textContent = 'Ready: this device can use the app offline.';
          if (!hadController) toast('Ready to use offline');
        })
        .catch(() => {
          $('offline-status').textContent = 'Offline mode could not be set up in this browser.';
        });
    });
  }

  let installPrompt = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // show our own Install button instead of the default banner
    installPrompt = e;
    $('install-btn').hidden = false;
  });
  $('install-btn').addEventListener('click', async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    await installPrompt.userChoice;
    installPrompt = null;
    $('install-btn').hidden = true;
  });
  window.addEventListener('appinstalled', () => {
    $('install-btn').hidden = true;
    toast('Installed. You can open it from your home screen.');
  });
  const help = $('help');
  $('help-open').addEventListener('click', () => help.showModal());
  $('help-close').addEventListener('click', () => help.close());
  help.addEventListener('click', (e) => {
    if (e.target === help) help.close(); // click on backdrop
  });

  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || help.open) return;
    const tag = e.target.tagName;
    const onControl = tag === 'BUTTON' || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'A';
    switch (e.key) {
      case ' ':
      case 'Enter':
        if (onControl) return; // let the focused control handle it
        e.preventDefault();
        roll();
        break;
      case 'ArrowLeft':
        goToPage(state.viewPage + 1);
        break;
      case 'ArrowRight':
        goToPage(state.viewPage - 1);
        break;
      case 'h':
      case 'H':
        switchRiwaya('hafs');
        break;
      case 'w':
      case 'W':
        switchRiwaya('warsh');
        break;
      case 'c':
      case 'C':
        copyVerse();
        break;
      case '?':
        help.showModal();
        break;
    }
  });

  window.addEventListener('resize', fitPage);
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(fitPage);
  }

  // ---------- start & URL hash routing ----------

  const toAsciiDigits = (s) => s.replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)));

  function showWelcome() {
    state.current = null;
    delete root.dataset.view;
    $('welcome').hidden = false;
    $('result').hidden = true;
    $('fab').hidden = true;
    document.title = 'Random Ayah';
  }

  // Handles #warsh/4:10, #hafs/2:255, #2:255, #warsh/p78, #p42, #roll, #warsh/roll
  async function applyHash(isInitial) {
    const raw = toAsciiDigits(decodeURIComponent(location.hash || '').trim());
    if (!raw || raw === '#') {
      if (!isInitial && state.current) showWelcome();
      if (!state.data) await setRiwaya(state.riwaya);
      return;
    }

    const rollMatch = /^#(?:(hafs|warsh)\/)?roll$/i.exec(raw);
    if (rollMatch) {
      await setRiwaya((rollMatch[1] || state.riwaya).toLowerCase());
      await roll();
      return;
    }

    const refMatch = /^#(?:(hafs|warsh)\/)?(\d{1,3}):(\d{1,3})$/i.exec(raw);
    if (refMatch) {
      const targetRiwaya = (refMatch[1] || (isInitial ? 'hafs' : state.riwaya)).toLowerCase();
      const s = +refMatch[2];
      const a = +refMatch[3];
      if (state.current && state.riwaya === targetRiwaya) {
        const cur = verseAt(state.current.index);
        if (cur.s === s && cur.a === a) return;
      }
      if (await openRef(targetRiwaya, s, a)) return;
      if (!state.data) await setRiwaya(state.riwaya);
      return;
    }

    const pageMatch = /^#(?:(hafs|warsh)\/)?(?:p|page\/)(\d{1,3})$/i.exec(raw);
    if (pageMatch) {
      const targetRiwaya = (pageMatch[1] || state.riwaya).toLowerCase();
      if (await openPageRef(targetRiwaya, +pageMatch[2])) return;
    }

    if (!state.data) await setRiwaya(state.riwaya);
  }

  window.addEventListener('hashchange', () => {
    applyHash(false).catch((err) => toast(err.message));
  });

  (async function init() {
    setFontScale(state.fontScale);
    renderHistory();
    try {
      await applyHash(true);
    } catch (err) {
      toast(err.message);
    }
  })();
})();
