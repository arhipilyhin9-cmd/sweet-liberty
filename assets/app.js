/* Sweet liberty - чистая логика заказа (цены, бюджет, даты, текст заявки).
   Без DOM: работает в браузере (window.SL) и в node (module.exports). */
(function (root) {
  'use strict';

  var TZ = 'Europe/Moscow';
  var MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  /* v3, п.6: шоколад в заявке. "как на фото" - по умолчанию */
  var CHOC_PHOTO = 'как на фото';
  var CHOC = [CHOC_PHOTO, 'молочный', 'белый', 'тёмный', 'розовый', 'микс'];
  /* v3, п.2: разделы как в её Instagram. Тип - по формату (tabOf), повод - по полю tags */
  var SECTIONS = {
    all: { label: 'Все' }, nabory: { tab: 'nabory', label: 'Наборы' }, bukety: { tab: 'bukety', label: 'Букеты' },
    cvety: { tab: 'cvety', label: 'С живыми цветами' }, detyam: { tag: 'detyam', label: 'Детям' },
    frukty: { tag: 'frukty', label: 'С фруктами и ягодами' }, nadpis: { tag: 'nadpis', label: 'С надписью' },
    muzhchine: { tag: 'muzhchine', label: 'Мужчине' }
  };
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

  /* v3, п.3: новинка из Instagram без цены */
  function isNovelty(item) { return !!item && (item.kind === 'novinka' || item.price == null); }

  function inSection(item, key) {
    var sc = SECTIONS[key];
    if (!sc || key === 'all') return true;
    if (sc.tab) return tabOf(item) === sc.tab;
    return (item.tags || []).indexOf(sc.tag) >= 0;
  }

  function inBudget(price, key) {
    var b = BUDGETS[key];
    if (!b) return true;
    if (b.max != null) return price <= b.max;
    return price >= b.min;
  }

  /* Отбор и порядок полки: внутри порога сначала самые близкие к границе. v3: раздел (section) вместе с бюджетом */
  function onShelf(it) { return it.kind !== 'dobavka' && !isNovelty(it); }
  /* v3.1, п.5: новинка с тегом раздела (например "С фруктами и ягодами") показывается в этом разделе,
     только без бюджета - цены у неё нет, обещать "в бюджете" нельзя */
  function novInSection(it, section, budget) {
    var sc = SECTIONS[section];
    return isNovelty(it) && !BUDGETS[budget] && !!sc && !!sc.tag && (it.tags || []).indexOf(sc.tag) >= 0;
  }
  /* v3.1, п.3: без бюджета первые карточки ленты - выбранные по силе фото (featured), дальше по цене.
     Новинки раздела - первыми. С бюджетом порядок прежний: ближе к границе */
  function shelfRank(it, featured) {
    if (isNovelty(it)) return -1;
    var f = featured && featured[tabOf(it)];
    var i = f ? f.indexOf(it.id) : -1;
    return i >= 0 ? i : 100;
  }
  function filterShelf(items, budget, tab, section, featured) {
    var list = items.filter(function (it) {
      if (tab && tab !== 'all' && tabOf(it) !== tab) return false;
      if (novInSection(it, section, budget)) return true;
      if (!onShelf(it)) return false;
      if (!inSection(it, section)) return false;
      return inBudget(it.price, budget);
    });
    var b = BUDGETS[budget];
    list.sort(function (x, y) {
      if (b && b.max != null) return (b.max - x.price) - (b.max - y.price);
      if (b && b.min != null) return (x.price - b.min) - (y.price - b.min);
      return (shelfRank(x, featured) - shelfRank(y, featured)) || ((x.price || 0) - (y.price || 0));
    });
    return list;
  }
  /* самая низкая цена в списке ("от 1 850 ₽" в строке статуса) */
  function minPrice(list) {
    var m = null;
    (list || []).forEach(function (it) { if (it.price != null && (m == null || it.price < m)) m = it.price; });
    return m;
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
  function nearestOutside(items, budget, tab, section) {
    var b = BUDGETS[budget];
    if (!b) return null;
    var best = null, bd = Infinity;
    (items || []).forEach(function (it) {
      if (!onShelf(it) || (tab && tabOf(it) !== tab) || !inSection(it, section) || inBudget(it.price, budget)) return;
      var d = b.max != null ? it.price - b.max : b.min - it.price;
      if (d < bd) { bd = d; best = it; }
    });
    return best;
  }

  /* Итог выбранного подарка (без доставки). */
  function selectionPrice(item, sel, ladders) {
    if (!item || isNovelty(item)) return null;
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
    var chocSame = !sel.choc || sel.choc === CHOC_PHOTO || sel.choc === item.chocolate;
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

  /* v3, п.5: желаемое время - свободное поле ("к 18:00"). Интервалов нет. */
  function cleanTime(t) {
    return String(t || '').replace(/["«»;]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40).replace(/[.,\s]+$/, '');
  }

  /* Самое позднее время, названное в поле: "18:00", "18.30", "к 18", "до 20", "в 9", "около 17". null - времени нет */
  function timeMinutes(t) {
    var s = cleanTime(t).toLowerCase(), best = null, m;
    var re1 = /(\d{1,2})[:.](\d{2})/g;
    while ((m = re1.exec(s))) {
      var h = +m[1], mi = +m[2];
      if (h < 24 && mi < 60) best = Math.max(best == null ? -1 : best, h * 60 + mi);
    }
    var re2 = /(^|[^\wа-яё])(к|в|до|около)\s*(\d{1,2})(?![\d:.])/g;
    while ((m = re2.exec(s))) {
      var hh = +m[3];
      if (hh < 24) best = Math.max(best == null ? -1 : best, hh * 60);
    }
    return best;
  }

  /* Сегодня по Москве, и названное время уже прошло */
  function timePassed(ymd, t, now) {
    if (!ymd) return false;
    var p = mskParts(now || new Date());
    if (ymd !== p.ymd) return ymd < p.ymd;
    var mins = timeMinutes(t);
    return mins != null && mins <= p.minutes;
  }

  function dateWords(ymd) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd || '');
    if (!m) return '';
    return Number(m[3]) + ' ' + MONTHS[Number(m[2]) - 1];
  }


  function chocPrepositional(choc) {
    var map = { 'молочный': 'молочном', 'белый': 'белом', 'молочный и белый': 'молочном и белом', 'белый и молочный': 'белом и молочном' };
    return map[choc] || null;
  }

  /* Текст заявки. state: {item, sel:{format,count,choc,source}, extras:{plitka,banan}, when:{date,time,agree}, addr, card, now} */
  function buildText(state, data) {
    var item = state.item, sel = state.sel || {}, ladders = data.price_ladders, ex = data.extras;
    var now = state.now || new Date();
    var parts = ['Здравствуйте!'];
    var price = selectionPrice(item, sel, ladders);
    var choc = sel.choc && sel.choc !== CHOC_PHOTO && sel.choc !== item.chocolate ? sel.choc : null;
    var title = '"' + String(item.title).replace(/"/g, '') + '"';
    if (isNovelty(item)) {
      parts.push('Хочу заказать ' + title + ' из новых работ в Instagram, цену уточню у вас.');
      if (choc) parts.push('Шоколад ' + choc + '.');
    } else if (isVariable(item, ladders)) {
      var kindWord = KIND_WORD[sel.format || item.kind];
      var count = sel.count || item.berries;
      var head = 'Хочу заказать ' + kindWord + ' ' + count + ' ' + berriesWord(count);
      var prep = chocPrepositional(item.chocolate);
      var same = asOnPhoto(item, sel);
      if (sel.source === 'hero' && same && prep) parts.push(head + ' в ' + prep + ' шоколаде, как на фото (' + money(price) + ').');
      else if (same) parts.push(head + ' (' + money(price) + '), как на фото ' + title + '.');
      else parts.push(head + ' (' + money(price) + '), оформление по примеру ' + title + '.');
      if (choc) parts.push('Шоколад ' + choc + '.');
    } else {
      var word = item.kind === 'nabor' ? 'набор ' : '';
      parts.push('Хочу заказать ' + word + title + ' (' + money(price) + ').');
      if (choc) parts.push('Шоколад ' + choc + '.');
    }
    var extras = [];
    if (state.extras && state.extras.plitka) extras.push('шоколадная плитка с надписью (' + money(ex.plitka_s_nadpisyu.price) + ')');
    if (state.extras && state.extras.banan > 0) {
      var n = state.extras.banan;
      extras.push('бананы в шоколаде ' + n + ' шт (' + money(n * ex.banan_v_shokolade.price) + ')');
    }
    if (extras.length) {
      parts.push('Добавить: ' + extras.join(', ') + '.' + (price == null ? '' : ' Итого без доставки ' + money(price + extrasTotal(state.extras, ex)) + '.'));
    }
    var w = state.when || {};
    var date = w.date && !isPastDate(w.date, now) ? w.date : '';
    /* R09 (v3.3): время к прошедшей дате - тоже прошедшее, отбрасывается вместе с датой */
    var time = w.date && !date ? '' : cleanTime(w.time);
    if (date && time && timePassed(date, time, now)) time = '';
    var question;
    if (w.agree || (!date && !time)) {
      parts.push('Дату и время доставки хочу согласовать в переписке.');
      question = 'Подскажите, когда получится?';
    } else if (!date) {
      parts.push('Удобное время ' + time + ', дату согласуем в переписке.');
      question = 'Подскажите, когда получится?';
    } else if (time) {
      parts.push('Желаемая доставка ' + dateWords(date) + ', ' + time + '.');
      question = 'Подскажите, получится к этому времени?';
    } else {
      parts.push('Желаемая доставка ' + dateWords(date) + ', время согласуем в переписке.');
      question = 'Подскажите, получится в этот день?';
    }
    if (state.addr && state.addr.trim()) parts.push('Адрес: ' + state.addr.trim() + '.');
    if (state.card && state.card.trim() && (sel.format || item.kind) === 'nabor') parts.push('Текст открытки: "' + state.card.trim().replace(/"/g, '') + '".');
    if (state.comment && state.comment.trim()) parts.push('Комментарий: ' + state.comment.trim().replace(/\s+/g, ' ').replace(/[.\s]+$/, '') + '.');
    parts.push('Стоимость доставки уточнит Татьяна.');
    parts.push(question);
    return parts.join(' ').replace(/\.\./g, '.').replace(/;/g, ',');
  }

  /* v3.1, п.2: карточка заказа для Татьяны - читается за 3 секунды. Пустые строки не попадают.
     state как у buildText + name, phone. Возвращает {title, sum, rows: [[метка, значение]], note} */
  function whenWords(w, now) {
    w = w || {};
    var date = w.date && !isPastDate(w.date, now) ? w.date : '';
    var time = w.date && !date ? '' : cleanTime(w.time);
    if (date && time && timePassed(date, time, now)) time = '';
    if (w.agree || (!date && !time)) return 'согласовать в переписке';
    if (!date) return time + ', дату согласовать';
    return dateWords(date) + ', ' + (time || 'время согласовать');
  }
  function orderCard(state, data) {
    var item = state.item, sel = state.sel || {}, ladders = data.price_ladders, ex = data.extras;
    var now = state.now || new Date();
    var rows = [];
    var add = function (k, v) { v = String(v == null ? '' : v).replace(/\s+/g, ' ').trim(); if (v) rows.push([k, v]); };
    var price = selectionPrice(item, sel, ladders);
    var nov = isNovelty(item);
    if (nov) add('Что', 'новая работа из Instagram');
    else if (isVariable(item, ladders)) {
      var f = sel.format || item.kind, c = sel.count || item.berries;
      add('Что', (f === 'nabor' ? 'Набор' : 'Букет') + ', ' + c + ' ' + berriesWord(c) + (asOnPhoto(item, sel) ? ', как на фото' : ', оформление по примеру фото'));
    } else add('Что', 'состав как на фото');
    var choc = sel.choc && sel.choc !== CHOC_PHOTO ? sel.choc : '';
    add('Шоколад', choc || (item.chocolate ? 'как на фото (' + String(item.chocolate).replace(' Callebaut', '') + ')' : 'как на фото'));
    var extras = [];
    if (state.extras && state.extras.plitka) extras.push('плитка с надписью ' + money(ex.plitka_s_nadpisyu.price));
    if (state.extras && state.extras.banan > 0) extras.push('бананы ' + state.extras.banan + ' шт ' + money(state.extras.banan * ex.banan_v_shokolade.price));
    add('Добавки', extras.join(', '));
    add('Когда', whenWords(state.when, now));
    add('Адрес', state.addr);
    if ((sel.format || item.kind) === 'nabor') add('Открытка', state.card ? '"' + String(state.card).trim().replace(/"/g, '') + '"' : '');
    add('Комментарий', state.comment);
    var who = [String(state.name || '').trim().replace(/\s+/g, ' '), String(state.phone || '').trim()].filter(Boolean).join(', ');
    add('Покупатель', who);
    return {
      title: String(item.title),
      sum: price == null ? 'Цену назвать покупателю' : money(price + extrasTotal(state.extras, ex)),
      rows: rows,
      note: 'Стоимость доставки уточнить'
    };
  }

  /* v3, п.4: имя и телефон обязательны. Телефон - от 10 до 15 цифр */
  function checkContact(name, phone) {
    var d = String(phone || '').replace(/\D/g, '');
    return {
      name: String(name || '').trim() ? '' : 'Укажите имя',
      phone: !d.length ? 'Укажите телефон, чтобы Татьяна могла ответить' : (d.length < 10 || d.length > 15 ? 'Проверьте номер: нужно 10 или 11 цифр' : '')
    };
  }

  /* Как заявка выглядит у Татьяны: текст и строка с именем и телефоном */
  function buildMessage(text, name, phone) {
    return String(text).trim() + '\n\nИмя: ' + String(name).trim().replace(/\s+/g, ' ') + '\nТелефон: ' + String(phone).trim();
  }

  var api = {
    TZ: TZ, CHOC: CHOC, CHOC_PHOTO: CHOC_PHOTO, SECTIONS: SECTIONS, isNovelty: isNovelty, inSection: inSection,
    cleanTime: cleanTime, timeMinutes: timeMinutes, orderCard: orderCard, whenWords: whenWords, minPrice: minPrice, shelfRank: shelfRank, timePassed: timePassed, checkContact: checkContact, buildMessage: buildMessage, BUDGETS: BUDGETS, money: money, berriesWord: berriesWord, berriesGen: berriesGen, exampleItem: exampleItem, panelView: panelView, giftsWord: giftsWord,
    ladderPrice: ladderPrice, ladderCounts: ladderCounts, isVariable: isVariable, nearestCount: nearestCount,
    inBudget: inBudget, filterShelf: filterShelf, budgetExample: budgetExample, nearestOutside: nearestOutside, tabOf: tabOf, selectionPrice: selectionPrice,
    extrasTotal: extrasTotal, asOnPhoto: asOnPhoto, photoCaption: photoCaption, mskParts: mskParts,
    todayMsk: todayMsk, isPastDate: isPastDate, dateWords: dateWords, buildText: buildText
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
  var KEY = 'sl-demo-v3'; /* v3: новая схема (раздел, время свободным полем, шоколад "как на фото") */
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
  /* имя и телефон в состояние не попадают: они живут только в полях листа (P09) */
  var S = {
    budget: 'all', section: 'all',
    order: null, /* {id, format, count, choc, source} */
    extras: { plitka: false, banan: 0 },
    when: { date: '', time: '', agree: false },
    addr: '', card: '', comment: '', text: '', dirty: false
  };
  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return;
      var v = JSON.parse(raw);
      if (v && typeof v === 'object') {
        ['budget', 'section', 'addr', 'card', 'comment', 'text', 'dirty'].forEach(function (k) { if (k in v) S[k] = v[k]; });
        if (v.order && ITEMS[v.order.id]) S.order = v.order;
        if (v.extras) S.extras = { plitka: !!v.extras.plitka, banan: Math.max(0, Math.min(30, v.extras.banan | 0)) };
        if (v.when) S.when = { date: v.when.date || '', time: String(v.when.time || '').slice(0, 40), agree: !!v.when.agree };
      }
    } catch (e) { /* хранилище недоступно: работаем без сохранения */ }
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* приватный режим */ }
  }
  load();
  if (!BUDGET_LABEL[S.budget]) S.budget = 'all';
  if (!SL.SECTIONS[S.section]) S.section = 'all';
  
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
    $$('[data-shelf-section]').forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-shelf-section') === S.section ? 'true' : 'false'); });
    if (!shelf) return;
    var total = 0, found = [];
    var budget = S.budget === 'all' ? null : S.budget;
    $$('[data-band]', shelf).forEach(function (band) {
      var tab = band.getAttribute('data-band');
      var track = $('[data-band-track]', band);
      /* v3, п.2: раздел и бюджет вместе. Лента скрыта, если в разделе нет её позиций ни в каком бюджете */
      band.hidden = !SL.filterShelf(D.items, null, tab, S.section, D.featured).length;
      if (band.hidden) return;
      var list = SL.filterShelf(D.items, budget, tab, S.section, D.featured);
      total += list.length;
      found = found.concat(list);
      var near = null;
      if (!list.length && budget) { near = SL.nearestOutside(D.items, budget, tab, S.section); if (near) list = [near]; }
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
      applyCollapse(band);
    });
    var secName = S.section === 'all' ? '' : ' в разделе "' + SL.SECTIONS[S.section].label + '"';
    var empty = $('[data-shelf-empty]');
    if (empty) {
      empty.hidden = total > 0 || S.budget === 'all';
      if (!empty.hidden) $('[data-shelf-empty-t]', empty).textContent = nb('В бюджете ' + BUDGET_LABEL[S.budget] + secName + ' ничего нет. Ниже ближайшие варианты.');
    }
    var st = $('[data-shelf-status]');
    if (st) {
      var txt = total + ' ' + SL.giftsWord(total) + secName;
      var mp = SL.minPrice(found);
      if (S.budget === 'all') txt += mp != null ? ', от ' + SL.money(mp) : '';
      else if (S.budget === '6000plus') txt += ' ' + BUDGET_LABEL[S.budget] + ', сначала ближе к 6 000 ₽';
      else txt += ' ' + BUDGET_LABEL[S.budget] + ', сначала ближе к верхней границе';
      st.textContent = nb(txt);
    }
    /* активный чип в ряду, который листается вбок, - в зоне видимости */
    ['[data-shelf-budget][aria-pressed="true"]', '[data-shelf-section][aria-pressed="true"]'].forEach(function (q) {
      var on = $(q);
      var row = on && on.parentNode;
      if (!row || row.scrollWidth <= row.clientWidth + 2) return;
      /* v3.2, п.5: в ряду разделов "Все" закреплено слева, активный чип не должен уйти под него */
      var pin = $('.chip-pin', row), rr = row.getBoundingClientRect(), r = on.getBoundingClientRect();
      if (on === pin) { if (row.scrollLeft) row.scrollTo({ left: 0, behavior: reduce ? 'auto' : 'smooth' }); return; }
      var left = rr.left + (pin && pin !== on ? pin.getBoundingClientRect().width + 8 : 0);
      /* отступ от закреплённого чипа - сколько позволяет ширина: длинный чип на узком экране не уходит за край */
      var pad = Math.max(0, Math.min(12, rr.right - left - r.width - 4));
      if (r.left < left || r.right > rr.right - 4) row.scrollBy({ left: r.left - left - pad, behavior: reduce ? 'auto' : 'smooth' });
    });
  }
  /* v3.1, п.4: на ПК без раздела и бюджета каждая лента показывает 2 ряда, остальное - кнопкой "Показать все".
     С разделом или бюджетом видно всё найденное. На телефоне ленты листаются вбок, сворачивать нечего */
  var expanded = {};
  function applyCollapse(band) {
    var track = $('[data-band-track]', band), wrap = $('[data-band-morewrap]', band);
    if (!track) return;
    var cards = $$('[data-product]', track).filter(function (c) { return !c.hidden; });
    cards.forEach(function (c) { c.classList.remove('is-more'); });
    if (!wrap) return;
    var on = !band.hidden && !isRow(track) && S.budget === 'all' && S.section === 'all' && !expanded[band.getAttribute('data-band')];
    var more = 0;
    if (on) {
      var cols = getComputedStyle(track).gridTemplateColumns.split(' ').filter(Boolean).length || 4;
      /* v3.2, п.1: не меньше 2 рядов карточек (cols * 2) и последний ряд до кнопки без дырок:
         добираем карточки, пока занятые клетки не кратны числу колонок (двойная карточка = 4 клетки) */
      var target = cols * 2, used = 0, shown = 0, stop = false;
      cards.forEach(function (c) {
        var gs = getComputedStyle(c), cells = /span 2/.test(gs.gridColumnStart + ' ' + gs.gridColumnEnd) ? 4 : 1;
        if (!stop && shown >= target && used % cols === 0) stop = true;
        if (stop) { c.classList.add('is-more'); more++; } else { used += cells; shown++; }
      });
    }
    wrap.hidden = !more;
    if (more) $('[data-band-more-n]', wrap).textContent = '(' + cards.length + ')';
  }
  bands.forEach(function (band) {
    var btn = $('[data-band-more]', band);
    if (!btn) return;
    btn.addEventListener('click', function () {
      var first = $('[data-product].is-more', band);
      expanded[band.getAttribute('data-band')] = true;
      applyCollapse(band);
      /* фокус на первой открывшейся карточке */
      var a = first && first.querySelector('a[data-order]');
      if (a) a.focus({ preventScroll: false });
    });
  });
  window.addEventListener('resize', function () { bands.forEach(applyCollapse); });
  function setBudget(b, scroll) {
    S.budget = BUDGET_LABEL[b] ? b : 'all';
    save(); renderShelf(true);
    if (scroll) scrollToShelf();
  }
  /* v3.2, п.5: затухание справа показывает, что ряд листается; у конца ряда оно снимается */
  $$('.sh-row .sh-chips').forEach(function (row) {
    var upd = function () { row.classList.toggle('at-end', row.scrollLeft + row.clientWidth >= row.scrollWidth - 2); };
    row.addEventListener('scroll', upd, { passive: true });
    window.addEventListener('resize', upd);
    upd();
  });
  function setSection(k) {
    S.section = SL.SECTIONS[k] ? k : 'all';
    save(); renderShelf(true);
  }
  $$('[data-shelf-section]').forEach(function (b) {
    b.addEventListener('click', function () { setSection(b.getAttribute('data-shelf-section')); });
  });
  $$('[data-shelf-reset]').forEach(function (b) {
    b.addEventListener('click', function () { setBudget('all', false); });
  });
  $$('[data-budget]').forEach(function (a) {
    a.addEventListener('click', function (e) { e.preventDefault(); setBudget(a.getAttribute('data-budget'), true); });
  });
  $$('[data-budget-all]').forEach(function (a) {
    /* "Смотреть все подарки" сбрасывает и бюджет, и раздел */
    a.addEventListener('click', function (e) { e.preventDefault(); S.section = 'all'; setBudget('all', true); });
  });
  $$('[data-shelf-budget]').forEach(function (b) {
    b.addEventListener('click', function () { setBudget(b.getAttribute('data-shelf-budget'), false); });
  });

  /* ---------- заявка ---------- */
  var panel = $('[data-order-panel]');
  var P = {};
  if (panel) {
    ['img', 'name', 'cap', 'warn', 'qtywrap', 'qtytoggle', 'qtybody', 'format', 'ladder', 'chocwrap', 'choc', 'plitka', 'banan', 'banan-n',
      'date', 'time', 'agree', 'datehint', 'addr', 'cardwrap', 'card', 'text', 'dirty', 'rebuild', 'status', 'status2', 'scroll',
      'totalwrap', 'ask', 'sum2', 'uname', 'uphone', 'uname-err', 'uphone-err', 'send', 'form', 'done', 'oc-img', 'oc-title', 'oc-sum', 'oc-rows', 'oc-time',
      'comment', 'manual', 'more',
      'back', 'finish'].forEach(function (k) {
      P[k] = panel.querySelector('[data-op-' + k + ']');
    });
    P.total = panel.querySelector('[data-total]');
    P.copy = panel.querySelector('[data-copy]');
    P.copy2 = panel.querySelector('[data-copy2]');
    P.vk = panel.querySelector('a[data-send="vk"]');
    P.vk2 = panel.querySelector('a[data-send="vk2"]');
    panel.querySelector('[data-x-plitka]').textContent = nb(SL.money(D.extras.plitka_s_nadpisyu.price));
    panel.querySelector('[data-x-banan]').textContent = nb(SL.money(D.extras.banan_v_shokolade.price));
  }

  function cur() { return S.order && ITEMS[S.order.id]; }
  function sel() {
    var it = cur(), o = S.order || {};
    return { format: o.format || it.kind, count: o.count || it.berries, choc: o.choc || SL.CHOC_PHOTO, source: o.source };
  }
  function giftPrice() { var it = cur(); return SL.selectionPrice(it, sel(), L); }
  function total() { var g = giftPrice(); return g == null ? null : g + SL.extrasTotal(S.extras, D.extras); }

  function budgetWarn(sum) {
    if (S.budget === 'all' || sum == null) return '';
    if (SL.inBudget(sum, S.budget)) return '';
    var b = SL.BUDGETS[S.budget];
    if (b.max != null) return 'Больше выбранного бюджета ' + BUDGET_LABEL[S.budget] + ' на ' + SL.money(sum - b.max) + '.';
    return 'Меньше выбранного бюджета ' + BUDGET_LABEL[S.budget] + '.';
  }

  /* v3, п.6: как на фото, молочный, белый, тёмный, розовый, микс. Фиксированный состав - шоколад как на фото
     (кроме позиции "молочный или белый на выбор") */
  function chocOptions(it) {
    if (it.composition_fixed) return /на выбор/.test(it.chocolate || '') ? ['молочный', 'белый'] : [];
    if (SL.isNovelty(it) || typeof it.berries === 'number') return SL.CHOC.slice();
    return [];
  }

  function whenNow() { return new Date(); }

  function setText(force) {
    if (!P.text) return;
    if (S.dirty && !force) { P.dirty.hidden = false; return; }
    var it = cur();
    var s = sel();
    var st = {
      item: it, sel: { format: s.format, count: s.count, choc: s.choc, source: s.source },
      extras: S.extras, addr: S.addr, card: S.card, comment: S.comment, now: whenNow(),
      when: { date: S.when.date, time: S.when.time, agree: S.when.agree }
    };
    S.text = SL.buildText(st, D);
    S.dirty = false;
    P.text.value = S.text;
    P.dirty.hidden = true;
  }

  /* v3, п.5: дата и свободное поле времени. Прошедшая дата недоступна, прошедшее сегодня время не идёт в заявку */
  function renderWhen() {
    var now = whenNow();
    P.date.min = SL.todayMsk(now);
    var d = S.when.date;
    var past = d && SL.isPastDate(d, now);
    var tpast = !past && !S.when.agree && d && SL.timePassed(d, S.when.time, now);
    P.datehint.hidden = !(past || tpast) || S.when.agree;
    if (past) P.datehint.textContent = nb('Эта дата уже прошла. Выберите другую или согласуйте в переписке.');
    else if (tpast) P.datehint.textContent = nb('Это время сегодня уже прошло. Укажите другое или согласуйте в переписке.');
    P.date.disabled = S.when.agree;
    P.time.disabled = S.when.agree;
    P.agree.checked = S.when.agree;
    if (P.date.value !== (S.when.date || '')) P.date.value = S.when.date || '';
    if (P.time.value !== (S.when.time || '')) P.time.value = S.when.time || '';
  }

  function renderPanel() {
    var it = cur();
    if (!it || !panel) return;
    var s = sel();
    var variable = SL.isVariable(it, L);
    var nov = SL.isNovelty(it);
    var view = SL.panelView(it, s, D.items, L); /* v1.3: при смене формата - заголовок и фото нового формата */
    if (P.img.getAttribute('src') !== view.photo.img) P.img.src = view.photo.img;
    P.img.alt = view.switched ? 'Пример оформления: ' + view.photo.title : it.title;
    P.img.setAttribute('data-photo-id', view.photo.id);
    P.name.textContent = nb(view.name);
    P.cap.textContent = nb(nov ? 'Новая работа из Instagram студии' : view.cap);
    var sum = total();
    /* новинка без цены: вместо суммы "Цену подскажет Татьяна" */
    P.totalwrap.hidden = sum == null;
    P.ask.hidden = sum != null;
    P.total.textContent = sum == null ? '' : SL.money(sum); /* без NBSP: итог читает qa-сценарий, перенос запрещён классом .nw */
    /* v3.2, п.3: итог одной строкой перед "Отправить заявку", у новинки - "Цену подскажет Татьяна" */
    if (P.sum2) {
      P.sum2.textContent = '';
      if (sum == null) P.sum2.textContent = 'Цену подскажет Татьяна';
      else {
        var b2 = document.createElement('b');
        b2.className = 'nw';
        b2.textContent = SL.money(sum);
        P.sum2.append('Итого ', b2, ', доставка отдельно');
      }
    }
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
    opts.forEach(function (o) {
      var b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('role', 'radio');
      b.setAttribute('data-choc', o);
      b.textContent = o.charAt(0).toUpperCase() + o.slice(1);
      b.setAttribute('aria-checked', o === s.choc ? 'true' : 'false');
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
    if (P.comment.value !== S.comment) P.comment.value = S.comment;
    /* адрес или открытка уже заполнены - блок раскрыт, чтобы их было видно */
    if ((S.addr || (S.card && s.format === 'nabor')) && !P.more.open) P.more.open = true;
    renderWhen();
    setText(false);
    P.vk.href = D.vk;
    P.vk2.href = D.vk;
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
          var it = ITEMS[id], s = sel(), sum = total();
          var what = SL.isVariable(it, L) ? ((s.format === 'nabor' ? 'набор ' : 'букет ') + s.count + ' ' + SL.berriesWord(s.count) + ', ') : '';
          el.textContent = nb('В заявке: ' + what + (sum == null ? 'цену подскажет Татьяна' : SL.money(sum)));
        }
      }
    });
  }

  function afterChange() {
    save();
    renderPanel();
    markCards();
  }

  /* экран формы или экран результата */
  function showDone(on) {
    P.form.hidden = on;
    P.done.hidden = !on;
    if (P.scroll) P.scroll.scrollTop = 0;
  }

  /* открытие и закрытие, назад в браузере закрывает лист */
  var lastFocus = null;
  function openPanel(id, opts) {
    if (!panel || !ITEMS[id]) return;
    opts = opts || {};
    var it = ITEMS[id];
    if (!S.order || S.order.id !== id || opts.fresh) {
      S.order = { id: id, format: it.kind, count: it.berries, choc: SL.CHOC_PHOTO, source: opts.source || 'shelf' };
      if (opts.count && SL.isVariable(it, L)) S.order.count = opts.count;
      S.dirty = false;
    } else if (opts.source) {
      S.order.source = opts.source;
    }
    lastFocus = document.activeElement;
    afterChange();
    showDone(false);
    clearErrors();
    var showQty = !!opts.qty && SL.isVariable(it, L);
    P.qtybody.hidden = !showQty;
    P.qtytoggle.setAttribute('aria-expanded', showQty ? 'true' : 'false');
    [P.status, P.status2].forEach(function (x) { x.textContent = ''; x.className = 'op-status'; });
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

  function clearErrors() {
    if (!panel) return;
    [['uname', 'uname-err'], ['uphone', 'uphone-err']].forEach(function (k) {
      P[k[1]].hidden = true;
      P[k[1]].textContent = '';
      P[k[0]].removeAttribute('aria-invalid');
    });
  }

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
    P.time.addEventListener('input', function () {
      S.when.time = P.time.value.slice(0, 40);
      save(); renderWhen(); setText(false);
    });
    P.agree.addEventListener('change', function () {
      S.when.agree = P.agree.checked;
      afterChange();
    });
    P.addr.addEventListener('input', function () { S.addr = P.addr.value; save(); setText(false); });
    P.card.addEventListener('input', function () { S.card = P.card.value; save(); setText(false); });
    P.comment.addEventListener('input', function () { S.comment = P.comment.value.slice(0, 300); save(); setText(false); });
    P.text.addEventListener('input', function () { S.text = P.text.value; S.dirty = true; save(); });
    P.rebuild.addEventListener('click', function () { S.dirty = false; setText(true); save(); });

    function status(el, msg, err) {
      el.textContent = nb(msg);
      el.className = 'op-status' + (err ? ' err' : '');
    }
    function manualCopy() {
      P.manual.open = true;
      P.text.focus({ preventScroll: true });
      P.text.select();
      try { P.text.setSelectionRange(0, P.text.value.length); } catch (e) { }
      P.text.scrollIntoView({ block: 'nearest' });
    }
    function legacyCopy() {
      var ta = document.createElement('textarea');
      ta.value = P.text.value;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
      panel.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      panel.removeChild(ta);
      return ok;
    }
    function copy(fromVk, el) {
      var text = P.text.value;
      var ok = function () { status(el, fromVk ? 'Текст заявки скопирован. Вставьте его в сообщение и отправьте Татьяне.' : 'Скопировано. Вставьте текст в сообщение и отправьте Татьяне.'); };
      var fail = function () {
        if (legacyCopy()) { ok(); return; }
        if (!P.form.hidden) manualCopy();
        status(el, P.form.hidden ? 'Не получилось скопировать автоматически. Нажмите "Изменить заявку" и скопируйте текст вручную.' :
          'Не получилось скопировать автоматически. Текст выделен: скопируйте его вручную и отправьте Татьяне.', true);
      };
      try {
        if (navigator.clipboard && navigator.clipboard.writeText && window.isSecureContext) {
          navigator.clipboard.writeText(text).then(ok, fail);
        } else fail();
      } catch (e) { fail(); }
    }
    P.copy.addEventListener('click', function () { copy(false, P.status); });
    P.vk.addEventListener('click', function () { copy(true, P.status); });
    P.copy2.addEventListener('click', function () { copy(false, P.status2); });
    P.vk2.addEventListener('click', function () { copy(true, P.status2); });

    /* v3, п.4: "Отправить заявку". Это демо: ничего не уходит в сеть, имя и телефон не сохраняются.
       Экран результата показывает, как заявка будет выглядеть у Татьяны */
    /* v3.1, п.2: карточка заказа для Татьяны: фото, название, сумма, строки только с данными */
    function renderOrderCard(name, phone) {
      var it = cur(), s = sel();
      var view = SL.panelView(it, s, D.items, L);
      var c = SL.orderCard({
        item: it, sel: s, extras: S.extras, addr: S.addr, card: S.card, comment: S.comment, now: whenNow(),
        when: { date: S.when.date, time: S.when.time, agree: S.when.agree }, name: name, phone: phone
      }, D);
      P['oc-img'].src = view.photo.img;
      P['oc-img'].setAttribute('data-photo-id', view.photo.id);
      P['oc-title'].textContent = nb(view.switched ? view.name : c.title);
      P['oc-sum'].textContent = nb(c.sum);
      P['oc-sum'].classList.toggle('oc-ask', SL.isNovelty(it));
      P['oc-rows'].innerHTML = '';
      c.rows.forEach(function (r) {
        var dt = document.createElement('dt'), dd = document.createElement('dd');
        dt.textContent = r[0];
        dd.textContent = nb(r[1]);
        P['oc-rows'].appendChild(dt);
        P['oc-rows'].appendChild(dd);
      });
    }
    function send() {
      var name = P.uname.value, phone = P.uphone.value;
      var err = SL.checkContact(name, phone);
      clearErrors();
      var first = null;
      [['uname', 'uname-err', err.name], ['uphone', 'uphone-err', err.phone]].forEach(function (k) {
        if (!k[2]) return;
        P[k[1]].textContent = nb(k[2]);
        P[k[1]].hidden = false;
        P[k[0]].setAttribute('aria-invalid', 'true');
        if (!first) first = P[k[0]];
      });
      if (first) { first.focus({ preventScroll: true }); first.scrollIntoView({ block: 'center' }); return; }
      renderOrderCard(name, phone);
      var t = SL.mskParts(new Date()).minutes;
      P['oc-time'].textContent = 'сегодня, ' + Math.floor(t / 60) + ':' + ('0' + (t % 60)).slice(-2);
      showDone(true);
      P.done.focus({ preventScroll: true });
    }
    P.send.addEventListener('click', send);
    [P.uname, P.uphone].forEach(function (inp) {
      inp.addEventListener('input', function () {
        var k = inp === P.uname ? 'uname-err' : 'uphone-err';
        if (!P[k].hidden) { P[k].hidden = true; inp.removeAttribute('aria-invalid'); }
      });
    });
    P.uname.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); P.uphone.focus(); } });
    P.uphone.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); send(); } });
    P.back.addEventListener('click', function () { showDone(false); P.send.focus({ preventScroll: true }); P.send.scrollIntoView({ block: 'nearest' }); });
    P.finish.addEventListener('click', function () {
      /* имя и телефон не остаются даже в полях после "Готово" */
      P.uname.value = ''; P.uphone.value = '';
      closePanel();
    });

    /* клавиатура на телефоне: высота листа по видимой области. Пока вводится имя или телефон,
       кнопка "Отправить заявку" остаётся над клавиатурой */
    function keepVisible() {
      var a = document.activeElement;
      if (!panel.open || !a || !panel.contains(a) || !/INPUT|TEXTAREA/.test(a.tagName)) return;
      typing();
      /* поле - между липким заголовком листа и (во втором шаге) прилипшей кнопкой "Отправить заявку" */
      var hd = $('.op-hd', panel), sr = P.scroll.getBoundingClientRect(), r = a.getBoundingClientRect();
      var top = Math.max(sr.top, hd ? hd.getBoundingClientRect().bottom : sr.top) + 8;
      var bottom = (panel.classList.contains('is-typing') ? P.send.getBoundingClientRect().top - 10 : sr.bottom) - 8;
      if (r.bottom > bottom) P.scroll.scrollTop += Math.min(r.bottom - bottom, r.top - top);
      else if (r.top < top) P.scroll.scrollTop -= top - r.top;
    }
    /* пока вводятся имя, телефон, комментарий, адрес или открытка, кнопка отправки прилипает к низу листа */
    function typing() {
      var a = document.activeElement;
      /* нажатие на прилипшую кнопку забирает фокус у поля: кнопка остаётся на месте, иначе клик промахнётся */
      if (a === P.send && panel.classList.contains('is-typing')) return;
      panel.classList.toggle('is-typing', !!(a && panel.contains(a) && a.closest('.op-who')));
    }
    panel.addEventListener('focusin', typing);
    panel.addEventListener('focusout', function () { setTimeout(typing, 0); });
    var vv = window.visualViewport;
    if (vv) {
      var fit = function () {
        document.documentElement.style.setProperty('--vvh', vv.height + 'px');
        keepVisible();
      };
      vv.addEventListener('resize', fit);
      fit();
    }
    [P.uname, P.uphone].forEach(function (inp) {
      inp.addEventListener('focus', function () { setTimeout(keepVisible, 60); });
    });
  }

  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-order],[data-qty],[data-hero-order],[data-ladder] [data-count],[data-open-id]');
    if (!b) return;
    e.preventDefault();
    if (b.hasAttribute('data-hero-order')) { openPanel(b.getAttribute('data-hero-id'), { source: 'hero' }); return; }
    /* v3: прямой переход к подарку (мужской набор под разделами, набор из отзыва) */
    if (b.hasAttribute('data-open-id')) { openPanel(b.getAttribute('data-open-id'), { source: 'link', fresh: true }); return; }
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
