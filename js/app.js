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
  const toAsciiDigits = (s) => s.replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const RIWAYAS = ['hafs', 'warsh'];
  const LANGS = ['en', 'ar'];

  const savedLang = store.get('lang');
  const initialLang = LANGS.includes(savedLang)
    ? savedLang
    : /^ar\b/i.test(navigator.language || '')
      ? 'ar'
      : 'en';

  const state = {
    lang: initialLang,
    riwaya: RIWAYAS.includes(store.get('riwaya')) ? store.get('riwaya') : 'hafs',
    data: null,
    pageIndex: null,
    current: null, // { index, endIndex, page, draw, origin }
    viewPage: 1,
    rolling: false,
    switching: false,
    offlineState: 'default', // 'default' | 'ready' | 'error'
    fontScale: store.get('fontScale', 1),
    history: store.get('history', []),
  };

  // ---------- localization (English & Arabic) ----------

  const fmtNum = (n) => {
    const s = Number(n).toLocaleString('en-US');
    return state.lang === 'ar' ? ar(s).replace(/,/g, '٬') : s;
  };
  const fmtPlain = (s) => (state.lang === 'ar' ? ar(s) : String(s));

  const I18N = {
    en: {
      brand: 'Random Ayah',
      brandAria: 'Random Ayah home',
      riwayaAria: 'Riwaya',
      riwaya: { hafs: 'Hafs', warsh: 'Warsh' },
      install: 'Install',
      langToggle: 'ع',
      langToggleAria: 'Switch to Arabic',
      langToggleTitle: 'العربية',
      sizeAria: 'Arabic text size',
      fontDownAria: 'Smaller Arabic text',
      fontUpAria: 'Larger Arabic text',
      themeAria: 'Toggle dark mode',
      helpAria: 'How it works and shortcuts',
      closeAria: 'Close',
      nextPageAria: 'Next page',
      prevPageAria: 'Previous page',
      backToVerse: 'Back to verse',
      eyebrow: (r) => `${r} · 604-page Madinah Mushaf`,
      welcomeTitle: 'A random verse, chosen by two draws that have to agree',
      welcomeLead: 'Every verse is shown on its Mushaf page. Switch between Hafs and Warsh at the top.',
      step1Title: 'Draw from all verses',
      step1Body: (n) => ['One verse out of all ', n, '.'],
      step2Title: 'Draw a page, then a verse',
      step2Body: 'One of the 604 pages, then one verse on that page.',
      step3Title: 'Keep it only if they match',
      step3Body: 'If not, both draws repeat. It takes a fraction of a second.',
      pickVerse: 'Pick a verse',
      hintPrefix: 'or press ',
      newVerse: 'New verse',
      copy: 'Copy',
      share: 'Share',
      surahSub: (first) => (first.surah.tr ? `${first.surah.en} · ${first.surah.tr}` : first.surah.en),
      ayahChip: (a1, a2, count, multi) => (multi ? `Ayahs ${a1}–${a2} of ${count}` : `Ayah ${a1} of ${count}`),
      pageChip: (p1, p2) => (p1 === p2 ? `Page ${p1}` : `Pages ${p1}–${p2}`),
      juzChip: (j) => `Juz ${j}`,
      drawTitle: 'How it was picked',
      drawAllParts: (n) => ['From all ', n, ' verses'],
      drawPageParts: (p) => ['From page ', p, ''],
      drawNote: 'Opened from a link or your history, so there are no draw details.',
      drawing: 'drawing…',
      matchedDraw: (n) => `matched on draw ${n}`,
      pickedInDraw: (r, n) => `picked in ${r} · draw ${n}`,
      tickerPage: (p, ref) => `p.${p} → ${ref}`,
      recentTitle: 'Recent',
      clear: 'Clear',
      historyEmpty: 'Verses you pick will appear here.',
      spansNext: (p) => `Continues on page ${p}`,
      spansPrev: (p) => `Starts on page ${p}`,
      pageTitle: (span) => `${span.first.surah.en} ${span.ref} · Random Ayah`,
      copyLine: (span, r) => `${span.text}\n— ${span.first.surah.en} ${span.ref} (${r})`,
      shareTitle: (span) => `${span.first.surah.en} ${span.ref}`,
      copied: 'Verse copied',
      copyFailed: 'Could not copy',
      linkCopied: 'Link copied',
      linkCopyFailed: 'Could not copy the link',
      switched: (r) => `Switched to ${r}`,
      switchedRef: (r, ref) => `Switched to ${r} (${ref})`,
      surahRangeErr: (s, count, r) => `Surah ${s} has ${count} ayahs in ${r}`,
      verseNotFound: (s, a) => `Verse ${s}:${a} not found`,
      pageRangeErr: (total) => `Page must be between 1 and ${total}`,
      offlineReadyToast: 'Ready to use offline',
      updatedToast: 'Updated — reopen or refresh for the latest version',
      installedToast: 'Installed. You can open it from your home screen.',
      offlineDefault: 'Offline mode is available once the site is opened over https (for example on Vercel).',
      offlineReady: 'Ready: this device can use the app offline.',
      offlineError: 'Offline mode could not be set up in this browser.',
      helpTitle: 'How it works',
      helpIntro: 'Each roll makes two independent draws:',
      helpStep1: 'One verse from every verse of the riwaya (Hafs 6,236 · Warsh 6,214).',
      helpStep2: 'One of the 604 Mushaf pages, then one verse on that page.',
      helpBody:
        'If both draws land on the same verse, that verse is shown with its full page. Otherwise both draws are made again. In Warsh, a few verses run over a page break; they count as being on both pages.',
      helpShortcuts: 'Keyboard shortcuts',
      scRoll: 'New verse',
      scPage: 'Next / previous page',
      scRiwaya: 'Switch to Hafs / Warsh',
      scLang: 'Switch language (EN / ع)',
      scCopy: 'Copy the verse',
      scHelp: 'This help',
      helpOfflineTitle: 'Use it offline on your phone',
      helpAndroid: '<b>Android (Chrome):</b> tap <b>Install</b> at the top, or menu ⋮ → <b>Add to Home screen</b>.',
      helpIphone: '<b>iPhone (Safari):</b> tap Share → <b>Add to Home Screen</b>.',
      helpOffline3: 'Open it once while online. After that, both Hafs and Warsh work with no connection.',
      helpSourcesTitle: 'Sources',
      helpSources:
        'Text, page layout and fonts: King Fahd Glorious Quran Printing Complex (KFGQPC), Hafs v18 and Warsh v10.',
    },
    ar: {
      brand: 'آية عشوائية',
      brandAria: 'الصفحة الرئيسية لآية عشوائية',
      riwayaAria: 'الرواية',
      riwaya: { hafs: 'حفص', warsh: 'ورش' },
      install: 'تثبيت',
      langToggle: 'EN',
      langToggleAria: 'التبديل إلى الإنجليزية',
      langToggleTitle: 'English',
      sizeAria: 'حجم الخط العربي',
      fontDownAria: 'تصغير الخط العربي',
      fontUpAria: 'تكبير الخط العربي',
      themeAria: 'تبديل الوضع الليلي',
      helpAria: 'كيف يعمل الموقع والاختصارات',
      closeAria: 'إغلاق',
      nextPageAria: 'الصفحة التالية',
      prevPageAria: 'الصفحة السابقة',
      backToVerse: 'العودة إلى الآية',
      eyebrow: (r) => `رواية ${r} · مصحف المدينة (٦٠٤ صفحة)`,
      welcomeTitle: 'آية عشوائية تُختار بسحبَين لا بدّ أن يتطابقا',
      welcomeLead: 'تُعرض كل آية في صفحتها من المصحف، مع إمكانية التبديل بين حفص وورش من الأعلى.',
      step1Title: 'سحب من جميع الآيات',
      step1Body: (n) => ['اختيار آية واحدة من بين ', n, ' آية.'],
      step2Title: 'سحب صفحة ثم آية',
      step2Body: 'اختيار صفحة من ٦٠٤ صفحات، ثم آية واحدة منها.',
      step3Title: 'الاعتماد عند التطابق فقط',
      step3Body: 'وإلا يُعاد السحبان معًا، في جزء من الثانية.',
      pickVerse: 'اختر آية',
      hintPrefix: 'أو اضغط ',
      newVerse: 'آية جديدة',
      copy: 'نسخ',
      share: 'مشاركة',
      surahSub: (first) => `سورة رقم ${ar(first.s)} · ${ar(first.surah.count)} آية`,
      ayahChip: (a1, a2, count, multi) =>
        multi ? `الآيات ${ar(a1)}–${ar(a2)} من ${ar(count)}` : `آية ${ar(a1)} من ${ar(count)}`,
      pageChip: (p1, p2) => (p1 === p2 ? `صفحة ${ar(p1)}` : `صفحتان ${ar(p1)}–${ar(p2)}`),
      juzChip: (j) => `الجزء ${ar(j)}`,
      drawTitle: 'كيف اختيرت الآية',
      drawAllParts: (n) => ['من جميع الآيات (', n, ')'],
      drawPageParts: (p) => ['من صفحة ', p, ''],
      drawNote: 'فُتحت من رابط أو من السجل، لذا لا توجد تفاصيل للسحب.',
      drawing: 'جارٍ السحب…',
      matchedDraw: (n) => `تطابقت في السحب ${n}`,
      pickedInDraw: (r, n) => `اختيرت برواية ${r} · السحب ${n}`,
      tickerPage: (p, ref) => `ص${ar(p)} ← ${ar(ref)}`,
      recentTitle: 'الأخيرة',
      clear: 'مسح',
      historyEmpty: 'ستظهر هنا الآيات التي تختارها.',
      spansNext: (p) => `تكتمل في صفحة ${ar(p)}`,
      spansPrev: (p) => `تبدأ في صفحة ${ar(p)}`,
      pageTitle: (span) => `سورة ${span.first.surah.ar} ${ar(span.ref)} · آية عشوائية`,
      copyLine: (span, r) => `${span.text}\n— سورة ${span.first.surah.ar} ${ar(span.ref)} (${r})`,
      shareTitle: (span) => `سورة ${span.first.surah.ar} ${ar(span.ref)}`,
      copied: 'تم نسخ الآية',
      copyFailed: 'تعذّر النسخ',
      linkCopied: 'تم نسخ الرابط',
      linkCopyFailed: 'تعذّر نسخ الرابط',
      switched: (r) => `تم التبديل إلى ${r}`,
      switchedRef: (r, ref) => `تم التبديل إلى ${r} (${ar(ref)})`,
      surahRangeErr: (s, count, r) => `سورة ${ar(s)} فيها ${ar(count)} آية في رواية ${r}`,
      verseNotFound: (s, a) => `الآية ${ar(s)}:${ar(a)} غير موجودة`,
      pageRangeErr: (total) => `رقم الصفحة يجب أن يكون بين ١ و${ar(total)}`,
      offlineReadyToast: 'جاهز للعمل دون إنترنت',
      updatedToast: 'تم التحديث — أعد فتح التطبيق أو حدّث الصفحة',
      installedToast: 'تم التثبيت، يمكنك فتحه من الشاشة الرئيسية.',
      offlineDefault: 'العمل دون إنترنت يعمل عند فتح الموقع عبر https (مثل Vercel).',
      offlineReady: 'جاهز: يمكن لهذا الجهاز استخدام التطبيق دون إنترنت.',
      offlineError: 'تعذّر إعداد الوضع دون إنترنت في هذا المتصفح.',
      helpTitle: 'كيف يعمل الموقع',
      helpIntro: 'تُجري كل محاولة سحبَين مستقلَّين:',
      helpStep1: 'آية واحدة من جميع آيات الرواية (حفص ٦٬٢٣٦ · ورش ٦٬٢١٤).',
      helpStep2: 'صفحة واحدة من ٦٠٤ صفحات، ثم آية واحدة من تلك الصفحة.',
      helpBody:
        'إذا وقع السحبان على الآية نفسها تُعرض الآية مع صفحتها كاملة من المصحف، وإلا يُعاد السحبان. في رواية ورش تمتد أربع آيات عبر صفحتين وتُحتسب في كلتيهما.',
      helpShortcuts: 'اختصارات لوحة المفاتيح',
      scRoll: 'آية جديدة',
      scPage: 'الصفحة التالية / السابقة',
      scRiwaya: 'التبديل بين حفص / ورش',
      scLang: 'تبديل اللغة (EN / ع)',
      scCopy: 'نسخ الآية',
      scHelp: 'هذه النافذة',
      helpOfflineTitle: 'الاستخدام دون إنترنت على الهاتف',
      helpAndroid: '<b>أندرويد (Chrome):</b> اضغط <b>تثبيت</b> في الأعلى، أو القائمة ⋮ ← <b>إضافة إلى الشاشة الرئيسية</b>.',
      helpIphone: '<b>آيفون (Safari):</b> اضغط زر المشاركة ← <b>إضافة إلى الشاشة الرئيسية</b>.',
      helpOffline3: 'افتحه مرة واحدة أثناء الاتصال بالإنترنت، وبعدها تعمل روايتا حفص وورش دون اتصال.',
      helpSourcesTitle: 'المصادر',
      helpSources: 'النص وترتيب الصفحات والخطوط: مجمع الملك فهد لطباعة المصحف الشريف، حفص v18 وورش v10.',
    },
  };

  const T = () => I18N[state.lang];
  const riwayaLabel = (key) => T().riwaya[key];

  function updateOfflineStatus() {
    const t = T();
    const map = { default: t.offlineDefault, ready: t.offlineReady, error: t.offlineError };
    $('offline-status').textContent = map[state.offlineState];
  }

  function updateRiwayaLabels() {
    const t = T();
    const label = riwayaLabel(state.riwaya);
    const total = state.data ? state.data.totalVerses : state.riwaya === 'warsh' ? 6214 : 6236;
    $$('[data-riwaya-label]').forEach((node) => (node.textContent = label));
    $('welcome-eyebrow').textContent = t.eyebrow(label);
    const [p1, totalStr, p2] = t.step1Body(fmtNum(total));
    const b = el('b', '', totalStr);
    b.setAttribute('data-total-verses', '');
    $('step1-body').replaceChildren(p1, b, p2);
  }

  function setLang(lang) {
    if (!LANGS.includes(lang)) return;
    state.lang = lang;
    store.set('lang', lang);
    root.lang = lang;
    root.dir = lang === 'ar' ? 'rtl' : 'ltr';
    root.dataset.lang = lang;

    const t = T();
    $$('[data-i18n]').forEach((node) => {
      const val = t[node.dataset.i18n];
      if (typeof val === 'string') node.textContent = val;
    });
    $$('[data-step]').forEach((node) => {
      node.textContent = fmtPlain(node.dataset.step);
    });

    const langBtn = $('lang-toggle');
    langBtn.textContent = t.langToggle;
    langBtn.setAttribute('aria-label', t.langToggleAria);
    langBtn.title = t.langToggleTitle;

    $('brand-link').setAttribute('aria-label', t.brandAria);
    $('riwaya-group').setAttribute('aria-label', t.riwayaAria);
    $('size-group').setAttribute('aria-label', t.sizeAria);
    $('font-down').setAttribute('aria-label', t.fontDownAria);
    $('font-up').setAttribute('aria-label', t.fontUpAria);
    $('theme-toggle').setAttribute('aria-label', t.themeAria);
    $('help-open').setAttribute('aria-label', t.helpAria);
    $('help-close').setAttribute('aria-label', t.closeAria);
    $('page-next').setAttribute('aria-label', t.nextPageAria);
    $('page-prev').setAttribute('aria-label', t.prevPageAria);
    $('page-back').setAttribute('aria-label', t.backToVerse);
    $('page-back').title = t.backToVerse;
    $('page-label-total').textContent = fmtPlain(604);

    $('welcome-hint').replaceChildren(t.hintPrefix, el('kbd', '', 'Space'));
    $('help-android').innerHTML = t.helpAndroid;
    $('help-iphone').innerHTML = t.helpIphone;

    updateRiwayaLabels();
    updateOfflineStatus();
    renderHistory();

    if (state.current && state.data) {
      document.title = t.pageTitle(currentSpan());
      renderCard();
      renderPage();
      renderDraw(false);
    } else {
      document.title = t.brand;
    }
  }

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
    updateRiwayaLabels();
    if (document.fonts && document.fonts.load) {
      const family = key === 'warsh' ? 'KFGQPC Warsh' : 'KFGQPC Hafs';
      document.fonts.load(`16px "${family}"`).then(fitPage).catch(() => {});
    }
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
    const t = T();
    const span = currentSpan();
    const { first, last, multi } = span;
    $('card-surah-ar').textContent = 'سُورَةُ ' + first.surah.ar;
    $('card-surah-en').textContent = t.surahSub(first);
    $('card-verse').textContent = span.text;
    $('chip-ref').textContent = fmtPlain(span.ref);
    $('chip-ayah').textContent = t.ayahChip(first.a, last.a, first.surah.count, multi);
    $('chip-page').textContent = t.pageChip(span.p1, span.p2);
    $('chip-juz').textContent = t.juzChip(first.juz);

    const card = $('verse-card');
    if (!reduceMotion) {
      card.classList.remove('enter');
      void card.offsetWidth; // restart the animation
      card.classList.add('enter');
    }
  }

  function renderDraw(animate) {
    const t = T();
    const draw = state.current.draw;
    $('draw-body').hidden = !draw;
    $('draw-note').hidden = !!draw;
    if (!draw) {
      $('draw-pill').textContent = '';
      return Promise.resolve();
    }

    const [a1, totalStr, a2] = t.drawAllParts(fmtNum(draw.totalVerses));
    const totalB = el('b', '', totalStr);
    totalB.id = 'draw-total';
    $('draw-label-all').replaceChildren(a1, totalB, a2);

    const setPageLabel = (pageVal) => {
      const [p1, pageStr, p2] = t.drawPageParts(pageVal);
      const pageB = el('b', '', pageStr);
      pageB.id = 'draw-page';
      $('draw-label-page').replaceChildren(p1, pageB, p2);
    };

    const ticker = $('ticker');
    ticker.replaceChildren();
    const rows = draw.rows.map(([attempt, gRef, page, pRef, match]) => {
      const li = el('li', match ? 'match' : '');
      const numEl = el('span', 'tk-n', (state.lang === 'ar' ? '' : '#') + fmtNum(attempt));
      const gEl = el('span', 'tk-g', fmtPlain(gRef));
      gEl.dir = 'ltr';
      li.append(numEl, gEl, el('span', 'tk-p', t.tickerPage(page, pRef)), el('span', 'tk-r', match ? '✓' : '✕'));
      return li;
    });

    const finish = () => {
      const refStr = fmtPlain(draw.ref);
      $('draw-global').textContent = refStr;
      setPageLabel(fmtPlain(draw.page));
      $('draw-pagepick').textContent = refStr;
      $('draw-pill').textContent =
        draw.riwaya === state.riwaya
          ? t.matchedDraw(fmtNum(draw.attempts))
          : t.pickedInDraw(riwayaLabel(draw.riwaya), fmtNum(draw.attempts));
      $('draw-pill').classList.add('ok');
    };

    if (!animate || reduceMotion) {
      ticker.append(...rows);
      finish();
      return Promise.resolve();
    }

    $('draw-global').textContent = '…';
    $('draw-pagepick').textContent = '…';
    setPageLabel('…');
    $('draw-pill').textContent = t.drawing;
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
    const t = T();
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
        span.title = page === p1 ? t.spansNext(p2) : t.spansPrev(p1);
      }
      block.append(span, ' ');
    }

    const first = verses[indices[0]];
    const last = verses[indices[indices.length - 1]];
    const names = [...new Set([first[0], last[0]])].map((n) => surahs[n - 1].ar);
    $('page-surahs').textContent = names.join(' · ');
    $('page-juz').replaceChildren('الجُزْءُ ', el('span', 'num', ar(first[4])));
    $('page-label-num').textContent = fmtPlain(page);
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
        el('span', 'hi-ref', fmtPlain(`${h.s}:${h.a}`)),
        el('span', 'badge badge-sm', riwayaLabel(h.r))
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
    document.title = T().pageTitle(span);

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
      toast(surah ? T().surahRangeErr(s, surah.count, riwayaLabel(riwaya)) : T().verseNotFound(s, a));
      return false;
    }
    if (riwaya !== state.riwaya || !state.data) await setRiwaya(riwaya);
    await show(idx, state.data.verses[idx][2], null, false);
    return true;
  }

  async function openPageRef(riwaya, page) {
    const data = await loadRiwaya(riwaya);
    if (page < 1 || page > data.totalPages) {
      toast(T().pageRangeErr(data.totalPages));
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
      const label = riwayaLabel(key);
      toast(nextRef === prevRef ? T().switched(label) : T().switchedRef(label, nextRef));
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
    const ok = await copyText(T().copyLine(span, riwayaLabel(state.riwaya)));
    toast(ok ? T().copied : T().copyFailed);
  }

  async function shareVerse() {
    if (!state.current) return;
    const span = currentSpan();
    const url = location.href;
    if (navigator.share && /^https?:/.test(location.protocol)) {
      try {
        await navigator.share({ title: T().shareTitle(span), text: span.text, url });
        return;
      } catch {
        /* cancelled: fall through to copy */
      }
    }
    toast((await copyText(url)) ? T().linkCopied : T().linkCopyFailed);
  }

  // ---------- wiring ----------

  $$('[data-roll]').forEach((b) => b.addEventListener('click', roll));
  $$('.riwaya-switch [data-riwaya]').forEach((b) => b.addEventListener('click', () => switchRiwaya(b.dataset.riwaya)));
  $('lang-toggle').addEventListener('click', () => setLang(state.lang === 'ar' ? 'en' : 'ar'));
  $('copy-btn').addEventListener('click', copyVerse);
  $('share-btn').addEventListener('click', shareVerse);
  $('page-prev').addEventListener('click', () => goToPage(state.viewPage - 1));
  $('page-next').addEventListener('click', () => goToPage(state.viewPage + 1));
  $('page-back').addEventListener('click', () => goToPage(state.current.page));

  // Touch swipe on the Mushaf page (RTL book feel: swipe right -> next page, swipe left -> previous page).
  let touchStart = null;
  $('page-frame').addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length === 1) touchStart = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    },
    { passive: true }
  );
  $('page-frame').addEventListener(
    'touchend',
    (e) => {
      if (!touchStart || !e.changedTouches.length) return;
      const dx = e.changedTouches[0].clientX - touchStart.x;
      const dy = e.changedTouches[0].clientY - touchStart.y;
      touchStart = null;
      if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        goToPage(state.viewPage + (dx > 0 ? 1 : -1));
      }
    },
    { passive: true }
  );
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
        if (hadController) toast(T().updatedToast);
      });
      navigator.serviceWorker
        .register('sw.js')
        .then(() => navigator.serviceWorker.ready)
        .then(() => {
          root.dataset.offline = 'ready';
          state.offlineState = 'ready';
          updateOfflineStatus();
          if (!hadController) toast(T().offlineReadyToast);
        })
        .catch(() => {
          state.offlineState = 'error';
          updateOfflineStatus();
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
    toast(T().installedToast);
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
    if (e.key === ' ' || e.key === 'Enter') {
      if (onControl) return; // let the focused control handle it
      e.preventDefault();
      roll();
      return;
    }
    if (e.key === 'ArrowLeft') return goToPage(state.viewPage + 1);
    if (e.key === 'ArrowRight') return goToPage(state.viewPage - 1);
    if (e.key === '?' || e.key === '؟') return help.showModal();
    switch (e.code) {
      case 'KeyH':
        switchRiwaya('hafs');
        break;
      case 'KeyW':
        switchRiwaya('warsh');
        break;
      case 'KeyL':
        setLang(state.lang === 'ar' ? 'en' : 'ar');
        break;
      case 'KeyC':
        copyVerse();
        break;
    }
  });

  window.addEventListener('resize', fitPage);
  if (document.fonts) {
    if (document.fonts.ready) document.fonts.ready.then(fitPage);
    if (document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', fitPage);
  }

  // ---------- start & URL hash routing ----------

  function showWelcome() {
    state.current = null;
    delete root.dataset.view;
    $('welcome').hidden = false;
    $('result').hidden = true;
    $('fab').hidden = true;
    document.title = T().brand;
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
    setLang(state.lang);
    try {
      await applyHash(true);
    } catch (err) {
      toast(err.message);
    }
  })();
})();
