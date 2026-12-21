/* Sweet liberty - чистая логика заказа (цены, бюджет, даты, текст заявки).
   Без DOM: работает в браузере (window.SL) и в node (module.exports). */
(function (root) {
  'use strict';

  var TZ = 'Europe/Moscow';
  var MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  var SLOTS = [[10, 12], [12, 14], [14, 16], [16, 18], [18, 20], [20, 22]];
  var BUDGETS = {
    '3000': { max: 3000, label: 'до 3 000 ₽' },
    '3500': { max: 3500, label: 'до 3 500 ₽' },
    '6000': { max: 6000, label: 'до 6 000 ₽' },
    '6000plus': { min: 6000, label: 'от 6 000 ₽' }
  };
  var KIND_WORD = { nabor: 'набор', buket: 'букет' };

  function money(n) {
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' ₽';
  }

  function berriesWord(n) {
    var a = n % 10, b = n % 100;
    if (a === 1 && b !== 11) return 'ягода';
    if (a >= 2 && a <= 4 && (b < 10 || b >= 20)) return 'ягоды';
    return 'ягод';
  }

  function giftsWord(n) {
    var a = n % 10, b = n % 100;
    if (a === 1 && b !== 11) return 'подарок';
    if (a >= 2 && a <= 4 && (b < 10 || b >= 20)) return 'подарка';
    return 'подарков';
  }

  /* Цена по прайсу. null, если такого количества в прайсе нет (18 ягод выбрать нельзя). */
  function ladderPrice(ladders, kind, count) {
    var l = ladders && ladders[kind];
    if (!l) return null;
    var p = l[String(count)];
    return typeof p === 'number' ? p : null;
  }

  function ladderCounts(ladders, kind) {
    return Object.keys((ladders && ladders[kind]) || {}).map(Number).sort(function (a, b) { return a - b; });
  }

  /* Можно ли менять количество: не фиксированный состав, известно число ягод, формат есть в прайсе. */
  function isVariable(item, ladders) {
    return !!item && !item.composition_fixed && typeof item.berries === 'number' &&
      (item.kind === 'nabor' || item.kind === 'buket') &&
      ladderPrice(ladders, item.kind, item.berries) === item.price;
  }

  /* При смене формата оставляем количество, если оно есть в новом прайсе, иначе ближайшее (при равенстве - большее). */
  function nearestCount(ladders, kind, count) {
    var counts = ladderCounts(ladders, kind);
    if (!counts.length) return null;
    if (counts.indexOf(count) >= 0) return count;
    var best = counts[0];
    counts.forEach(function (c) {
      var d = Math.abs(c - count), bd = Math.abs(best - count);
      if (d < bd || (d === bd && c > best)) best = c;
    });
    return best;
  }

  function inBudget(price, key) {
    var b = BUDGETS[key];
    if (!b) return true;
    if (b.max != null) return price <= b.max;
    return price >= b.min;
  }

  /* Отбор и порядок полки: внутри порога сначала самые близкие к границе. */
  function filterShelf(items, budget, tab) {
    var list = items.filter(function (it) {
      if (it.kind === 'dobavka') return false;
      if (tab && tab !== 'all' && tabOf(it) !== tab) return false;
      return inBudget(it.price, budget);
    });
    var b = BUDGETS[budget];
    list.sort(function (x, y) {
      if (b && b.max != null) return (b.max - x.price) - (b.max - y.price);
      if (b && b.min != null) return (x.price - b.min) - (y.price - b.min);
      return x.price - y.price;
    });
    return list;
  }

  function tabOf(item) {
    if (item.kind === 'buket') return 'bukety';
    if (item.kind === 'cvety') return 'cvety';
    return 'nabory';
  }

  /* v2, п.2: пример подарка на плитке бюджета. Кандидаты - подарки с размером из прайса (isVariable),
     чтобы плитка вела к позиции, у которой можно поменять число ягод.
     "до N": самый дорогой в пороге (при равенстве - первый по каталогу).
     "от N": самый ходовой из дорогих - цена, которая чаще всего встречается в пороге, при равенстве частоты дешевле,
     затем первый по каталогу. */
  function budgetExample(items, ladders, key) {
    var b = BUDGETS[key];
    if (!b) return null;
    var list = (items || []).filter(function (it) { return isVariable(it, ladders) && inBudget(it.price, key); });
    if (!list.length) return null;
    if (b.max != null) {
      return list.reduce(function (best, it) { return it.price > best.price ? it : best; }, list[0]);
    }
    var freq = {};
    list.forEach(function (it) { freq[it.price] = (freq[it.price] || 0) + 1; });
    var price = Object.keys(freq).map(Number).sort(function (x, y) { return (freq[y] - freq[x]) || (x - y); })[0];
    for (var i = 0; i < list.length; i++) if (list[i].price === price) return list[i];
    return null;
  }

  /* v2, п.3: лента без позиций в бюджете показывает ближайшую позицию раздела вне бюджета. */
  function nearestOutside(items, budget, tab) {
    var b = BUDGETS[budget];
    if (!b) return null;
    var best = null, bd = Infinity;
    (items || []).forEach(function (it) {
      if (it.kind === 'dobavka' || (tab && tabOf(it) !== tab) || inBudget(it.price, budget)) return;
      var d = b.max != null ? it.price - b.max : b.min - it.price;
      if (d < bd) { bd = d; best = it; }
    });
    return best;
  }

  /* Итог выбранного подарка (без доставки). */
  function selectionPrice(item, sel, ladders) {
    if (!item) return null;
    if (!isVariable(item, ladders)) return item.price;
    return ladderPrice(ladders, sel.format || item.kind, sel.count || item.berries);
  }

  function extrasTotal(extras, catalogExtras) {
    var sum = 0;
    if (extras && extras.plitka) sum += catalogExtras.plitka_s_nadpisyu.price;
    if (extras && extras.banan > 0) sum += extras.banan * catalogExtras.banan_v_shokolade.price;
    return sum;
  }

  /* Как на фото: только если количество, формат и шоколад не меняли. */
  function asOnPhoto(item, sel) {
    if (!item) return false;
    if (typeof item.berries !== 'number') return true;
    var fmtSame = !sel.format || sel.format === item.kind;
    var countSame = !sel.count || sel.count === item.berries;
    var chocSame = !sel.choc || sel.choc === item.chocolate;
    return fmtSame && countSame && chocSame;
  }

  function photoCaption(item, sel) {
    if (typeof item.berries !== 'number') return 'Как на фото';
    if (asOnPhoto(item, sel)) return 'Как на фото, ' + item.berries + ' ' + berriesWord(item.berries);
    return 'Пример оформления, на фото ' + item.berries + ' ' + berriesWord(item.berries);
  }

  function berriesGen(n) { /* "из N ягод / ягоды" */
    return n % 10 === 1 && n % 100 !== 11 ? 'ягоды' : 'ягод';
  }

  /* v1.3: фото-пример для другого формата. Позиция того же формата из каталога (не фиксированный состав,
     цена по прайсу) с ближайшим числом ягод. При равном расстоянии - большее число, дальше - порядок каталога. */
  function exampleItem(items, ladders, format, count) {
    var best = null;
    (items || []).forEach(function (it) {
      if (it.kind !== format || !isVariable(it, ladders)) return;
      if (!best) { best = it; return; }
      var d = Math.abs(it.berries - count), bd = Math.abs(best.berries - count);
      if (d < bd || (d === bd && it.berries > best.berries)) best = it;
    });
    return best;
  }

  /* v1.3: шапка листа заявки - заголовок, подпись и чьё фото показывать.
     Формат как у товара: заголовок - название товара, фото товара ("как на фото" или "Пример оформления").
     Формат сменён: заголовок "Букет, 16 ягод" / "Набор в коробке, 16 ягод", фото позиции нового формата
     с ближайшим числом ягод, подпись с честным числом ягод на фото. */
  var KIND_HEAD = { nabor: 'Набор в коробке', buket: 'Букет' };
  function panelView(item, sel, items, ladders) {
    sel = sel || {};
    if (!isVariable(item, ladders)) return { photo: item, name: item.title, cap: photoCaption(item, sel), switched: false };
    var format = sel.format || item.kind, count = sel.count || item.berries;
    var head = KIND_HEAD[format] + ', ' + count + ' ' + berriesWord(count);
    if (format === item.kind) {
      var cap = asOnPhoto(item, sel) ? head + ', как на фото' : head + '. ' + photoCaption(item, sel);
      return { photo: item, name: item.title, cap: cap, switched: false };
    }
    var ex = exampleItem(items, ladders, format, count) || item;
    return { photo: ex, name: head, switched: true,
      cap: 'Пример оформления: на фото ' + KIND_WORD[ex.kind] + ' из ' + ex.berries + ' ' + berriesGen(ex.berries) };
  }

  /* Время по Москве (Севастополь UTC+3). */
  function mskParts(date) {
    var f = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    var o = {};
    f.formatToParts(date).forEach(function (p) { o[p.type] = p.value; });
    return { ymd: o.year + '-' + o.month + '-' + o.day, minutes: Number(o.hour) * 60 + Number(o.minute) };
  }

  function todayMsk(now) { return mskParts(now || new Date()).ymd; }

  function isPastDate(ymd, now) { return !!ymd && ymd < todayMsk(now); }

  /* Интервал доступен, если его начало ещё не наступило по Москве. */
  function slotAvailable(ymd, slot, now) {
    if (!ymd) return true;
    var t = mskParts(now || new Date());
    if (ymd < t.ymd) return false;
    if (ymd > t.ymd) return true;
    return slot[0] * 60 > t.minutes;
  }

  function dateWords(ymd) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd || '');
    if (!m) return '';
    return Number(m[3]) + ' ' + MONTHS[Number(m[2]) - 1];
  }

  function slotWords(slot) { return 'с ' + slot[0] + ' до ' + slot[1] + ' часов'; }

  function chocPrepositional(choc) {
    var map = { 'молочный': 'молочном', 'белый': 'белом', 'молочный и белый': 'молочном и белом', 'белый и молочный': 'белом и молочном' };
    return map[choc] || null;
  }

  /* Текст заявки. state: {item, sel:{format,count,choc,source}, extras:{plitka,banan}, when:{date,slot,agree}, addr, card} */
  function buildText(state, data) {
    var item = state.item, sel = state.sel || {}, ladders = data.price_ladders, ex = data.extras;
    var parts = ['Здравствуйте!'];
    var price = selectionPrice(item, sel, ladders);
    var choc = sel.choc || item.chocolate;
    if (isVariable(item, ladders)) {
      var kindWord = KIND_WORD[sel.format || item.kind];
      var count = sel.count || item.berries;
      var head = 'Хочу заказать ' + kindWord + ' ' + count + ' ' + berriesWord(count);
      var prep = chocPrepositional(choc);
      if (sel.source === 'hero' && asOnPhoto(item, sel) && prep) {
        parts.push(head + ' в ' + prep + ' шоколаде, как на фото (' + money(price) + ').');
      } else {
        parts.push(head + ' (' + money(price) + ').');
        if (choc) parts.push('Шоколад ' + choc + '.');
      }
    } else {
      var word = item.kind === 'nabor' ? 'набор ' : '';
      parts.push('Хочу заказать ' + word + '"' + item.title.replace(/"/g, '') + '" (' + money(price) + ').');
      if (sel.choc && sel.choc !== item.chocolate) parts.push('Шоколад ' + sel.choc + '.');
    }
    var extras = [];
    if (state.extras && state.extras.plitka) extras.push('шоколадная плитка с надписью (' + money(ex.plitka_s_nadpisyu.price) + ')');
    if (state.extras && state.extras.banan > 0) {
      var n = state.extras.banan;
      extras.push('бананы в шоколаде ' + n + ' шт (' + money(n * ex.banan_v_shokolade.price) + ')');
    }
    if (extras.length) {
      parts.push('Добавить: ' + extras.join(', ') + '. Итого без доставки ' + money(price + extrasTotal(state.extras, ex)) + '.');
    }
    var w = state.when || {};
    var question;
    if (w.agree || !w.date) {
      parts.push('Дату и время доставки хочу согласовать в переписке.');
      question = 'Подскажите, когда получится?';
    } else if (w.slot) {
      parts.push('Желаемая доставка ' + dateWords(w.date) + ' ' + slotWords(w.slot) + '.');
      question = 'Подскажите, получится к этому времени?';
    } else {
      parts.push('Желаемая доставка ' + dateWords(w.date) + ', время согласуем в переписке.');
      question = 'Подскажите, получится в этот день?';
    }
    if (state.addr) parts.push('Адрес: ' + state.addr.trim() + '.');
    if (state.card && (sel.format || item.kind) === 'nabor') parts.push('Текст открытки: "' + state.card.trim().replace(/"/g, '') + '".');
    parts.push('Стоимость доставки уточнит Татьяна.');
    parts.push(question);
    return parts.join(' ').replace(/\.\./g, '.');
  }

  var api = {
    TZ: TZ, SLOTS: SLOTS, BUDGETS: BUDGETS, money: money, berriesWord: berriesWord, berriesGen: berriesGen, exampleItem: exampleItem, panelView: panelView, giftsWord: giftsWord,
    ladderPrice: ladderPrice, ladderCounts: ladderCounts, isVariable: isVariable, nearestCount: nearestCount,
    inBudget: inBudget, filterShelf: filterShelf, budgetExample: budgetExample, nearestOutside: nearestOutside, tabOf: tabOf, selectionPrice: selectionPrice,
    extrasTotal: extrasTotal, asOnPhoto: asOnPhoto, photoCaption: photoCaption, mskParts: mskParts,
    todayMsk: todayMsk, isPastDate: isPastDate, slotAvailable: slotAvailable, dateWords: dateWords,
    slotWords: slotWords, buildText: buildText
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SL = api;
})(this);

/* Sweet liberty - интерфейс. Логика цен и текста - в logic.js (window.SL). */
(function () {
  'use strict';
  var SL = window.SL;
  var D;
  try { D = JSON.parse(document.getElementById('sl-data').textContent); } catch (e) { return; }
  var ITEMS = {};
  D.items.forEach(function (it) { ITEMS[it.id] = it; });
  var L = D.price_ladders;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var KEY = 'sl-demo-v1';
  var CHECK = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M5.5 12.5l4 4 9-9.5"/></svg>';
  var BUDGET_LABEL = { '3000': 'до 3 000 ₽', '3500': 'до 3 500 ₽', '6000': 'до 6 000 ₽', '6000plus': 'от 6 000 ₽' };
  /* неразрывные пробелы в подписях интерфейса (не в тексте заявки): предлоги, "₽", "-", число и единица */
  var NB = '\u00a0';
  var RE_SHORT = /(^|[\s("\u00a0])(в|во|с|со|и|а|на|но|по|от|до|к|ко|о|об|у|за|из|не|для|без) (?=\S)/gi;
  function nb(s) {
    s = String(s);
    for (var i = 0; i < 2; i++) s = s.replace(RE_SHORT, '$1$2' + NB);
    return s.replace(/ ₽/g, NB + '₽').replace(/ - /g, NB + '- ').replace(/(\d) (?=\d{3}(?!\d)|ягод|ягоды|ягода)/g, '$1' + NB).replace(/ (\d{1,3})(?=$|[^\d\s])/g, NB + '$1');
  }
  var LADDER_PHOTO = { 16: 'buket-yarkiy-16', 20: 'buket-molochnyy-20', 28: 'buket-molochnyy-28', 35: 'buket-35-belyy-kokos' };

  /* ---------- состояние ---------- */
  var S = {
    budget: 'all',
    order: null, /* {id, format, count, choc, source} */
    extras: { plitka: false, banan: 0 },
    when: { date: '', slot: null, agree: false },
    addr: '', card: '', text: '', dirty: false
  };
  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return;
      var v = JSON.parse(raw);
      if (v && typeof v === 'object') {
        ['budget', 'addr', 'card', 'text', 'dirty'].forEach(function (k) { if (k in v) S[k] = v[k]; });
        if (v.order && ITEMS[v.order.id]) S.order = v.order;
        if (v.extras) S.extras = { plitka: !!v.extras.plitka, banan: Math.max(0, Math.min(30, v.extras.banan | 0)) };
        if (v.when) S.when = { date: v.when.date || '', slot: Array.isArray(v.when.slot) ? v.when.slot : null, agree: !!v.when.agree };
      }
    } catch (e) { /* хранилище недоступно: работаем без сохранения */ }
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* приватный режим */ }
  }
  load();
  if (!BUDGET_LABEL[S.budget]) S.budget = 'all';
  
  /* ---------- крупный системный шрифт: text-size-adjust не меняет em у блоков без текста ---------- */
  (function () {
    var mk = function (fixed) {
      var el = document.createElement('span');
      el.className = 'ts-probe' + (fixed ? ' ts-fixed' : '');
      el.setAttribute('aria-hidden', 'true');
      el.textContent = 'ЖЖЖЖЖЖЖЖЖЖ';
      document.body.appendChild(el);
      return el;
    };
    var a = mk(false), b = mk(true);
    var fit = function () {
      var k = a.getBoundingClientRect().width / b.getBoundingClientRect().width;
      if (k > 0 && isFinite(k)) document.documentElement.style.setProperty('--ts', String(Math.max(1, Math.round(k * 100) / 100)));
    };
    fit();
    window.addEventListener('resize', fit);
  })();

  /* ---------- меню ---------- */
  var menuBtn = $('[data-menu-toggle]'), menu = $('[data-menu]');
  function setMenu(open) {
    if (!menuBtn || !menu) return;
    menu.hidden = !open;
    menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  }
  if (menuBtn) {
    menuBtn.addEventListener('click', function () { setMenu(menu.hidden); });
    menu.addEventListener('click', function (e) { if (e.target.closest('a')) setMenu(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !menu.hidden) { setMenu(false); menuBtn.focus(); } });
    document.addEventListener('click', function (e) { if (!menu.hidden && !e.target.closest('[data-header]')) setMenu(false); });
  }

  /* ---------- полка и бюджет ---------- */
  /* v2: три ленты (наборы, букеты, с цветами). Один ряд чипов бюджета фильтрует все три.
     На телефоне ленты листаются вбок, с 768 px - сетка. Лимита "Показать ещё" нет. */
  var shelf = $('[data-shelf]');
  var bands = $$('[data-band]');
  function scrollToShelf() {
    var t = $('#podarki');
    if (t) t.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  }
  function isRow(track) { return getComputedStyle(track).display === 'flex'; }
  function cardStep(track) {
    var c = $$('.card', track).filter(function (x) { return !x.hidden; })[0];
    if (!c) return track.clientWidth * 0.8;
    var gap = parseFloat(getComputedStyle(track).columnGap) || 12;
    return c.getBoundingClientRect().width + gap;
  }
  function updateArrows(band) {
    var track = $('[data-band-track]', band), prev = $('[data-band-prev]', band), next = $('[data-band-next]', band);
    if (!track || !prev || !next) return;
    var max = track.scrollWidth - track.clientWidth;
    prev.parentNode.hidden = max < 4;
    prev.disabled = track.scrollLeft <= 2;
    next.disabled = track.scrollLeft >= max - 2;
  }
  bands.forEach(function (band) {
    var track = $('[data-band-track]', band);
    if (!track) return;
    var tick = false;
    track.addEventListener('scroll', function () {
      if (tick) return;
      tick = true;
      requestAnimationFrame(function () { tick = false; updateArrows(band); });
    }, { passive: true });
    $$('[data-band-prev],[data-band-next]', band).forEach(function (btn) {
      btn.addEventListener('click', function () {
        var d = btn.hasAttribute('data-band-next') ? 1 : -1;
        track.scrollBy({ left: d * cardStep(track), behavior: reduce ? 'auto' : 'smooth' });
      });
    });
    /* фокус с клавиатуры на карточке за краем ленты: лента доводит карточку в кадр (без анимации - это действие с клавиатуры) */
    track.addEventListener('focusin', function (e) {
      if (!isRow(track) || e.target === track) return;
      var c = e.target.closest('.card') || e.target;
      var r = c.getBoundingClientRect(), tr = track.getBoundingClientRect();
      var pad = parseFloat(getComputedStyle(track).paddingLeft) || 0;
      if (r.left < tr.left + pad - 1 || r.right > tr.right + 1) track.scrollBy({ left: r.left - tr.left - pad, behavior: 'auto' });
    });
    updateArrows(band);
  });
  window.addEventListener('resize', function () { bands.forEach(updateArrows); });

  /* плавная смена содержимого ленты: короткое появление видимых карточек, без движения при reduced motion */
  function reveal(cards) {
    if (reduce || !cards.length || !cards[0].animate) return;
    var delays = [0, 40, 75, 105, 130, 150];
    cards.slice(0, 6).forEach(function (c, i) {
      c.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }],
        { duration: 240, delay: delays[i], easing: 'cubic-bezier(.23,1,.32,1)', fill: 'backwards' });
    });
  }

  function renderShelf(animate) {
    $$('[data-budget]').forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-budget') === S.budget ? 'true' : 'false'); });
    $$('[data-shelf-budget]').forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-shelf-budget') === S.budget ? 'true' : 'false'); });
    if (!shelf) return;
    var total = 0;
    $$('[data-band]', shelf).forEach(function (band) {
      var tab = band.getAttribute('data-band');
      var track = $('[data-band-track]', band);
      var list = SL.filterShelf(D.items, S.budget === 'all' ? null : S.budget, tab);
      total += list.length;
      var near = null;
      if (!list.length && S.budget !== 'all') { near = SL.nearestOutside(D.items, S.budget, tab); if (near) list = [near]; }
      var ids = {};
      list.forEach(function (it, i) { ids[it.id] = i; });
      var cards = $$('[data-product]', track);
      var was = cards.filter(function (c) { return !c.hidden; }).map(function (c) { return c.getAttribute('data-product'); }).join();
      cards.forEach(function (c) {
        var id = c.getAttribute('data-product');
        c.hidden = ids[id] == null;
        c.classList.toggle('is-near', !!near && near.id === id);
      });
      var sorted = cards.slice().sort(function (a, b) {
        var x = ids[a.getAttribute('data-product')], y = ids[b.getAttribute('data-product')];
        return (x == null ? 999 : x) - (y == null ? 999 : y);
      });
      /* DOM переставляется только при смене порядка, иначе фокус на карточке сбрасывается */
      if (sorted.some(function (c, i) { return c !== cards[i]; })) {
        var tail = track.querySelector('.card-more');
        sorted.forEach(function (c) { track.insertBefore(c, tail); });
      }
      var cnt = $('[data-band-count]', band);
      if (cnt) cnt.textContent = near ? '0' : String(list.length);
      var nl = $('[data-band-near]', band);
      if (nl) {
        nl.hidden = !near;
        if (near) nl.textContent = nb('В бюджете ' + BUDGET_LABEL[S.budget] + ' здесь ничего нет. Ближайший вариант:');
      }
      var now = sorted.filter(function (c) { return !c.hidden; });
      if (animate && was !== now.map(function (c) { return c.getAttribute('data-product'); }).join()) {
        if (isRow(track) && track.scrollLeft) track.scrollTo({ left: 0, behavior: 'auto' });
        reveal(now);
      }
      updateArrows(band);
    });
    var st = $('[data-shelf-status]');
    if (st) {
      var txt = total + ' ' + SL.giftsWord(total);
      if (S.budget === 'all') txt += ', сначала недорогие';
      else if (S.budget === '6000plus') txt += ' ' + BUDGET_LABEL[S.budget] + ', сначала ближе к 6 000 ₽';
      else txt += ' ' + BUDGET_LABEL[S.budget] + ', сначала ближе к верхней границе';
      st.textContent = nb(txt);
    }
    /* активный чип в ряду, который листается вбок, - в зоне видимости */
    var on = $('[data-shelf-budget][aria-pressed="true"]');
    var row = on && on.parentNode;
    if (row && row.scrollWidth > row.clientWidth + 2) {
      var r = on.getBoundingClientRect(), rr = row.getBoundingClientRect();
      if (r.left < rr.left || r.right > rr.right) row.scrollBy({ left: r.left - rr.left - 20, behavior: reduce ? 'auto' : 'smooth' });
    }
  }
  function setBudget(b, scroll) {
    S.budget = BUDGET_LABEL[b] ? b : 'all';
    save(); renderShelf(true);
    if (scroll) scrollToShelf();
  }
  $$('[data-budget]').forEach(function (a) {
    a.addEventListener('click', function (e) { e.preventDefault(); setBudget(a.getAttribute('data-budget'), true); });
  });
  $$('[data-budget-all]').forEach(function (a) {
    a.addEventListener('click', function (e) { e.preventDefault(); setBudget('all', true); });
  });
  $$('[data-shelf-budget]').forEach(function (b) {
    b.addEventListener('click', function () { setBudget(b.getAttribute('data-shelf-budget'), false); });
  });

  /* ---------- заявка ---------- */
  var panel = $('[data-order-panel]');
  var P = {};
  if (panel) {
    ['img', 'name', 'cap', 'warn', 'qtywrap', 'qtytoggle', 'qtybody', 'format', 'ladder', 'chocwrap', 'choc', 'plitka', 'banan', 'banan-n',
      'date', 'slots', 'agree', 'datehint', 'addr', 'cardwrap', 'card', 'text', 'dirty', 'rebuild', 'status', 'scroll'].forEach(function (k) {
      P[k] = panel.querySelector('[data-op-' + k + ']');
    });
    P.total = panel.querySelector('[data-total]');
    P.copy = panel.querySelector('[data-copy]');
    P.vk = panel.querySelector('a[data-send="vk"]');
    panel.querySelector('[data-x-plitka]').textContent = nb(SL.money(D.extras.plitka_s_nadpisyu.price));
    panel.querySelector('[data-x-banan]').textContent = nb(SL.money(D.extras.banan_v_shokolade.price));
  }

  function cur() { return S.order && ITEMS[S.order.id]; }
  function sel() {
    var it = cur(), o = S.order || {};
    return { format: o.format || it.kind, count: o.count || it.berries, choc: o.choc || it.chocolate, source: o.source };
  }
  function giftPrice() { var it = cur(); return SL.selectionPrice(it, sel(), L); }
  function total() { return giftPrice() + SL.extrasTotal(S.extras, D.extras); }

  function budgetWarn(sum) {
    if (S.budget === 'all') return '';
    if (SL.inBudget(sum, S.budget)) return '';
    var b = SL.BUDGETS[S.budget];
    if (b.max != null) return 'Больше выбранного бюджета ' + BUDGET_LABEL[S.budget] + ' на ' + SL.money(sum - b.max) + '.';
    return 'Меньше выбранного бюджета ' + BUDGET_LABEL[S.budget] + '.';
  }

  function chocOptions(it) {
    if (it.composition_fixed) {
      if (/на выбор/.test(it.chocolate)) return ['молочный', 'белый'];
      return [];
    }
    if (typeof it.berries !== 'number') return [];
    var base = ['молочный', 'белый', 'молочный и белый'];
    var same = { 'белый и молочный': 'молочный и белый' };
    var own = same[it.chocolate] || it.chocolate;
    if (base.indexOf(own) >= 0) return base;
    return [it.chocolate].concat(base);
  }

  function setText(force) {
    if (!P.text) return;
    if (S.dirty && !force) { P.dirty.hidden = false; return; }
    var it = cur();
    var s = sel();
    var st = {
      item: it, sel: { format: s.format, count: s.count, choc: s.choc, source: s.source },
      extras: S.extras, addr: S.addr, card: S.card,
      when: { date: SL.isPastDate(S.when.date, new Date()) ? '' : S.when.date, slot: S.when.slot, agree: S.when.agree }
    };
    S.text = SL.buildText(st, D);
    S.dirty = false;
    P.text.value = S.text;
    P.dirty.hidden = true;
  }

  function renderSlots() {
    var now = new Date();
    var today = SL.todayMsk(now);
    P.date.min = today;
    var d = S.when.date;
    var past = d && SL.isPastDate(d, now);
    P.datehint.hidden = !past;
    if (past) { P.datehint.textContent = nb('Эта дата уже прошла. Выберите другую или согласуйте в переписке.'); }
    P.slots.innerHTML = '';
    SL.SLOTS.forEach(function (sl) {
      var b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('role', 'radio');
      b.textContent = 'с ' + sl[0] + ' до ' + sl[1];
      var ok = !S.when.agree && !!d && !past && SL.slotAvailable(d, sl, now);
      b.disabled = !ok;
      var on = !!S.when.slot && S.when.slot[0] === sl[0] && ok;
      b.setAttribute('aria-checked', on ? 'true' : 'false');
      if (!d && !S.when.agree) b.title = 'Сначала выберите дату';
      b.addEventListener('click', function () {
        S.when.slot = sl; S.when.agree = false; afterChange();
      });
      P.slots.appendChild(b);
    });
    if (S.when.slot && (!d || past || !SL.slotAvailable(d, S.when.slot, now))) S.when.slot = null;
    P.date.disabled = S.when.agree;
    P.agree.checked = S.when.agree;
    if (P.date.value !== (S.when.date || '')) P.date.value = S.when.date || '';
  }

  function renderPanel() {
    var it = cur();
    if (!it || !panel) return;
    var s = sel();
    var variable = SL.isVariable(it, L);
    var view = SL.panelView(it, s, D.items, L); /* v1.3: при смене формата - заголовок и фото нового формата */
    if (P.img.getAttribute('src') !== view.photo.img) P.img.src = view.photo.img;
    P.img.alt = view.switched ? 'Пример оформления: ' + view.photo.title : it.title;
    P.img.setAttribute('data-photo-id', view.photo.id);
    P.name.textContent = nb(view.name);
    P.cap.textContent = nb(view.cap);
    var sum = total();
    P.total.textContent = SL.money(sum); /* без NBSP: итог читает qa-сценарий, перенос запрещён классом .nw */
    var w = budgetWarn(sum);
    P.warn.hidden = !w;
    P.warn.textContent = nb(w);
    // количество
    P.qtywrap.hidden = !variable;
    if (variable) {
      $$('[data-format]', P.format).forEach(function (b) { b.setAttribute('aria-checked', b.getAttribute('data-format') === s.format ? 'true' : 'false'); });
      P.ladder.innerHTML = '';
      SL.ladderCounts(L, s.format).forEach(function (c) {
        var p = SL.ladderPrice(L, s.format, c);
        var over = S.budget !== 'all' && !SL.inBudget(p + SL.extrasTotal(S.extras, D.extras), S.budget);
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'ld-opt' + (over ? ' over' : '');
        b.setAttribute('role', 'radio');
        b.setAttribute('data-count', c);
        b.setAttribute('aria-checked', c === s.count ? 'true' : 'false');
        /* v1.3: пометка бюджета под числом ягод, цена всегда в правой колонке (раньше пометка выталкивала цену за край) */
        b.innerHTML = '<span class="ck">' + CHECK + '</span><span class="lb"><span class="c">' + c + NB + SL.berriesWord(c) + '</span>' +
          (over ? '<span class="ov">' + (SL.BUDGETS[S.budget].max != null ? 'больше бюджета' : 'меньше бюджета') + '</span>' : '') +
          '</span><span class="dots" aria-hidden="true"></span><span class="p">' + nb(SL.money(p)) + '</span>';
        b.addEventListener('click', function () { S.order.count = c; S.order.format = s.format; afterChange(); });
        P.ladder.appendChild(b);
      });
    }
    // шоколад
    var opts = chocOptions(it);
    P.chocwrap.hidden = !opts.length;
    P.choc.innerHTML = '';
    var chosen = s.choc;
    if (opts.length && opts.indexOf(chosen) < 0) chosen = opts[0];
    opts.forEach(function (o, i) {
      var b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('role', 'radio');
      var label = o.charAt(0).toUpperCase() + o.slice(1);
      if (o === it.chocolate && !it.composition_fixed) label += ' (как на фото)';
      b.textContent = label;
      b.setAttribute('aria-checked', o === chosen ? 'true' : 'false');
      b.addEventListener('click', function () { S.order.choc = o; afterChange(); });
      P.choc.appendChild(b);
    });
    // добавки
    P.plitka.checked = !!S.extras.plitka;
    P['banan-n'].textContent = S.extras.banan;
    // открытка только у наборов
    P.cardwrap.hidden = s.format !== 'nabor';
    if (P.addr.value !== S.addr) P.addr.value = S.addr;
    if (P.card.value !== S.card) P.card.value = S.card;
    renderSlots();
    setText(false);
    P.vk.href = D.vk;
  }

  function markCards() {
    $$('[data-product]').forEach(function (c) {
      var id = c.getAttribute('data-product');
      var picked = S.order && S.order.id === id;
      c.classList.toggle('is-picked', !!picked);
      var el = c.querySelector('[data-card-sel]');
      if (el) {
        el.hidden = !picked;
        if (picked) {
          var it = ITEMS[id], s = sel();
          var what = SL.isVariable(it, L) ? ((s.format === 'nabor' ? 'набор ' : 'букет ') + s.count + ' ' + SL.berriesWord(s.count) + ', ') : '';
          el.textContent = nb('В заявке: ' + what + SL.money(total()));
        }
      }
    });
  }

  function afterChange() {
    save();
    renderPanel();
    markCards();
  }

  /* открытие и закрытие, назад в браузере закрывает лист */
  var lastFocus = null;
  function openPanel(id, opts) {
    if (!panel || !ITEMS[id]) return;
    opts = opts || {};
    var it = ITEMS[id];
    if (!S.order || S.order.id !== id || opts.fresh) {
      S.order = { id: id, format: it.kind, count: it.berries, choc: it.chocolate, source: opts.source || 'shelf' };
      if (opts.count && SL.isVariable(it, L)) S.order.count = opts.count;
      S.dirty = false;
    } else if (opts.source) {
      S.order.source = opts.source;
    }
    lastFocus = document.activeElement;
    afterChange();
    var showQty = !!opts.qty && SL.isVariable(it, L);
    P.qtybody.hidden = !showQty;
    P.qtytoggle.setAttribute('aria-expanded', showQty ? 'true' : 'false');
    P.status.textContent = '';
    P.status.className = 'op-status';
    if (!panel.open) {
      try { panel.showModal(); } catch (e) { panel.setAttribute('open', ''); }
      document.documentElement.classList.add('op-lock');
      try { history.pushState({ slOrder: 1 }, ''); } catch (e) { }
    }
    if (P.scroll) P.scroll.scrollTop = 0;
    if (showQty) {
      var on = P.ladder.querySelector('[aria-checked="true"]');
      (on || P.qtytoggle).focus({ preventScroll: true });
      P.qtybody.scrollIntoView({ block: 'nearest' });
    } else {
      panel.querySelector('[data-op-close]').focus({ preventScroll: true });
    }
  }
  function hidePanel() {
    if (!panel) return;
    if (panel.open) { try { panel.close(); } catch (e) { panel.removeAttribute('open'); } }
    document.documentElement.classList.remove('op-lock');
    if (lastFocus && document.contains(lastFocus)) { try { lastFocus.focus({ preventScroll: true }); } catch (e) { } }
  }
  function closePanel() {
    if (history.state && history.state.slOrder) history.back();
    else hidePanel();
  }
  window.addEventListener('popstate', function () { if (panel && panel.open) hidePanel(); });
  if (history.state && history.state.slOrder) { try { history.replaceState(null, ''); } catch (e) { } }

  if (panel) {
    panel.addEventListener('cancel', function (e) { e.preventDefault(); closePanel(); });
    panel.addEventListener('click', function (e) { if (e.target === panel) closePanel(); });
    panel.querySelector('[data-op-close]').addEventListener('click', closePanel);
    P.qtytoggle.addEventListener('click', function () {
      var open = P.qtybody.hidden;
      P.qtybody.hidden = !open;
      P.qtytoggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    $$('[data-format]', P.format).forEach(function (b) {
      b.addEventListener('click', function () {
        var f = b.getAttribute('data-format');
        var s = sel();
        S.order.format = f;
        S.order.count = SL.nearestCount(L, f, s.count);
        afterChange();
      });
    });
    P.plitka.addEventListener('change', function () { S.extras.plitka = P.plitka.checked; afterChange(); });
    $$('button', P.banan).forEach(function (b) {
      b.addEventListener('click', function () {
        S.extras.banan = Math.max(0, Math.min(30, S.extras.banan + Number(b.getAttribute('data-d'))));
        afterChange();
      });
    });
    P.date.addEventListener('change', function () {
      S.when.date = P.date.value; S.when.agree = false;
      afterChange();
    });
    P.agree.addEventListener('change', function () {
      S.when.agree = P.agree.checked;
      if (S.when.agree) { S.when.slot = null; }
      afterChange();
    });
    P.addr.addEventListener('input', function () { S.addr = P.addr.value; save(); setText(false); });
    P.card.addEventListener('input', function () { S.card = P.card.value; save(); setText(false); });
    P.text.addEventListener('input', function () { S.text = P.text.value; S.dirty = true; save(); });
    P.rebuild.addEventListener('click', function () { S.dirty = false; setText(true); save(); });

    function status(msg, err) {
      P.status.textContent = nb(msg);
      P.status.className = 'op-status' + (err ? ' err' : '');
    }
    function manualCopy() {
      P.text.focus({ preventScroll: true });
      P.text.select();
      try { P.text.setSelectionRange(0, P.text.value.length); } catch (e) { }
      P.text.scrollIntoView({ block: 'nearest' });
    }
    function legacyCopy() {
      manualCopy();
      try { return document.execCommand('copy'); } catch (e) { return false; }
    }
    function copy(fromVk) {
      var text = P.text.value;
      var ok = function () { status(fromVk ? 'Текст заявки скопирован. Вставьте его в сообщение и отправьте Татьяне.' : 'Скопировано. Вставьте текст в сообщение и отправьте Татьяне.'); };
      var fail = function () {
        if (legacyCopy()) { ok(); return; }
        manualCopy();
        status('Не получилось скопировать автоматически. Текст выделен: скопируйте его вручную и отправьте Татьяне.', true);
      };
      try {
        if (navigator.clipboard && navigator.clipboard.writeText && window.isSecureContext) {
          navigator.clipboard.writeText(text).then(ok, fail);
        } else fail();
      } catch (e) { fail(); }
    }
    P.copy.addEventListener('click', function () { copy(false); });
    P.vk.addEventListener('click', function () { copy(true); });

    /* клавиатура на телефоне: высота листа по видимой области */
    var vv = window.visualViewport;
    if (vv) {
      var fit = function () {
        document.documentElement.style.setProperty('--vvh', vv.height + 'px');
        var a = document.activeElement;
        if (panel.open && a && panel.contains(a) && /INPUT|TEXTAREA/.test(a.tagName)) {
          a.scrollIntoView({ block: 'nearest' });
        }
      };
      vv.addEventListener('resize', fit);
      fit();
    }
  }

  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-order],[data-qty],[data-hero-order],[data-ladder] [data-count]');
    if (!b) return;
    e.preventDefault();
    if (b.hasAttribute('data-hero-order')) { openPanel(b.getAttribute('data-hero-id'), { source: 'hero' }); return; }
    if (b.closest('[data-ladder]')) {
      var c = Number(b.getAttribute('data-count'));
      var id = LADDER_PHOTO[c] || 'buket-35-belyy-kokos';
      openPanel(id, { source: 'ladder', count: c, fresh: true, qty: true });
      return;
    }
    var card = b.closest('[data-product]');
    if (!card) return;
    openPanel(card.getAttribute('data-product'), { source: 'shelf', qty: b.hasAttribute('data-qty') });
  });

  renderShelf(false);
  markCards();
})();
