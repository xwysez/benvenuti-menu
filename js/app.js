/* Customer menu: browse, customise, cart, checkout, order tracking. */
(function () {
  'use strict';
  var S = Store, esc = S.esc, money = S.money;
  var $ = function (q, el) { return (el || document).querySelector(q); };
  var view = $('#view'), sheet = $('#sheet');

  /* ---------- this device ---------- */
  var cart = S.load('bv.cart') || [];
  var unlocked = false, entry = '', justPlaced = null; // Orders page lock
  var sending = false, orderId = null;
  var checkout = { type: 'dine-in', name: '', note: '', pay: 'counter' };
  var filters = { diet: [], avoid: [] }, editing = null;
  var table = '';
  (function () {
    var t = new URLSearchParams(location.search).get('table');
    var ok = function (x) { return /^\d+$/.test(x || '') && +x >= 1 && +x <= S.menu.settings.tables; };
    if (ok(t)) { table = String(+t); try { sessionStorage.setItem('bv.table', table); } catch (e) {} }
    else { try { var s = sessionStorage.getItem('bv.table'); if (ok(s)) table = s; } catch (e) {} }
  })();
  // The tablet is passed between tables, so every order asks for its own table number.
  function clearTable() {
    table = '';
    try { sessionStorage.removeItem('bv.table'); } catch (e) {}
    if (location.search) history.replaceState(null, '', location.pathname + location.hash);
  }
  function saveCart() { orderId = null; S.persist('bv.cart', cart); badge(); }

  function toast(msg) {
    var t = $('#toast'); t.textContent = msg; t.classList.add('on');
    clearTimeout(toast.t); toast.t = setTimeout(function () { t.classList.remove('on'); }, 2600);
  }
  function badge() {
    var n = cart.reduce(function (a, l) { return a + l.qty; }, 0), el = $('#count');
    el.hidden = !n; el.textContent = n;
  }

  /* ---------- menu ---------- */
  var AVOID = { nuts: 'Nuts', gluten: 'Gluten', dairy: 'Dairy', egg: 'Egg', seafood: 'Fish and shellfish', pork: 'Pork', alcohol: 'Alcohol' };
  var DIET = ['vegetarian', 'vegan', 'halal', 'gluten-free'];
  // Only offer a diet when at least one available dish has that tag.
  function diets() {
    return DIET.filter(function (d) { return S.menu.items.some(function (i) { return i.available !== false && (i.tags || []).indexOf(d) >= 0; }); });
  }
  function matches(i) {
    var tags = i.tags || [], al = i.allergens || [];
    if (!filters.diet.every(function (d) { return tags.indexOf(d) >= 0; })) return false;
    if (filters.avoid.some(function (a) {
      if (a === 'seafood') return al.indexOf('fish') >= 0 || al.indexOf('shellfish') >= 0;
      return tags.indexOf(a) >= 0 || al.indexOf(a) >= 0;
    })) return false;
    return true;
  }
  function visible(i) { return i.available !== false || S.menu.settings.soldOut !== 'hide'; }

  function priceHtml(i) {
    var per = i.byWeight ? ' / ' + S.perGrams(i) + ' g' : '';
    if (S.onPromo(i)) return '<s>' + money(i.price) + '</s>' + money(i.promoPrice) + per;
    if (per) return money(i.price) + per;
    var max = (i.options || []).filter(function (g) { return g.type === 'single'; })
      .reduce(function (n, g) { return n + Math.max.apply(null, g.choices.map(function (c) { return +c.price || 0; })); }, 0);
    return money(i.price) + (max ? ' – ' + money(i.price + max) : '') + (i.unit ? ' / ' + esc(i.unit) : '');
  }
  function card(i) {
    var out = i.available === false;
    var flag = out ? '<span class="flag out">Sold out</span>' : i.special ? '<span class="flag">Special</span>' : i.seasonal ? '<span class="flag">Seasonal</span>' : '';
    var meta = (i.tags || []).filter(function (t) { return t === 'vegan' || t === 'halal' || t === 'gluten-free' || t === 'spicy' || (t === 'vegetarian' && i.tags.indexOf('vegan') < 0); })
      .map(function (t) { return LABELS.tags[t]; }).join(', ');
    return '<article class="dish' + (out ? ' out' : '') + '"><span class="photo"><img src="' + esc(S.photo(i)) + '" alt="" loading="lazy" width="400" height="300">' + flag + '</span>' +
      '<h4><button class="open" data-act="open" data-id="' + esc(i.id) + '">' + esc(i.name) + '</button></h4>' +
      (meta ? '<p class="meta">' + meta + '</p>' : '') +
      '<div class="buy"><span class="price">' + priceHtml(i) + '</span>' +
      (S.canOrder(i) ? '<button class="add" data-act="open" data-id="' + esc(i.id) + '" aria-label="See ' + esc(i.name) + ' and add it">+</button>' : '') +
      '</div></article>';
  }
  function grid(list) { return '<div class="grid">' + list.map(card).join('') + '</div>'; }

  function menuList() {
    var offered = diets();
    filters.diet = filters.diet.filter(function (d) { return offered.indexOf(d) >= 0; });
    var items = S.menu.items.filter(visible).filter(matches), html = '';
    var plain = !filters.diet.length && !filters.avoid.length;
    if (plain) {
      S.menu.promos.filter(function (p) { return p.active; }).forEach(function (p) {
        html += '<div class="promo"><b>' + esc(p.title) + '</b>' + esc(p.text) + '</div>';
      });
      var sp = items.filter(function (i) { return i.special && i.available !== false; });
      if (sp.length) html += '<section class="cat" id="cat-specials"><header><h2>Specials</h2><p>Today</p></header>' + grid(sp) + '</section>';
    }
    S.menu.categories.forEach(function (c) {
      var list = items.filter(function (i) { return i.cat === c.id; });
      if (!list.length) return;
      var groups = [];
      list.forEach(function (i) { var g = i.group || ''; if (groups.indexOf(g) < 0) groups.push(g); });
      html += '<section class="cat" id="cat-' + esc(c.id) + '"><header><h2>' + esc(c.name) + '</h2><p>' + esc(c.english) + '</p></header>' +
        groups.map(function (g) { return (g ? '<h3>' + esc(g) + '</h3>' : '') + grid(list.filter(function (i) { return (i.group || '') === g; })); }).join('') + '</section>';
    });
    if (!items.length) {
      html += '<div class="empty"><h2>Nothing found</h2><p>Remove a filter to see more dishes.</p><button class="btn" data-act="clear">Show the full menu</button></div>';
    }
    return html;
  }
  function renderMenu() {
    var n = filters.diet.length + filters.avoid.length;
    view.innerHTML = '<div class="tools"><div class="tabs" id="tabs">' + S.menu.categories.map(function (c) { return '<a href="#menu" data-act="jump" data-id="' + esc(c.id) + '">' + esc(c.name) + '</a>'; }).join('') + '</div>' +
      '<button class="btn' + (n ? ' on' : '') + '" data-act="filters">Filter' + (n ? ' (' + n + ')' : '') + '</button></div>' +
      '<div id="list">' + menuList() + '</div>';
    spy();
  }
  function spy() {
    var tabs = $('#tabs'); if (!tabs) return;
    var cur = null;
    document.querySelectorAll('section.cat').forEach(function (s) { if (s.getBoundingClientRect().top < 120) cur = s.id.slice(4); });
    tabs.querySelectorAll('a').forEach(function (a) {
      var on = a.dataset.id === cur;
      if (on && !a.classList.contains('on')) tabs.scrollLeft = a.offsetLeft - 60;
      a.classList.toggle('on', on);
    });
  }
  window.addEventListener('scroll', function () { cancelAnimationFrame(spy.r); spy.r = requestAnimationFrame(spy); }, { passive: true });

  /* ---------- item sheet ---------- */
  function openItem(id, lineIndex) {
    var i = S.item(id); if (!i) return;
    var line = lineIndex != null ? cart[lineIndex] : null, sel = {};
    (i.options || []).forEach(function (g) { sel[g.id] = line ? (line.sel[g.id] || []).slice() : g.def ? [g.def] : []; });
    editing = { id: id, index: lineIndex, qty: line ? line.qty : 1, sel: sel, grams: line ? line.grams || 0 : 0 };
    var tags = i.tags || [], al = i.allergens || [];
    var warn = tags.filter(function (t) { return t === 'pork' || t === 'alcohol'; });
    var good = tags.filter(function (t) { return warn.indexOf(t) < 0; });
    var sec = function (title, body) { return body ? '<h3>' + title + '</h3>' + body : ''; };
    sheet.innerHTML = '<button class="close" data-act="close" aria-label="Close">×</button><div class="scroll">' +
      '<span class="photo"><img src="' + esc(S.photo(i)) + '" alt="' + esc(i.name) + '">' + (i.available === false ? '<span class="flag out">Sold out</span>' : i.seasonal ? '<span class="flag">Seasonal</span>' : '') + '</span>' +
      '<h2>' + esc(i.name) + '</h2><span class="price">' + priceHtml(i) + '</span><p>' + esc(i.desc) + '</p>' +
      sec('Ingredients', (i.ingredients || []).length ? '<p>' + esc(i.ingredients.join(', ')) + '</p>' : '') +
      (good.length ? '<h3>Good to know</h3><div class="chips">' + good.map(function (t) { return '<span class="chip">' + esc(LABELS.tags[t] || t) + '</span>'; }).join('') + '</div>' : '') +
      sec('Contains', al.length || warn.length ? '<div class="chips">' + warn.map(function (t) { return '<span class="chip warn">' + esc(LABELS.tags[t].replace('Contains p', 'P').replace('Contains a', 'A')) + '</span>'; }).join('') +
        al.map(function (a) { return '<span class="chip warn">' + esc(LABELS.allergens[a] || a) + '</span>'; }).join('') + '</div>' : '') +
      '<p class="note">' + (i.verified ? 'Have an allergy? Please tell our staff.' : 'Allergen details are still being confirmed. If you have an allergy, please ask our staff before ordering.') + '</p>' +
      (S.canOrder(i) && i.byWeight ? '<fieldset class="opts" id="gbox"><legend>How many grams?<span>' + S.MIN_GRAMS + ' to ' + S.MAX_GRAMS.toLocaleString('en-PH') + ' g</span></legend><div class="grams"><label><input id="grams" type="number" inputmode="numeric" min="' + S.MIN_GRAMS + '" max="' + S.MAX_GRAMS + '" step="1" aria-label="Grams" value="' + (editing.grams || '') + '">g</label>' +
        [100, 200, 300, 500].map(function (g) { return '<button class="toggle" data-act="grams" data-g="' + g + '" aria-pressed="' + (editing.grams === g) + '">' + g + ' g</button>'; }).join('') + '</div></fieldset>' : '') +
      (S.canOrder(i) ? (i.options || []).map(function (g) {
        var single = g.type === 'single';
        return '<fieldset class="opts" data-g="' + esc(g.id) + '"><legend>' + esc(g.name) + '<span>' + (single ? 'Choose one' : 'Optional') + '</span></legend>' +
          g.choices.map(function (c) {
            return '<label class="row"><input type="' + (single ? 'radio' : 'checkbox') + '" name="g-' + esc(g.id) + '" value="' + esc(c.id) + '"' + (sel[g.id].indexOf(c.id) >= 0 ? ' checked' : '') + '><span>' + esc(c.name) + '</span>' + (+c.price ? '<em class="muted">+' + money(c.price) + '</em>' : '') + '</label>';
          }).join('') + '</fieldset>';
      }).join('') + '<h3><label for="inote">Special notes</label></h3><textarea id="inote" maxlength="200" placeholder="For example: no onions">' + esc(line ? line.note : '') + '</textarea>' : '') +
      '</div><div class="bar">' + (S.canOrder(i) ?
        '<span class="step"><button data-act="q-" aria-label="One less">−</button><b id="iq" class="num">' + editing.qty + '</b><button data-act="q+" aria-label="One more">+</button></span><button class="btn solid" data-act="save" id="isave"></button>' :
        '<p class="muted" style="margin:auto">Sold out right now.</p>') + '</div>';
    updateSave(); sheet.showModal(); sheet.querySelector('.scroll').scrollTop = 0;
  }
  function updateSave() {
    var b = $('#isave'); if (!b) return;
    var i = S.item(editing.id);
    $('#iq').textContent = editing.qty;
    var verb = editing.index != null ? 'Update' : 'Add to cart';
    b.textContent = S.gramsOk(i, editing.grams) ? verb + ', ' + money(S.unitPrice(i, editing.sel, editing.grams) * editing.qty) : verb;
    sheet.querySelectorAll('[data-act=grams]').forEach(function (x) { x.setAttribute('aria-pressed', +x.dataset.g === editing.grams); });
  }
  function addLine(id, sel, qty, note, grams) {
    var key = function (l) { return JSON.stringify([l.id, l.sel, l.note, l.grams || 0]); };
    var add = { id: id, sel: sel, qty: qty, note: note, grams: grams || 0 };
    var same = cart.find(function (l) { return key(l) === key(add); });
    if (same) same.qty = Math.min(50, same.qty + qty); else cart.push(add);
  }
  function saveItem() {
    var i = S.item(editing.id), miss = S.missing(i, editing.sel);
    sheet.querySelectorAll('.opts').forEach(function (f) { if (f.id !== 'gbox') f.classList.toggle('bad', miss.some(function (g) { return g.id === f.dataset.g; })); });
    if (miss.length) { var f = sheet.querySelector('.opts.bad'); f.scrollIntoView({ block: 'center', behavior: 'smooth' }); f.querySelector('input').focus({ preventScroll: true }); toast('Please choose: ' + miss[0].name); return; }
    if (!S.gramsOk(i, editing.grams)) { $('#gbox').classList.add('bad'); $('#gbox').scrollIntoView({ block: 'center' }); $('#grams').focus({ preventScroll: true }); toast('Please enter ' + S.MIN_GRAMS + ' to ' + S.MAX_GRAMS + ' grams'); return; }
    var note = $('#inote').value.trim();
    if (editing.index != null) cart.splice(editing.index, 1);
    addLine(editing.id, editing.sel, editing.qty, note, i.byWeight ? editing.grams : 0);
    saveCart(); sheet.close();
    if (editing.index != null) render(); else toast(i.name + ' added to cart');
  }
  function openFilters() {
    var shown = diets();
    var t = function (kind, id, name) { return '<button class="toggle" data-act="filter" data-kind="' + kind + '" data-id="' + id + '" aria-pressed="' + (filters[kind].indexOf(id) >= 0) + '">' + name + '</button>'; };
    sheet.innerHTML = '<button class="close" data-act="close" aria-label="Close">×</button><div class="scroll" style="padding-top:22px"><h2>Filter</h2>' +
      (shown.length ? '<h3>Show only</h3><div class="chips">' + shown.map(function (d) { return t('diet', d, LABELS.tags[d]); }).join('') + '</div>' : '') +
      '<h3>Leave out dishes with</h3><div class="chips">' + Object.keys(AVOID).map(function (a) { return t('avoid', a, AVOID[a]); }).join('') + '</div>' +
      '<p class="note">These are a guide. Allergen details are still being confirmed, so please tell our staff about any allergy.</p></div>' +
      '<div class="bar"><button class="btn" data-act="clear">Clear</button><button class="btn solid" data-act="close">Show dishes</button></div>';
    sheet.showModal();
  }

  /* ---------- cart ---------- */
  function lineText(i, l) { return (i.byWeight && l.grams ? [l.grams + ' g'] : []).concat(S.chosen(i, l.sel).map(function (c) { return c.name; })).join(', '); }
  function total() { return cart.reduce(function (n, l) { var i = S.item(l.id); return n + (i && S.canOrder(i) ? S.unitPrice(i, l.sel, l.grams) * l.qty : 0); }, 0); }
  function problem(l) {
    var i = S.item(l.id);
    if (!i) return 'No longer on the menu';
    if (!S.canOrder(i)) return 'Sold out';
    if (!S.gramsOk(i, l.grams)) return 'Please edit this dish and enter the grams.';
    return S.missing(i, l.sel).length ? 'Options changed. Please edit this dish.' : '';
  }
  function renderCart() {
    if (!cart.length) { view.innerHTML = '<div class="empty"><h2>Your cart is empty</h2><p>Dishes you add will appear here.</p><a class="btn" href="#menu">Browse the menu</a></div>'; return; }
    var opt = '<option value="">Choose</option>';
    for (var t = 1; t <= S.menu.settings.tables; t++) opt += '<option' + (String(t) === table ? ' selected' : '') + '>' + t + '</option>';
    var radio = function (name, val, text) { return '<label class="row"><input type="radio" name="' + name + '" value="' + val + '"' + (checkout[name] === val ? ' checked' : '') + '><span>' + text + '</span></label>'; };
    view.innerHTML = '<div class="page"><h1>Your order</h1>' + cart.map(function (l, n) {
      var i = S.item(l.id), p = problem(l), sub = i ? lineText(i, l) : '';
      return '<div class="line"><span class="photo">' + (i ? '<img src="' + esc(S.photo(i)) + '" alt="">' : '') + '</span><div class="mid"><h3>' + esc(i ? i.name : 'Removed dish') + '</h3>' +
        (sub ? '<p class="sub">' + esc(sub) + '</p>' : '') + (l.note ? '<p class="sub">Note: ' + esc(l.note) + '</p>' : '') + (p ? '<p class="err">' + p + '</p>' : '') +
        '<div class="acts"><span class="step"><button data-act="less" data-n="' + n + '" aria-label="One less">−</button><b class="num">' + l.qty + '</b><button data-act="more" data-n="' + n + '" aria-label="One more">+</button></span>' +
        (i && S.canOrder(i) ? '<button class="link" data-act="edit" data-n="' + n + '">Edit</button>' : '<button class="link" data-act="drop" data-n="' + n + '">Remove</button>') +
        '<span class="price">' + (i && !p ? money(S.unitPrice(i, l.sel, l.grams) * l.qty) : '') + '</span></div></div></div>';
    }).join('') +
      '<div class="total"><span>Total</span><span class="price">' + money(total()) + '</span></div>' +
      '<form id="checkout" novalidate><h2 style="margin-top:8px">How are you dining?</h2>' + radio('type', 'dine-in', 'Dine in') + radio('type', 'takeout', 'Takeout') +
      '<div class="two" style="margin-top:14px"><label id="tablebox"' + (checkout.type === 'takeout' ? ' hidden' : '') + '>Table number<select name="table">' + opt + '</select></label>' +
      '<label>Name <span class="muted" style="font-weight:400" id="nameopt">' + (checkout.type === 'takeout' ? '' : '(optional)') + '</span><input name="name" maxlength="40" autocomplete="given-name" value="' + esc(checkout.name) + '"></label></div>' +
      '<h2>How will you pay?</h2>' + Object.keys(LABELS.pay).map(function (p) { return radio('pay', p, LABELS.pay[p]); }).join('') +
      '<p class="note" style="margin-top:12px">Our staff will collect the payment.</p>' +
      '<p class="err" id="cerr" role="alert" style="margin-top:12px"></p>' +
      '<button class="btn solid wide" style="margin-top:8px;min-height:52px">Place order, ' + money(total()) + '</button></form></div>';
  }
  function place() {
    var f = $('#checkout'), err = function (m) { $('#cerr').textContent = m; };
    var type = checkout.type;
    if (cart.some(problem)) return err('Please fix or remove the marked dishes first.');
    if (type === 'dine-in' && !table) { err('Please choose your table number.'); f.elements.table.focus(); return; }
    if (type === 'takeout' && !checkout.name.trim()) { err('Please add a name for the takeout order.'); f.elements.name.focus(); return; }
    submit('unpaid');
  }
  function submit(payStatus) {
    if (!cart.length || sending) return;
    if (!navigator.onLine) { $('#cerr').textContent = 'No internet. Please try again when the connection is back.'; return; }
    var lines = cart.map(function (l) {
      var i = S.item(l.id), u = S.unitPrice(i, l.sel, l.grams);
      return { id: l.id, name: i.name, qty: l.qty, sel: l.sel, grams: i.byWeight ? l.grams : 0, choices: lineText(i, l), note: l.note || '', unit: u, total: u * l.qty };
    });
    sending = true; orderId = orderId || S.uid();
    sheet.innerHTML = '<div class="scroll" style="padding:32px 20px"><h2>Sending your order…</h2></div>';
    if (!sheet.open) sheet.showModal();
    var order = { type: checkout.type, table: checkout.type === 'dine-in' ? table : '', name: checkout.name.trim(), lines: lines, total: total(), pay: checkout.pay, payStatus: payStatus };
    S.addOrder(order, orderId).then(function (o) {
      sending = false; sheet.close();
      justPlaced = o;
      cart = []; saveCart();
      checkout = { type: 'dine-in', name: '', note: '', pay: 'counter' };
      clearTable();
      location.hash = 'placed';
    }, function (e) {
      sending = false; sheet.close();
      var box = $('#cerr'), msg = 'The order was not sent. ' + S.explain(e);
      if (box) box.textContent = msg; else toast(msg);
    });
  }

  /* ---------- order placed (customer) ---------- */
  function fresh(o) { return S.orders.find(function (x) { return x.id === o.id; }) || o; }
  function where(o) { return o.type === 'takeout' ? 'Takeout' : 'Table ' + esc(o.table); }
  var PAID = { unpaid: 'not paid yet', paid: 'paid', test: 'test payment, no money taken' };
  function renderPlaced() {
    if (!justPlaced) { location.replace('#menu'); return; }
    var o = fresh(justPlaced), flow = ['received', 'preparing', 'ready', 'served'], at = flow.indexOf(o.status);
    var hints = { received: 'We have your order.', preparing: 'Your food is being made.', ready: o.type === 'takeout' ? 'Please pick it up at the counter.' : 'On its way to your table.', served: 'Buon appetito!' };
    view.innerHTML = '<div class="page"><h1>Grazie! Order ' + S.pad(o.number) + '</h1><p>' + where(o) + (o.name ? ', ' + esc(o.name) : '') + ', placed at ' + S.time(o.created) + '</p>' +
      (o.status === 'cancelled' ? '<p class="alertbox" style="margin:18px 0">This order was cancelled. Please speak to our staff.</p>' :
        '<ol class="steps" aria-label="Order progress">' + flow.map(function (s, n) {
          var h = (o.history || []).filter(function (x) { return x.status === s; }).pop();
          return '<li class="' + (n <= at ? 'done' : '') + (n === at ? ' now' : '') + '"' + (n === at ? ' aria-current="step"' : '') + '><b>' + LABELS.status[s] + '</b><small>' + (n === at ? hints[s] : n < at && h ? S.time(h.at) : '') + '</small></li>';
        }).join('') + '</ol>') +
      '<h2>Summary</h2>' + o.lines.map(function (l) {
        return '<div class="line"><div class="mid"><h3>' + l.qty + ' × ' + esc(l.name) + '</h3>' + (l.choices ? '<p class="sub">' + esc(l.choices) + '</p>' : '') + (l.note ? '<p class="sub">Note: ' + esc(l.note) + '</p>' : '') + '</div><span class="price">' + money(l.total) + '</span></div>';
      }).join('') + '<div class="total"><span>Total</span><span class="price">' + money(o.total) + '</span></div><p class="muted">' + LABELS.pay[o.pay] + ', ' + PAID[o.payStatus] + '</p>' +
      '<p style="margin-top:20px"><a class="btn solid" href="#menu">Back to the menu</a></p></div>';
  }

  /* ---------- staff PIN ---------- */
  function renderPin(wrong) {
    var keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'clear', '0', 'back'], dots = '';
    for (var n = 0; n < 4; n++) dots += '<i' + (n < entry.length ? ' class="on"' : '') + '></i>';
    view.innerHTML = '<div class="pin"><h1>Staff only</h1><p role="status">' + (wrong ? '<b class="err">Wrong PIN. Try again.</b>' : 'Enter the 4-digit PIN') + '</p><div class="dots' + (wrong ? ' shake' : '') + '" role="img" aria-label="' + entry.length + ' of 4 digits entered">' + dots + '</div><div class="pad">' +
      keys.map(function (k) { return '<button data-act="key" data-k="' + k + '"' + (k === 'back' ? ' aria-label="Delete last digit"' : '') + (k.length > 1 ? ' class="txt"' : '') + '>' + (k === 'back' ? 'Delete' : k === 'clear' ? 'Clear' : k) + '</button>'; }).join('') + '</div></div>';
  }
  function key(k) {
    if (k === 'clear') entry = ''; else if (k === 'back') entry = entry.slice(0, -1); else if (entry.length < 4) entry += k;
    if (entry.length < 4) { renderPin(); var b = $('.pad [data-k="' + k + '"]'); if (b) b.focus({ preventScroll: true }); return; }
    var ok = entry === String(S.menu.settings.pin || '2222');
    entry = '';
    if (ok) { unlocked = true; render(); } else renderPin(true);
  }
  function lock() { unlocked = false; entry = ''; }

  /* ---------- orders (staff) ---------- */
  function dayOrders() { return S.orders.filter(function (o) { return !o.sample && !o.closed; }); }
  function isDone(o) { return o.status === 'served' || o.status === 'cancelled'; }
  function orderCard(o) {
    var done = isDone(o), left = o.lines.filter(function (l) { return !l.served; }).length;
    var end = (o.history || []).filter(function (x) { return x.status === o.status; }).pop();
    return '<article class="ocard' + (done ? ' isdone' : '') + '"><header><h3>' + where(o) + '</h3><span class="pill ' + o.status + '">' + (o.status === 'served' ? '✓ Done' : LABELS.status[o.status]) + '</span></header>' +
      '<p class="muted">Order ' + S.pad(o.number) + (o.name ? ', ' + esc(o.name) : '') + ', ' + S.time(o.created) + (done && end ? ', ' + (o.status === 'served' ? 'done' : 'cancelled') + ' at ' + S.time(end.at) : '') + '</p>' +
      '<div class="serve">' + o.lines.map(function (l, n) {
        return '<label class="row"><input type="checkbox" data-srv="' + o.id + '" data-n="' + n + '"' + (l.served ? ' checked' : '') + (o.status === 'cancelled' ? ' disabled' : '') + '><span><b>' + l.qty + ' × ' + esc(l.name) + '</b>' + (l.choices ? '<small>' + esc(l.choices) + '</small>' : '') + (l.note ? '<small>Note: ' + esc(l.note) + '</small>' : '') + '</span></label>';
      }).join('') + '</div><p class="ofoot"><span>' + (done ? '' : left === o.lines.length ? 'Nothing served yet' : left + ' left to serve') + '</span><span>' + money(o.total) + '. ' + LABELS.pay[o.pay] + ', ' + PAID[o.payStatus] + '</span></p>' +
      '<div class="obtns">' + (o.payStatus === 'unpaid' && o.status !== 'cancelled' ? '<button class="btn small solid" data-act="paid" data-id="' + o.id + '">Mark paid</button>' : '') +
      (done ? '<button class="btn small" data-act="again" data-id="' + o.id + '">Order again</button>' : '') + '</div></article>';
  }
  function renderOrders() {
    var all = dayOrders(), open = all.filter(function (o) { return !isDone(o); }), done = all.filter(isDone).reverse();
    var at = document.activeElement && document.activeElement.dataset || {};
    view.innerHTML = '<div class="page staff"><div class="ohead"><h1>Orders</h1><button class="btn" data-act="reset"' + (all.length ? '' : ' disabled') + '>Reset for the day</button></div>' +
      '<h2>To serve (' + open.length + ')</h2>' + (open.length ? '<div class="olist">' + open.map(orderCard).join('') + '</div>' : '<p class="muted">' + (done.length ? 'Everything has been served.' : 'No orders yet today.') + '</p>') +
      (done.length ? '<h2 class="donehead">Done (' + done.length + ')</h2><div class="olist">' + done.map(orderCard).join('') + '</div>' : '') + '</div>';
    var same = at.srv && $('[data-srv="' + at.srv + '"][data-n="' + at.n + '"]');
    if (same) same.focus({ preventScroll: true });
  }
  function askReset() {
    var all = dayOrders(), open = all.filter(function (o) { return !isDone(o); }).length;
    sheet.innerHTML = '<div class="scroll" style="padding-top:24px"><h2>Reset for the day?</h2><p style="margin-top:10px">This clears ' + all.length + (all.length === 1 ? ' order' : ' orders') + ' from this page and starts again at order 001. Sales stay in the dashboard reports.</p>' +
      (open ? '<p class="err" style="margin-top:12px">' + open + (open === 1 ? ' order has' : ' orders have') + ' not been fully served yet.</p>' : '') + '</div>' +
      '<div class="bar"><button class="btn" data-act="close">Cancel</button><button class="btn solid" data-act="doreset">Reset orders</button></div>';
    sheet.showModal();
  }
  function serve(box) {
    var id = box.dataset.srv, n = +box.dataset.n, o = S.orders.find(function (x) { return x.id === id; });
    if (!o) return render();
    var last = box.checked && o.lines.every(function (l, k) { return k === n || l.served; });
    S.setServed(id, n, box.checked).catch(function (e) { toast(S.explain(e)); render(); });
    if (last) toast('Order ' + S.pad(o.number) + ' is done');
  }
  function again(id) {
    var o = S.orders.find(function (x) { return x.id === id; }), skipped = [];
    o.lines.forEach(function (l) {
      var i = S.item(l.id);
      if (!S.canOrder(i) || S.missing(i, l.sel).length || !S.gramsOk(i, l.grams)) skipped.push(l.name); else addLine(l.id, l.sel, l.qty, l.note, l.grams);
    });
    saveCart();
    if (skipped.length === o.lines.length) return toast('Those dishes are not available right now');
    location.hash = 'cart';
    toast(skipped.length ? 'Not available: ' + skipped.join(', ') : 'Added to your cart');
  }

  /* ---------- routing ---------- */
  function showTable() { $('#where').textContent = table ? 'Table ' + table : 'Menu'; $('#brand').textContent = S.menu.settings.name; }
  function render() {
    var h = location.hash.slice(1) || 'menu';
    if (h !== 'orders') lock();
    if (h !== 'placed') justPlaced = null;
    var nav = h;
    document.querySelectorAll('[data-nav]').forEach(function (a) { if (a.dataset.nav === nav) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    showTable(); document.title = S.menu.settings.name + ' Menu';
    if (h === 'cart') renderCart(); else if (h === 'orders') { if (unlocked) renderOrders(); else renderPin(); }
    else if (h === 'placed') renderPlaced(); else renderMenu();
    badge();
  }
  sheet.addEventListener('cancel', function (e) { if (sending) e.preventDefault(); });
  window.addEventListener('hashchange', function () { if (sheet.open && !sending) sheet.close(); render(); window.scrollTo({ top: 0, behavior: 'instant' }); });

  function refreshList() { var l = $('#list'); if (l) { l.innerHTML = menuList(); spy(); } }

  var acts = {
    open: function (d) { openItem(d.id); },
    jump: function (d) { var s = document.getElementById('cat-' + d.id); if (s) s.scrollIntoView(); },
    filters: openFilters,
    filter: function (d, b) {
      var a = filters[d.kind], n = a.indexOf(d.id);
      if (n >= 0) a.splice(n, 1); else a.push(d.id);
      b.setAttribute('aria-pressed', n < 0); renderMenu();
    },
    clear: function () { filters = { diet: [], avoid: [] }; if (sheet.open) sheet.close(); renderMenu(); },
    close: function () { sheet.close(); },
    'q-': function () { editing.qty = Math.max(1, editing.qty - 1); updateSave(); },
    'q+': function () { editing.qty = Math.min(50, editing.qty + 1); updateSave(); },
    save: saveItem,
    less: function (d) { var l = cart[d.n]; if (--l.qty < 1) cart.splice(d.n, 1); saveCart(); renderCart(); },
    more: function (d) { cart[d.n].qty = Math.min(50, cart[d.n].qty + 1); saveCart(); renderCart(); },
    drop: function (d) { cart.splice(d.n, 1); saveCart(); renderCart(); },
    edit: function (d) { openItem(cart[d.n].id, +d.n); },
    grams: function (d) { editing.grams = +d.g; $('#grams').value = d.g; $('#gbox').classList.remove('bad'); updateSave(); },
    paid: function (d) { S.updateOrder(d.id, { payStatus: 'paid' }).then(function () { toast('Marked as paid'); }, function (e) { toast(S.explain(e)); }); },
    key: function (d) { key(d.k); },
    reset: askReset,
    doreset: function () { sheet.close(); S.closeDay().then(function () { toast('Orders reset for the day'); }, function (e) { toast(S.explain(e)); }); },
    again: function (d) { again(d.id); }
  };
  document.addEventListener('click', function (e) {
    if (e.target === sheet) { if (!sending) sheet.close(); return; }
    // Pressing Orders always asks for the PIN again.
    if (e.target.closest('.ordersbtn')) { lock(); if (location.hash === '#orders') render(); return; }
    var b = e.target.closest('[data-act]'); if (!b) return;
    e.preventDefault(); acts[b.dataset.act](b.dataset, b);
  });
  document.addEventListener('input', function (e) {
    if (e.target.id === 'grams' && editing) { editing.grams = +e.target.value || 0; $('#gbox').classList.remove('bad'); updateSave(); }
    if (e.target.name === 'name') checkout.name = e.target.value; });
  document.addEventListener('change', function (e) {
    var t = e.target, f = t.closest('.opts');
    if (t.dataset.srv) serve(t);
    else if (f && editing) {
      editing.sel[f.dataset.g] = Array.from(f.querySelectorAll('input:checked')).map(function (x) { return x.value; });
      f.classList.remove('bad'); updateSave();
    } else if (t.name === 'type') { checkout.type = t.value; $('#tablebox').hidden = t.value === 'takeout'; $('#nameopt').textContent = t.value === 'takeout' ? '' : '(optional)'; }
    else if (t.name === 'pay') checkout.pay = t.value;
    else if (t.name === 'table') { table = t.value; try { sessionStorage.setItem('bv.table', table); } catch (x) {} showTable(); }
  });
  document.addEventListener('submit', function (e) { if (e.target.id === 'checkout') { e.preventDefault(); place(); } });

  document.addEventListener('keydown', function (e) {
    if (!$('.pin') || $('dialog[open]') || e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^\d$/.test(e.key)) key(e.key); else if (e.key === 'Backspace') key('back');
  });

  S.onChange(function (what) {
    var h = location.hash;
    if (what === 'orders' && ((h === '#orders' && unlocked) || h === '#placed')) render();
    if (what === 'menu' && !sheet.open) { showTable(); if (!h || h === '#menu') refreshList(); else if (h === '#cart' && !(document.activeElement && document.activeElement.name === 'name')) render(); }
  });
  try { localStorage.removeItem('bv.mine'); localStorage.removeItem('bv.favs'); } catch (e) {}
  render();
  S.start();
})();
