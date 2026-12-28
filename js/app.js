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
    current: null, // { index, page, draw }
    viewPage: 1,
    rolling: false,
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

  function renderCard() {
    const v = verseAt(state.current.index);
    $('card-surah-ar').textContent = 'سُورَةُ ' + v.surah.ar;
    $('card-surah-en').textContent = v.surah.tr ? `${v.surah.en} · ${v.surah.tr}` : v.surah.en;
    $('card-verse').textContent = v.text;
    $('chip-ref').textContent = `${v.s}:${v.a}`;
    $('chip-ayah').textContent = `Ayah ${v.a} of ${v.surah.count}`;
    $('chip-page').textContent = v.p1 === v.p2 ? `Page ${v.p1}` : `Pages ${v.p1}–${v.p2}`;
    $('chip-juz').textContent = `Juz ${v.juz}`;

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

    const ticker = $('ticker');
    ticker.replaceChildren();
    const rows = draw.trace.map(([g, page, p], k) => {
      const attempt = draw.attempts - draw.trace.length + k + 1;
      const match = g === p;
      const li = el('li', match ? 'match' : '');
      li.append(
        el('span', 'tk-n', '#' + fmt(attempt)),
        el('span', 'tk-g', refOf(g)),
        el('span', 'tk-p', `p.${page} → ${refOf(p)}`),
        el('span', 'tk-r', match ? '✓' : '✕')
      );
      return li;
    });

    const finish = () => {
      $('draw-global').textContent = refOf(state.current.index);
      $('draw-page').textContent = state.current.page;
      $('draw-pagepick').textContent = refOf(state.current.index);
      $('draw-pill').textContent = `matched on draw ${fmt(draw.attempts)}`;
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

      const isCurrent = state.current && i === state.current.index;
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
    $('page-num').textContent = ar(page);
    $('page-label-num').textContent = page;
    $('page-prev').disabled = page <= 1;
    $('page-next').disabled = page >= state.data.totalPages;
    $('page-back').hidden = !state.current || page === state.current.page;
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

  async function show(index, page, draw, animate) {
    state.current = { index, page, draw };
    state.viewPage = page;
    $('welcome').hidden = true;
    $('result').hidden = false;
    $('fab').hidden = false;
    const v = verseAt(index);
    history.replaceState(null, '', `#${state.riwaya}/${v.s}:${v.a}`);
    document.title = `${v.surah.en} ${v.s}:${v.a} · Random Ayah`;

    renderCard();
    renderPage();
    addHistory();
    if (matchMedia('(max-width: 1099px)').matches && window.scrollY > 0) {
      window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
    }
    await renderDraw(animate);
  }

  async function roll() {
    if (state.rolling || !state.data) return;
    state.rolling = true;
    root.classList.add('is-rolling');
    try {
      const r = rollAligned(state.data.verses, state.pageIndex, rng, 7);
      await show(r.index, r.page, { attempts: r.attempts, trace: r.trace }, true);
    } finally {
      state.rolling = false;
      root.classList.remove('is-rolling');
    }
  }

  async function openRef(riwaya, s, a) {
    if (riwaya !== state.riwaya) await setRiwaya(riwaya);
    const idx = state.data.verses.findIndex((v) => v[0] === s && v[1] === a);
    if (idx < 0) return false;
    await show(idx, state.data.verses[idx][2], null, false);
    return true;
  }

  async function switchRiwaya(key) {
    if (key === state.riwaya || state.rolling) return;
    await setRiwaya(key);
    if (state.current) {
      await roll();
      toast(`Switched to ${state.data.label} and picked a new verse`);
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
  }

  async function copyVerse() {
    if (!state.current) return;
    const v = verseAt(state.current.index);
    const ok = await copyText(`${v.text}\n— ${v.surah.en} ${v.s}:${v.a} (${state.data.label})`);
    toast(ok ? 'Verse copied' : 'Could not copy');
  }

  async function shareVerse() {
    if (!state.current) return;
    const v = verseAt(state.current.index);
    const url = location.href;
    if (navigator.share && /^https?:/.test(location.protocol)) {
      try {
        await navigator.share({ title: `${v.surah.en} ${v.s}:${v.a}`, text: v.text, url });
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
    const color = root.dataset.theme === 'dark' ? '#0d1411' : '#f5efe3';
    $$('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', color));
  }
  syncThemeColor();

  // ---------- offline (service worker) and install ----------

  // Service workers only run over https or localhost, not when index.html is opened as a file.
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener('load', () => {
      const firstInstall = !navigator.serviceWorker.controller;
      navigator.serviceWorker
        .register('sw.js')
        .then(() => navigator.serviceWorker.ready)
        .then(() => {
          root.dataset.offline = 'ready';
          $('offline-status').textContent = 'Ready: this device can use the app offline.';
          if (firstInstall) toast('Ready to use offline');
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

  // ---------- start ----------

  (async function init() {
    setFontScale(state.fontScale);
    renderHistory();
    // Links look like #warsh/2:255 (older #2:255 links open in Hafs).
    // #roll or #warsh/roll picks a new verse as soon as the page opens.
    const m = /^#(?:(hafs|warsh)\/)?(\d{1,3}):(\d{1,3})$/.exec(location.hash);
    const r = /^#(?:(hafs|warsh)\/)?roll$/.exec(location.hash);
    try {
      if (r) {
        await setRiwaya(r[1] || state.riwaya);
        await roll();
        return;
      }
      if (m) {
        await setRiwaya(m[1] || 'hafs');
        if (await openRef(state.riwaya, +m[2], +m[3])) return;
      }
      await setRiwaya(state.riwaya);
    } catch (err) {
      toast(err.message);
    }
  })();
})();
