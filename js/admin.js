/* Owner dashboard: orders, menu editing, specials, reports, table QR codes, settings. */
(function () {
  'use strict';
  var S = Store, esc = S.esc, money = S.money;
  var $ = function (q, el) { return (el || document).querySelector(q); };
  var $$ = function (q, el) { return Array.from((el || document).querySelectorAll(q)); };
  var view = $('#view'), modal = $('#modal');
  var sound = false, audio = null, known = null;
  var mq = '', mcat = '', days = 1, edit = null, confirmYes = null;

  function toast(m) {
    var t = $('#toast'); t.textContent = m; t.classList.add('on');
    clearTimeout(toast.t); toast.t = setTimeout(function () { t.classList.remove('on'); }, 2600);
  }
  // Saves a menu change for every device. Gives back true when it worked.
  function change(fn, msg) {
    return S.changeMenu(fn).then(function () { if (msg) toast(msg); return true; }, function (e) { toast(S.explain(e)); return false; });
  }
  function failed(e) { toast(S.explain(e)); }
  function find(m, id) { return m.items.find(function (i) { return i.id === id; }); }
  function ask(title, text, yes, fn) {
    confirmYes = fn;
    modal.innerHTML = '<div class="scroll"><h2>' + esc(title) + '</h2><p>' + esc(text) + '</p></div><div class="bar"><button class="btn" data-act="close">Cancel</button><button class="btn solid" data-act="yes">' + esc(yes) + '</button></div>';
    modal.showModal();
  }

  /* ---------- orders ---------- */
  var NEXT = { received: ['preparing', 'Start preparing'], preparing: ['ready', 'Mark ready'], ready: ['served', 'Mark served'] };
  function payText(o) { return LABELS.pay[o.pay] + ', ' + { unpaid: 'unpaid', paid: 'paid', test: 'TEST payment' }[o.payStatus]; }
  function ticket(o) {
    var min = Math.floor((Date.now() - o.created) / 60000), n = NEXT[o.status];
    return '<article class="ticket"><header><b>' + S.pad(o.number) + '</b><span>' + (o.type === 'takeout' ? 'Takeout' : 'Table ' + esc(o.table)) + '</span></header>' +
      '<p class="muted">' + (o.name ? esc(o.name) + ', ' : '') + S.time(o.created) + ' <span class="' + (min >= 20 && o.status !== 'ready' ? 'late' : '') + '">(' + (min < 1 ? 'just now' : min + ' min ago') + ')</span></p><ul>' +
      o.lines.map(function (l) { return '<li>' + l.qty + ' × ' + esc(l.name) + (l.choices ? '<small>' + esc(l.choices) + '</small>' : '') + (l.note ? '<mark>' + esc(l.note) + '</mark>' : '') + '</li>'; }).join('') + '</ul>' +
      '<div class="pay"><span><b>' + money(o.total) + '</b> ' + payText(o) + '</span>' + (o.payStatus === 'unpaid' ? '<button class="btn small" data-act="paid" data-id="' + o.id + '">Mark paid</button>' : '') + '</div>' +
      '<div class="acts"><button class="btn solid" data-act="next" data-id="' + o.id + '">' + n[1] + '</button><button class="btn" data-act="cancel" data-id="' + o.id + '">Cancel</button></div></article>';
  }
  function renderOrders() {
    var live = S.orders.filter(function (o) { return !o.sample && !o.closed; }), today = S.dayKey(Date.now());
    var done = live.filter(function (o) { return (o.status === 'served' || o.status === 'cancelled') && S.dayKey(o.created) === today; }).reverse();
    view.innerHTML = '<div class="head"><h2>Orders</h2><button class="btn" data-act="sound" aria-pressed="' + sound + '">' + (sound ? 'Sound is on' : 'Turn on sound') + '</button></div><div class="board">' +
      ['received', 'preparing', 'ready'].map(function (s) {
        var l = live.filter(function (o) { return o.status === s; });
        return '<section class="col ' + s + '"><h3>' + (s === 'received' ? 'New' : LABELS.status[s]) + '<span>' + l.length + '</span></h3>' + (l.map(ticket).join('') || '<p class="empty">' + { received: 'New orders show up here.', preparing: 'Nothing on the stove.', ready: 'Nothing waiting to be served.' }[s] + '</p>') + '</section>';
      }).join('') + '</div>' +
      (done.length ? '<details class="panel" style="margin-top:20px"><summary>Finished today (' + done.length + ')</summary><div class="scrollx"><table><thead><tr><th>Order</th><th>For</th><th>Dishes</th><th>Payment</th><th>Status</th><th class="r">Total</th></tr></thead><tbody>' +
        done.map(function (o) { return '<tr><td>' + S.pad(o.number) + '</td><td>' + (o.type === 'takeout' ? 'Takeout' : 'Table ' + esc(o.table)) + '</td><td>' + esc(o.lines.map(function (l) { return l.qty + ' × ' + l.name; }).join(', ')) + '</td><td>' + payText(o) + '</td><td>' + LABELS.status[o.status] + '</td><td class="r num">' + money(o.total) + '</td></tr>'; }).join('') + '</tbody></table></div></details>' : '');
  }
  function beep() {
    if (!sound || !audio) return;
    [0, .18].forEach(function (d, n) {
      var o = audio.createOscillator(), g = audio.createGain();
      o.frequency.value = n ? 1175 : 880; g.gain.setValueAtTime(.25, audio.currentTime + d); g.gain.exponentialRampToValueAtTime(.001, audio.currentTime + d + .35);
      o.connect(g); g.connect(audio.destination); o.start(audio.currentTime + d); o.stop(audio.currentTime + d + .36);
    });
  }

  /* ---------- menu ---------- */
  function rows() {
    var q = mq.toLowerCase();
    var list = S.menu.items.filter(function (i) { return (!mcat || i.cat === mcat) && (!q || i.name.toLowerCase().indexOf(q) >= 0); });
    return list.map(function (i) {
      return '<tr><td><div class="prod"><span class="photo"><img src="' + esc(S.photo(i)) + '" alt="" loading="lazy"></span><span><b>' + esc(i.name) + '</b><small>' + esc(S.category(i.cat).name) + (i.byWeight ? ', price per ' + S.perGrams(i) + ' g' : '') + (i.verified ? '' : ', allergens not checked') + '</small></span></div></td>' +
        '<td><input class="price" type="number" min="0" step="0.01" value="' + i.price + '" data-price="' + esc(i.id) + '" aria-label="Price of ' + esc(i.name) + '"></td>' +
        '<td><label class="switch"><input type="checkbox" data-flag="available" data-id="' + esc(i.id) + '"' + (i.available !== false ? ' checked' : '') + ' aria-label="' + esc(i.name) + ' is available"></label></td>' +
        '<td class="r" style="white-space:nowrap"><button class="btn small" data-act="edit" data-id="' + esc(i.id) + '">Edit</button> <button class="btn small danger" data-act="del" data-id="' + esc(i.id) + '">Delete</button></td></tr>';
    }).join('') || '<tr><td colspan="4" class="empty">No dishes match.</td></tr>';
  }
  function catOptions(sel) { return S.menu.categories.map(function (c) { return '<option value="' + esc(c.id) + '"' + (c.id === sel ? ' selected' : '') + '>' + esc(c.name) + ' (' + esc(c.english) + ')</option>'; }).join(''); }
  function renderMenu() {
    view.innerHTML = '<div class="head"><h2>Menu</h2><button class="btn solid" data-act="new">Add a dish</button></div>' +
      '<div class="filters"><input type="search" id="mq" placeholder="Search dishes" aria-label="Search dishes" value="' + esc(mq) + '"><select id="mcat" aria-label="Category"><option value="">All categories</option>' + catOptions(mcat) + '</select></div>' +
      '<div class="panel scrollx"><table><thead><tr><th>Dish</th><th>Price (₱)</th><th>Available</th><th></th></tr></thead><tbody id="rows">' + rows() + '</tbody></table></div>';
  }
  function checks(name, map, on) {
    return '<div class="checks">' + Object.keys(map).map(function (k) { return '<label class="check"><input type="checkbox" name="' + name + '" value="' + k + '"' + ((on || []).indexOf(k) >= 0 ? ' checked' : '') + '>' + map[k] + '</label>'; }).join('') + '</div>';
  }
  function optsHtml() {
    return edit.options.map(function (g, n) {
      return '<div class="optg" data-n="' + n + '"><div class="r1"><input data-o="name" value="' + esc(g.name) + '" placeholder="Option name, like Size" aria-label="Option name"><select data-o="type" aria-label="How many can be picked"><option value="single"' + (g.type === 'single' ? ' selected' : '') + '>Must choose one</option><option value="multi"' + (g.type === 'multi' ? ' selected' : '') + '>Optional extras</option></select><button type="button" class="btn small danger" data-act="gdel" data-n="' + n + '">Remove</button></div>' +
        g.choices.map(function (c, k) {
          return '<div class="r2" data-k="' + k + '"><input data-c="name" value="' + esc(c.name) + '" placeholder="Choice" aria-label="Choice name"><input data-c="price" type="number" min="0" step="0.01" value="' + (+c.price || 0) + '" aria-label="Added price"><button type="button" class="btn small danger" data-act="cdel" data-n="' + n + '" data-k="' + k + '" aria-label="Remove choice">×</button></div>';
        }).join('') + '<div><button type="button" class="btn small" data-act="cadd" data-n="' + n + '">Add choice</button></div></div>';
    }).join('') + '<button type="button" class="btn small" data-act="gadd">Add option group</button>';
  }
  function readOpts() {
    $$('.optg', modal).forEach(function (el) {
      var g = edit.options[el.dataset.n];
      g.name = $('[data-o=name]', el).value.trim(); g.type = $('[data-o=type]', el).value;
      $$('.r2', el).forEach(function (r) { var c = g.choices[r.dataset.k]; c.name = $('[data-c=name]', r).value.trim(); c.price = Math.max(0, +$('[data-c=price]', r).value || 0); });
    });
  }
  function openEdit(id) {
    var i = id ? S.clone(S.item(id)) : { id: '', cat: mcat || S.menu.categories[0].id, name: '', price: '', desc: '', ingredients: [], tags: [], allergens: [] };
    i.options = i.options || []; edit = i;
    var cb = function (n, on, text) { return '<label class="check"><input type="checkbox" name="' + n + '"' + (on ? ' checked' : '') + '>' + text + '</label>'; };
    modal.innerHTML = '<form id="item" novalidate><div class="scroll"><h2>' + (id ? 'Edit dish' : 'Add a dish') + '</h2>' +
      '<div class="pp"><span class="photo" id="pv">' + (id || i.img ? '<img src="' + esc(S.photo(i)) + '" alt="">' : '') + '</span><label>Photo<input type="file" accept="image/*" id="file"></label></div>' +
      '<label>Name<input name="name" maxlength="80" value="' + esc(i.name) + '"></label>' +
      '<div class="cols"><label>Category<select name="cat">' + catOptions(i.cat) + '</select></label><label>Subheading (optional)<input name="group" maxlength="40" value="' + esc(i.group || '') + '" placeholder="Like Coffee or Shakes"></label></div>' +
      '<div class="cols"><label>Price (₱)<input name="price" type="number" min="0" step="0.01" value="' + i.price + '"></label><label>Price is per (optional)<input name="unit" maxlength="20" value="' + esc(i.unit || '') + '" placeholder="Like glass or shot"></label></div>' +
      '<label>Description<textarea name="desc" maxlength="600">' + esc(i.desc) + '</textarea></label>' +
      '<label>Ingredients, separated by commas<input name="ingredients" value="' + esc((i.ingredients || []).join(', ')) + '"></label>' +
      '<fieldset><legend>Dietary tags</legend>' + checks('tags', LABELS.tags, i.tags) + '</fieldset>' +
      '<fieldset><legend>Allergens</legend>' + checks('allergens', LABELS.allergens, i.allergens) + cb('verified', i.verified, 'I have checked these allergens with the kitchen') + '</fieldset>' +
      '<fieldset><legend>Customer options</legend><div id="opts">' + optsHtml() + '</div></fieldset>' +
      '<fieldset><legend>Status</legend><div class="checks">' + cb('available', i.available !== false, 'Available') + cb('seasonal', i.seasonal, 'Seasonal') + cb('byWeight', i.byWeight, 'Sold by weight') + '</div><label>If sold by weight, the price is for how many grams?<input name="perGrams" type="number" min="1" step="1" value="' + S.perGrams(i) + '"></label></fieldset>' +
      '<p class="err" id="ierr" role="alert" ></p></div><div class="bar"><button type="button" class="btn" data-act="close">Cancel</button><button class="btn solid">Save dish</button></div></form>';
    modal.showModal(); $('.scroll', modal).scrollTop = 0;
  }
  function slug(s) { return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }
  function saveItem() {
    var f = $('#item').elements, err = function (m) { $('#ierr').textContent = m; $('#ierr').scrollIntoView({ block: 'center' }); };
    var vals = function (n) { return $$('input[name=' + n + ']:checked', modal).map(function (x) { return x.value; }); };
    readOpts();
    var name = f.name.value.trim(), price = parseFloat(f.price.value);
    if (!name) return err('Please enter a name.');
    if (!(price >= 0)) return err('Please enter a price.');
    var bad = edit.options.some(function (g) { return !g.name || !g.choices.length || g.choices.some(function (c) { return !c.name; }); });
    if (bad) return err('Each option group needs a name and at least one named choice.');
    var i = edit, isNew = !i.id;
    if (isNew) i.id = (slug(name) || 'dish') + '-' + S.uid().slice(0, 5);
    i.name = name; i.price = price; i.cat = f.cat.value; i.desc = f.desc.value.trim();
    i.group = f.group.value.trim(); i.unit = f.unit.value.trim();
    i.ingredients = f.ingredients.value.split(',').map(function (x) { return x.trim(); }).filter(Boolean);
    i.tags = vals('tags'); i.allergens = vals('allergens');
    ['verified', 'available', 'seasonal', 'byWeight'].forEach(function (k) { i[k] = f[k].checked; });
    if (i.byWeight && !(parseInt(f.perGrams.value, 10) > 0)) return err('Please enter how many grams the price is for.');
    if (i.byWeight) i.perGrams = parseInt(f.perGrams.value, 10); else delete i.perGrams;
    i.options.forEach(function (g) {
      g.id = g.id || S.uid(); g.choices.forEach(function (c) { c.id = c.id || S.uid(); });
      if (g.def && !g.choices.some(function (c) { return c.id === g.def; })) delete g.def;
    });
    var btn = $('#item .solid'); btn.disabled = true; btn.textContent = 'Saving…';
    var fresh = (i.img || '').indexOf('data:') === 0 ? i.img : '';
    (fresh ? S.savePhoto(i.id, fresh) : Promise.resolve()).then(function () {
      if (fresh) i.img = 'cloud:' + i.id;
      return S.changeMenu(function (m) { var n = m.items.findIndex(function (x) { return x.id === i.id; }); if (n >= 0) m.items[n] = i; else m.items.push(i); });
    }).then(function () { toast(name + ' saved'); modal.close(); render(); }, function (e) {
      if (isNew) i.id = '';
      btn.disabled = false; btn.textContent = 'Save dish'; err(S.explain(e));
    });
  }
  function readPhoto(file) {
    var url = URL.createObjectURL(file), im = new Image();
    im.onload = function () {
      var k = Math.min(1, 720 / im.width), c = document.createElement('canvas');
      c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      edit.img = c.toDataURL('image/jpeg', .8); URL.revokeObjectURL(url);
      var p = $('#pv'); if (p) { p.classList.remove('nophoto'); p.innerHTML = '<img src="' + edit.img + '" alt="">'; }
    };
    im.onerror = function () { URL.revokeObjectURL(url); toast('That file could not be read as a photo'); };
    im.src = url;
  }

  /* ---------- specials ---------- */
  function renderPromos() {
    var sp = S.menu.items.filter(function (i) { return i.special; });
    view.innerHTML = '<div class="head"><h2>Specials and promos</h2></div>' +
      '<section class="panel"><h3>Daily specials</h3><p class="muted">These show at the top of the menu. Leave the promo price empty to keep the normal price.</p>' +
      '<div class="scrollx"><table><tbody>' + (sp.map(function (i) {
        return '<tr><td><b>' + esc(i.name) + '</b></td><td class="num">' + money(i.price) + '</td><td><input class="price" type="number" min="0" step="0.01" placeholder="Promo" data-promo="' + esc(i.id) + '" value="' + (i.promoPrice || '') + '" aria-label="Promo price of ' + esc(i.name) + '"></td><td class="r"><button class="btn small danger" data-act="unspecial" data-id="' + esc(i.id) + '">Remove</button></td></tr>';
      }).join('') || '<tr><td class="empty">No specials today.</td></tr>') + '</tbody></table></div>' +
      '<div style="display:flex;gap:10px;margin-top:12px;flex-wrap:wrap"><select id="spick" aria-label="Dish" style="flex:1;min-width:200px">' + S.menu.items.filter(function (i) { return !i.special && S.canOrder(i); }).map(function (i) { return '<option value="' + esc(i.id) + '">' + esc(i.name) + '</option>'; }).join('') + '</select><button class="btn solid" data-act="special">Add as special</button></div></section>' +
      '<section class="panel"><h3>Announcements</h3><div class="stack">' + S.menu.promos.map(function (p) {
        return '<div class="optg" data-p="' + esc(p.id) + '"><label>Title<input data-pf="title" maxlength="60" value="' + esc(p.title) + '"></label><label>Message<input data-pf="text" maxlength="200" value="' + esc(p.text) + '"></label><div style="display:flex;justify-content:space-between;gap:10px"><label class="check"><input type="checkbox" data-pf="active"' + (p.active ? ' checked' : '') + '>Show on the menu</label><button class="btn small danger" data-act="pdel" data-id="' + esc(p.id) + '">Delete</button></div></div>';
      }).join('') + '</div><button class="btn" data-act="padd" style="margin-top:6px">Add announcement</button></section>';
  }

  /* ---------- reports ---------- */
  var reportRun = 0;
  function renderReports() {
    var run = ++reportRun, start = new Date(); start.setHours(0, 0, 0, 0);
    view.innerHTML = '<div class="head"><h2>Reports</h2></div><p class="panel empty">Loading sales…</p>';
    S.history(start.getTime() - (days - 1) * 864e5).then(function (all) {
      if (run === reportRun && page() === 'reports') drawReports(all);
    }, function (e) { if (run === reportRun && page() === 'reports') view.innerHTML = '<div class="head"><h2>Reports</h2></div><p class="panel empty">' + esc(S.explain(e)) + '</p>'; });
  }
  function drawReports(all) {
    var list = all.filter(function (o) { return o.status !== 'cancelled'; });
    var rev = list.reduce(function (n, o) { return n + o.total; }, 0), by = {}, hours = [], pays = {};
    for (var h = 0; h < 24; h++) hours.push(0);
    list.forEach(function (o) {
      hours[new Date(o.created).getHours()]++;
      pays[o.pay] = (pays[o.pay] || 0) + o.total;
      o.lines.forEach(function (l) { var b = by[l.id] || (by[l.id] = { name: l.name, qty: 0, rev: 0 }); b.qty += l.qty; b.rev += l.total; });
    });
    var best = Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, b) { return b.qty - a.qty || b.rev - a.rev; });
    var top = best.slice(0, 8), mx = top.length ? top[0].qty : 1;
    var a = hours.findIndex(Boolean), z = 23; while (z > 0 && !hours[z]) z--;
    if (list.length) { a = Math.max(0, Math.min(a, 10)); z = Math.max(z, 21); }
    var hm = Math.max.apply(null, hours), hl = function (x) { return (x % 12 || 12) + (x < 12 ? ' am' : ' pm'); };
    var peak = hours.indexOf(hm), bars = '', xs = '', trs = '';
    for (h = a; h <= z && list.length; h++) {
      bars += '<button data-tip="' + hl(h) + ': ' + hours[h] + (hours[h] === 1 ? ' order' : ' orders') + '" aria-label="' + hl(h) + ', ' + hours[h] + ' orders"><i style="height:' + (hours[h] / hm * 100) + '%"></i></button>';
      xs += '<span>' + ((h - a) % 3 === 0 ? hl(h) : '') + '</span>'; trs += '<tr><td>' + hl(h) + '</td><td class="r num">' + hours[h] + '</td></tr>';
    }
    view.innerHTML = '<div class="head"><h2>Reports</h2><div class="seg">' + [[1, 'Today'], [7, '7 days'], [30, '30 days'], [90, '90 days']].map(function (d) { return '<button data-act="days" data-d="' + d[0] + '" aria-pressed="' + (days === d[0]) + '">' + d[1] + '</button>'; }).join('') + '</div></div>' +
      '<div class="tiles"><div class="tile"><span>Sales</span><b>' + money(rev) + '</b></div><div class="tile"><span>Orders</span><b>' + list.length + '</b></div><div class="tile"><span>Average order</span><b>' + money(list.length ? Math.round(rev / list.length) : 0) + '</b></div></div>' +
      (!list.length ? '<div class="panel empty">No orders in this period yet.</div>' :
        '<div class="charts"><section class="panel"><h3>Best sellers</h3><div class="hb">' + top.map(function (b) { return '<span>' + esc(b.name) + '</span><span class="track" title="' + esc(b.name) + ': ' + b.qty + ' sold, ' + money(b.rev) + '"><i style="width:' + (b.qty / mx * 82) + '%"></i><span class="num">' + b.qty + '</span></span>'; }).join('') + '</div>' +
        '<details><summary>All dishes sold</summary><table><thead><tr><th>Dish</th><th class="r">Sold</th><th class="r">Sales</th></tr></thead><tbody>' + best.map(function (b) { return '<tr><td>' + esc(b.name) + '</td><td class="r num">' + b.qty + '</td><td class="r num">' + money(b.rev) + '</td></tr>'; }).join('') + '</tbody></table></details></section>' +
        '<section class="panel"><h3>Orders by hour</h3><p class="tip" id="tip" data-default="Busiest at ' + hl(peak) + '">Busiest at ' + hl(peak) + '</p><div class="vb">' + bars + '</div><div class="vx">' + xs + '</div><details><summary>Show as a table</summary><table><thead><tr><th>Hour</th><th class="r">Orders</th></tr></thead><tbody>' + trs + '</tbody></table></details></section>' +
        '</div><section class="panel" style="margin-top:16px"><h3>Sales by payment method</h3><table><tbody>' + Object.keys(pays).map(function (p) { return '<tr><td>' + LABELS.pay[p] + '</td><td class="r num">' + money(pays[p]) + '</td></tr>'; }).join('') + '</tbody></table></section>');
  }
  function tip(e) { var b = e.target.closest && e.target.closest('[data-tip]'), t = $('#tip'); if (t) t.textContent = b ? b.dataset.tip : t.dataset.default; }
  document.addEventListener('pointerover', tip); document.addEventListener('focusin', tip);

  /* ---------- QR codes ---------- */
  function siteUrl() { return S.menu.settings.siteUrl || location.href.split(/[?#]/)[0].replace(/[^/]*$/, ''); }
  function renderTables() {
    var u = siteUrl(), local = !/^https?:\/\//.test(u) || /\/\/(localhost|127\.)/.test(u), html = '';
    try {
      for (var t = 1; t <= S.menu.settings.tables; t++) {
        html += '<div class="qr"><b>Table ' + t + '</b>' + QR.svg(u + (u.indexOf('?') < 0 ? '?' : '&') + 'table=' + t) + '<p>Scan to see the menu and order</p></div>';
      }
    } catch (e) { html = '<p class="empty">' + esc(e.message) + '</p>'; }
    view.innerHTML = '<div class="head noprint"><h2>Table QR codes</h2><button class="btn solid" data-act="print">Print</button></div>' +
      '<div class="panel noprint"><p style="margin-bottom:10px">Only signed-in tablets can open the menu. A guest who scans a code with their own phone will see the staff sign-in.</p>' + (local ? '<p class="err" style="margin-bottom:10px">These codes point to this computer, so phones cannot open them. Paste your GitHub Pages link in Settings before printing.</p>' : '') + '<p style="overflow-wrap:anywhere">Codes open: ' + esc(u) + '</p></div><div class="qrs">' + html + '</div>';
  }

  /* ---------- settings ---------- */
  function renderSettings() {
    var s = S.menu.settings;
    view.innerHTML = '<div class="head"><h2>Settings</h2></div><form id="settings" class="panel stack"><label>Restaurant name<input name="name" maxlength="40" value="' + esc(s.name) + '"></label>' +
      '<label>Number of tables<input name="tables" type="number" min="1" max="200" value="' + s.tables + '"></label>' +
      '<label>Staff PIN for the Orders page (4 digits)<input name="pin" inputmode="numeric" maxlength="4" autocomplete="off" value="' + esc(s.pin || '2222') + '"></label>' +
      '<label>Website link for QR codes<input name="siteUrl" type="url" placeholder="https://yourname.github.io/benvenuti-menu/" value="' + esc(s.siteUrl) + '"></label>' +
      '<label>Sold-out dishes<select name="soldOut"><option value="grey"' + (s.soldOut === 'grey' ? ' selected' : '') + '>Show greyed out</option><option value="hide"' + (s.soldOut === 'hide' ? ' selected' : '') + '>Hide from the menu</option></select></label><div><button class="btn solid">Save settings</button></div></form>' +
      '<section class="panel"><h3>Menu backup</h3><p>Menu changes save online and show on every tablet. You can keep a copy of the menu, or go back to the original menu file on GitHub.</p><p style="margin-top:12px;display:flex;gap:10px;flex-wrap:wrap"><button class="btn" data-act="export">Download a copy</button><button class="btn danger" data-act="discard"' + (S.cloudMenu ? '' : ' disabled') + '>Go back to the menu file</button></p></section>' +
      '<section class="panel"><h3>Clear test orders</h3><p>Deletes every order and all sales history, on all tablets. Use it once before you open for real.</p><p style="margin-top:12px"><button class="btn danger" data-act="wipe">Delete all orders and sales</button></p></section>' +
      '<section class="panel"><h3>Sign out</h3><p>This signs out the customer menu on this device too.</p><p style="margin-top:12px"><button class="btn" data-act="signout">Sign out</button></p></section>';
  }

  /* ---------- shell ---------- */
  var pages = { orders: renderOrders, menu: renderMenu, promos: renderPromos, reports: renderReports, tables: renderTables, settings: renderSettings };
  function page() { var h = location.hash.slice(1); return pages[h] ? h : 'orders'; }
  function chrome() {
    $$('#nav a').forEach(function (a) { if (a.getAttribute('href') === '#' + page()) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    var n = S.orders.filter(function (o) { return o.status === 'received' && !o.sample && !o.closed; }).length, c = $('#newcount');
    c.hidden = !n; c.textContent = n; document.title = (n ? '(' + n + ') ' : '') + 'Benvenuti Dashboard';
    $('.side h1').textContent = S.menu.settings.name;
  }
  function render() { pages[page()](); chrome(); }
  window.addEventListener('hashchange', function () { if (modal.open) modal.close(); render(); window.scrollTo(0, 0); });

  var acts = {
    close: function () { modal.close(); },
    yes: function () { var f = confirmYes; modal.close(); f(); },
    next: function (d) { var o = S.orders.find(function (x) { return x.id === d.id; }); if (o && NEXT[o.status]) S.updateOrder(d.id, { status: NEXT[o.status][0] }).catch(failed); },
    paid: function (d) { S.updateOrder(d.id, { payStatus: 'paid' }).catch(failed); },
    cancel: function (d) { ask('Cancel this order?', 'The customer will see that it was cancelled.', 'Cancel order', function () { S.updateOrder(d.id, { status: 'cancelled' }).catch(failed); }); },
    sound: function () { sound = !sound; if (sound) { audio = audio || new AudioContext(); audio.resume(); beep(); } render(); },
    'new': function () { openEdit(''); }, edit: function (d) { openEdit(d.id); },
    del: function (d) { var n = S.item(d.id).name; ask('Delete ' + n + '?', 'It will be removed from the menu. To hide it for now, switch off Available instead.', 'Delete dish', function () { change(function (m) { m.items = m.items.filter(function (i) { return i.id !== d.id; }); }, n + ' deleted').then(render); }); },
    gadd: function () { readOpts(); edit.options.push({ id: '', name: '', type: 'single', choices: [{ id: '', name: '', price: 0 }] }); $('#opts').innerHTML = optsHtml(); },
    gdel: function (d) { readOpts(); edit.options.splice(d.n, 1); $('#opts').innerHTML = optsHtml(); },
    cadd: function (d) { readOpts(); edit.options[d.n].choices.push({ id: '', name: '', price: 0 }); $('#opts').innerHTML = optsHtml(); },
    cdel: function (d) { readOpts(); edit.options[d.n].choices.splice(d.k, 1); $('#opts').innerHTML = optsHtml(); },
    special: function () { var id = $('#spick').value; if (id) change(function (m) { find(m, id).special = true; }, 'Added to specials').then(render); },
    unspecial: function (d) { change(function (m) { var i = find(m, d.id); i.special = false; delete i.promoPrice; }, 'Removed from specials').then(render); },
    padd: function () { change(function (m) { m.promos.push({ id: S.uid(), title: 'New promo', text: '', active: false }); }).then(render); },
    pdel: function (d) { change(function (m) { m.promos = m.promos.filter(function (p) { return p.id !== d.id; }); }, 'Announcement deleted').then(render); },
    days: function (d) { days = +d.d; renderReports(); },
    print: function () { window.print(); },
    'export': function () {
      var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([S.exportMenu()], { type: 'text/javascript' }));
      a.download = 'menu-data.js'; a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000); toast('Downloaded menu-data.js');
    },
    discard: function () { ask('Go back to the menu file?', 'All menu changes made in the dashboard are removed, including prices, specials and the PIN. This cannot be undone.', 'Go back to the file', function () { S.useMenuFile().then(function () { toast('Menu file restored'); render(); }, failed); }); },
    wipe: function () { ask('Delete all orders and sales?', 'This removes every order and report on all tablets. It cannot be undone.', 'Delete everything', function () { S.deleteOrders().then(function () { toast('All orders deleted'); }, failed); }); },
    signout: function () { S.signOut(); }
  };
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-act]'); if (!b) return;
    e.preventDefault(); acts[b.dataset.act](b.dataset, b);
  });
  document.addEventListener('input', function (e) { if (e.target.id === 'mq') { mq = e.target.value.trim(); $('#rows').innerHTML = rows(); } });
  document.addEventListener('change', function (e) {
    var t = e.target, d = t.dataset, v;
    if (t.id === 'mcat') { mcat = t.value; $('#rows').innerHTML = rows(); }
    else if (t.id === 'file' && t.files[0]) readPhoto(t.files[0]);
    else if (d.price) {
      v = parseFloat(t.value);
      if (!(v >= 0)) { t.value = S.item(d.price).price; toast('Please enter a valid price'); }
      else change(function (m) { find(m, d.price).price = v; }, 'Price saved').then(function (ok) { if (!ok) render(); });
    }
    else if (d.flag) change(function (m) { find(m, d.id)[d.flag] = t.checked; }, S.item(d.id).name + (t.checked ? ' is available' : ' is sold out')).then(function (ok) { if (!ok) render(); });
    else if (d.promo) {
      v = parseFloat(t.value); var base = S.item(d.promo).price;
      if (t.value && !(v > 0 && v < base)) { t.value = ''; toast('The promo price must be lower than ' + money(base)); v = NaN; }
      change(function (m) { var i = find(m, d.promo); if (v > 0) i.promoPrice = v; else delete i.promoPrice; }, v > 0 ? 'Promo price saved' : '');
    }
    else if (d.pf) { var id = t.closest('[data-p]').dataset.p; change(function (m) { var p = m.promos.find(function (x) { return x.id === id; }); p[d.pf] = d.pf === 'active' ? t.checked : t.value.trim(); }, 'Announcement saved'); }
  });
  document.addEventListener('submit', function (e) {
    e.preventDefault();
    if (e.target.id === 'item') saveItem();
    if (e.target.id === 'settings') {
      var f = e.target.elements;
      if (!/^\d{4}$/.test(f.pin.value)) { toast('The PIN must be 4 digits'); f.pin.focus(); return; }
      change(function (m) {
        m.settings.name = f.name.value.trim() || 'Benvenuti';
        m.settings.tables = Math.max(1, Math.min(200, parseInt(f.tables.value, 10) || 1));
        m.settings.pin = f.pin.value; m.settings.siteUrl = f.siteUrl.value.trim(); m.settings.soldOut = f.soldOut.value;
      }, 'Settings saved').then(function (ok) { if (ok) render(); });
    }
  });
  S.onChange(function (what) {
    if (what === 'orders') {
      // The first load is not news; after that, announce orders that just arrived.
      var fresh = known ? S.orders.filter(function (o) { return o.status === 'received' && known.indexOf(o.id) < 0; }) : [];
      known = S.orders.map(function (o) { return o.id; });
      if (fresh.length) { beep(); toast('New order ' + S.pad(fresh[fresh.length - 1].number)); }
      if (page() === 'orders') renderOrders();
    } else if (page() !== 'orders' && page() !== 'reports' && !modal.open && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) render();
    chrome();
  });
  setInterval(function () { if (page() === 'orders' && !modal.open && !$('details[open]')) renderOrders(); }, 30000);
  render();
  S.start();
})();
