/* All saved data goes through this file.
   Orders, the menu and added photos live in Firestore, so every signed-in tablet sees the same thing.
   The cart stays on each tablet (localStorage). */
(function () {
  'use strict';

  var listeners = [];
  function clone(x) { return JSON.parse(JSON.stringify(x)); }
  function load(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; }
  }
  function persist(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; }
  }
  function emit(what) { listeners.forEach(function (fn) { fn(what); }); }
  function uid() {
    var a = new Uint32Array(3); crypto.getRandomValues(a);
    return a[0].toString(36) + a[1].toString(36) + a[2].toString(36);
  }
  function dayKey(ms) { var d = new Date(ms); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
  function explain(e) {
    var code = (e && e.code || '').replace(/^.*\//, '');
    return {
      'permission-denied': 'This account is not allowed to do that. Check the Firestore rules.',
      'unavailable': 'No connection. Please check the internet and try again.',
      'network-request-failed': 'No connection. Please check the internet and try again.',
      'resource-exhausted': 'The free daily Firebase limit has been reached.',
      'invalid-credential': 'Wrong email or password.', 'wrong-password': 'Wrong email or password.',
      'user-not-found': 'Wrong email or password.', 'invalid-email': 'Please enter a valid email.',
      'missing-password': 'Please enter the password.', 'user-disabled': 'This account has been turned off.',
      'too-many-requests': 'Too many tries. Please wait a few minutes.'
    }[code] || 'Something went wrong. Please try again.' + (code ? ' (' + code + ')' : '');
  }

  /* ---------- state, kept up to date by Firestore ---------- */
  // Cleans up menus saved by the test version.
  function upgrade(m) {
    m.promos = (m.promos || []).filter(function (p) { return !(p.id === 'welcome' && /test version|Order from your table/.test(p.text)); });
    if (!m.settings.pin || m.settings.pin === '1234') m.settings.pin = '2222'; // the old starting PIN
    return m;
  }
  var published = upgrade(window.BENVENUTI_MENU), menu = clone(published), cloudMenu = false;
  var orders = [], photos = {}, stops = [], got = {};
  var fb = window.firebase, auth = null, db = null;

  // Turns a stored order into what the pages expect. An order is served once every dish is ticked.
  function normalize(raw) {
    var o = Object.assign({}, raw), ticks = o.served || {};
    o.history = (o.history || []).slice();
    o.lines = (o.lines || []).map(function (l, n) { return Object.assign({}, l, { served: !!ticks[n] }); });
    if (o.status !== 'cancelled') {
      if (o.lines.length && o.lines.every(function (l) { return l.served; })) {
        o.status = 'served'; o.history.push({ status: 'served', at: o.servedAt || o.created });
      } else if (o.status === 'served') o.status = 'ready';
    }
    return o;
  }

  /* ---------- sign-in screen ---------- */
  var gate = document.createElement('dialog'); gate.className = 'gate';
  gate.addEventListener('cancel', function (e) { e.preventDefault(); });
  function showGate(html) {
    gate.innerHTML = '<div class="gatebox"><h1>' + esc(published.settings.name) + '</h1>' + html + '</div>';
    if (!gate.isConnected) document.body.appendChild(gate);
    if (!gate.open) gate.showModal();
  }
  function showSignIn() {
    showGate('<p>Staff sign-in for this tablet</p><form id="signin" novalidate><label>Email<input name="email" type="email" autocomplete="username"></label>' +
      '<label>Password<input name="password" type="password" autocomplete="current-password"></label><p class="err" role="alert"></p><button class="btn solid wide">Sign in</button></form>');
    var f = gate.querySelector('form');
    f.addEventListener('submit', function (e) {
      e.preventDefault(); e.stopPropagation();
      var b = f.querySelector('button'), err = f.querySelector('.err');
      b.disabled = true; b.textContent = 'Signing in…'; err.textContent = '';
      auth.signInWithEmailAndPassword(f.elements.email.value.trim(), f.elements.password.value).catch(function (x) {
        b.disabled = false; b.textContent = 'Sign in'; err.textContent = explain(x);
      });
    });
  }
  function showProblem(text, out) {
    showGate('<p class="err">' + esc(text) + '</p><button class="btn solid wide" data-gate="retry">Try again</button>' + (out ? '<button class="btn wide" data-gate="out">Sign out</button>' : ''));
  }
  gate.addEventListener('click', function (e) {
    var b = e.target.closest('[data-gate]'); if (!b) return;
    if (b.dataset.gate === 'retry') location.reload(); else signOut();
  });
  function signOut() { stopAll(); return auth.signOut(); }
  function stopAll() { stops.forEach(function (fn) { fn(); }); stops = []; got = {}; }
  function ready(part) {
    got[part] = true;
    if (got.orders && got.menu && gate.open) { gate.close(); gate.innerHTML = ''; }
  }
  function broken(e) { stopAll(); showProblem(explain(e), true); }

  function listen() {
    stopAll();
    showGate('<p>Connecting…</p>');
    stops.push(db.collection('orders').where('closed', '==', false).onSnapshot(function (s) {
      orders = s.docs.map(function (d) { return normalize(d.data()); }).sort(function (a, b) { return a.created - b.created; });
      ready('orders'); emit('orders');
    }, broken));
    stops.push(db.doc('config/menu').onSnapshot(function (s) {
      cloudMenu = s.exists;
      menu = s.exists ? upgrade(JSON.parse(s.data().json)) : clone(published);
      ready('menu'); emit('menu');
    }, broken));
    stops.push(db.collection('photos').onSnapshot(function (s) {
      photos = {}; s.docs.forEach(function (d) { photos[d.id] = d.data().data; });
      emit('menu');
    }, function () {}));
  }
  function start() {
    // A small bar warns staff when the tablet is offline.
    var bar = document.createElement('div'); bar.className = 'offline'; bar.setAttribute('role', 'status');
    bar.textContent = 'No internet. New orders cannot be sent until the connection is back.';
    document.body.appendChild(bar);
    function net() { bar.hidden = navigator.onLine; }
    window.addEventListener('online', net); window.addEventListener('offline', net); net();

    if (!fb) return showProblem('Could not connect. Please check the internet.');
    fb.initializeApp(window.BENVENUTI_FIREBASE);
    auth = fb.auth(); db = fb.firestore();
    showGate('<p>Connecting…</p>');
    auth.onAuthStateChanged(function (user) { if (user) listen(); else { stopAll(); orders = []; showSignIn(); } });
  }

  /* ---------- menu ---------- */
  // Applies a change to the newest saved menu, so two devices never overwrite each other.
  function changeMenu(fn) {
    var ref = db.doc('config/menu');
    return db.runTransaction(function (tx) {
      return tx.get(ref).then(function (s) {
        var m = s.exists ? upgrade(JSON.parse(s.data().json)) : clone(published);
        fn(m);
        tx.set(ref, { json: JSON.stringify(m), updated: Date.now() });
        return m;
      });
    }).then(function (m) { menu = m; cloudMenu = true; emit('menu'); });
  }
  function savePhoto(id, data) { return db.collection('photos').doc(id).set({ data: data }); }
  function useMenuFile() { return db.doc('config/menu').delete(); }
  function exportMenu() {
    return '/* Benvenuti menu, saved from the dashboard. */\nwindow.BENVENUTI_MENU = ' + JSON.stringify(menu, null, 1) + ';\n';
  }

  /* ---------- orders ---------- */
  // id is chosen by the caller, so trying the same order again never creates it twice.
  function addOrder(order, id) {
    var ref = db.collection('orders').doc(id), counter = db.doc('meta/counter');
    return db.runTransaction(function (tx) {
      return tx.get(ref).then(function (before) {
        if (before.exists) return before.data();
        return tx.get(counter).then(function (c) {
          var now = Date.now(), today = dayKey(now), d = c.exists ? c.data() : {};
          var n = (d.day === today ? d.n : 0) + 1;
          var o = Object.assign(clone(order), { id: id, number: n, created: now, status: 'received', closed: false, served: {}, history: [{ status: 'received', at: now }] });
          tx.set(counter, { day: today, n: n });
          tx.set(ref, o);
          return o;
        });
      });
    }).then(normalize);
  }
  function updateOrder(id, patch) {
    var o = orders.find(function (x) { return x.id === id; }), now = Date.now();
    if (!o) return Promise.reject({});
    var p = Object.assign({}, patch);
    if (p.status && p.status !== o.status) p.history = fb.firestore.FieldValue.arrayUnion({ status: p.status, at: now });
    if (p.status === 'served') { p.servedAt = now; p.served = {}; o.lines.forEach(function (l, n) { p.served[n] = true; }); }
    return db.collection('orders').doc(id).update(p);
  }
  // Tick one dish on the serving checklist. Only that dish is written, so two tablets can tick at once.
  function setServed(id, n, on) {
    var p = {}; p['served.' + n] = on;
    if (on) p.servedAt = Date.now();
    return db.collection('orders').doc(id).update(p);
  }
  function inBatches(refs, fn) {
    var jobs = [];
    for (var i = 0; i < refs.length; i += 400) (function (part) {
      var b = db.batch(); part.forEach(function (r) { fn(b, r); }); jobs.push(b.commit());
    })(refs.slice(i, i + 400));
    return Promise.all(jobs);
  }
  // End of day: clears the order lists and restarts numbering. Closed orders stay in the sales reports.
  function closeDay() {
    var refs = orders.map(function (o) { return db.collection('orders').doc(o.id); });
    return inBatches(refs, function (b, r) { b.update(r, { closed: true }); })
      .then(function () { return db.doc('meta/counter').set({ day: dayKey(Date.now()), n: 0 }); });
  }
  function history(from) {
    return db.collection('orders').where('created', '>=', from).get().then(function (s) { return s.docs.map(function (d) { return normalize(d.data()); }); });
  }
  function deleteOrders() {
    return db.collection('orders').get().then(function (s) {
      return inBatches(s.docs.map(function (d) { return d.ref; }), function (b, r) { b.delete(r); });
    }).then(function () { return db.doc('meta/counter').set({ day: dayKey(Date.now()), n: 0 }); });
  }

  /* ---------- pricing ---------- */
  function onPromo(item) { return !!item.special && item.promoPrice > 0 && item.promoPrice < item.price; }
  function basePrice(item) { return onPromo(item) ? item.promoPrice : item.price; }
  function chosen(item, sel) {
    var out = [];
    (item.options || []).forEach(function (g) {
      var ids = (sel && sel[g.id]) || [];
      g.choices.forEach(function (c) { if (ids.indexOf(c.id) >= 0) out.push(c); });
    });
    return out;
  }
  // Dishes sold by weight: price is for perGrams grams, and the guest says how many grams they want.
  var MIN_GRAMS = 100, MAX_GRAMS = 5000;
  function perGrams(item) { return item.perGrams > 0 ? item.perGrams : 100; }
  function gramsOk(item, grams) { return !item.byWeight || (grams >= MIN_GRAMS && grams <= MAX_GRAMS && grams % 1 === 0); }
  function unitPrice(item, sel, grams) {
    var base = basePrice(item);
    if (item.byWeight) base = Math.round(base * (grams || 0) / perGrams(item) * 100) / 100;
    return chosen(item, sel).reduce(function (n, c) { return n + (Number(c.price) || 0); }, base);
  }
  function missing(item, sel) {
    return (item.options || []).filter(function (g) {
      if (g.type !== 'single') return false;
      var ids = (sel && sel[g.id]) || [];
      return !g.choices.some(function (c) { return ids.indexOf(c.id) >= 0; });
    });
  }
  function canOrder(item) { return !!item && item.available !== false; }

  /* ---------- formatting ---------- */
  function money(n) {
    n = Number(n) || 0;
    return '₱' + n.toLocaleString('en-PH', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function time(ms) { return new Date(ms).toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' }); }
  function pad(n) { return ('00' + n).slice(-3); }
  function photo(item) {
    if (item.img && item.img.indexOf('cloud:') === 0) return photos[item.img.slice(6)] || '';
    return item.img || 'img/' + item.id + '.jpg';
  }

  window.Store = {
    get menu() { return menu; },
    get orders() { return orders; },
    get cloudMenu() { return cloudMenu; },
    item: function (id) { return menu.items.find(function (i) { return i.id === id; }); },
    category: function (id) { return menu.categories.find(function (c) { return c.id === id; }); },
    onChange: function (fn) { listeners.push(fn); },
    clone: clone, uid: uid, load: load, persist: persist,
    changeMenu: changeMenu, savePhoto: savePhoto, useMenuFile: useMenuFile, exportMenu: exportMenu, explain: explain, signOut: signOut, start: start,
    addOrder: addOrder, updateOrder: updateOrder, setServed: setServed, closeDay: closeDay, history: history, deleteOrders: deleteOrders,
    onPromo: onPromo, basePrice: basePrice, unitPrice: unitPrice, perGrams: perGrams, gramsOk: gramsOk, MIN_GRAMS: MIN_GRAMS, MAX_GRAMS: MAX_GRAMS, chosen: chosen, missing: missing, canOrder: canOrder,
    money: money, esc: esc, time: time, pad: pad, photo: photo, dayKey: dayKey
  };

  window.LABELS = {
    tags: { vegetarian: 'Vegetarian', vegan: 'Vegan', halal: 'Halal', 'gluten-free': 'Gluten-free', spicy: 'Spicy', pork: 'Contains pork', alcohol: 'Contains alcohol' },
    allergens: { gluten: 'Gluten', dairy: 'Dairy', egg: 'Egg', fish: 'Fish', shellfish: 'Shellfish', nuts: 'Nuts', soy: 'Soy', sulphites: 'Sulphites' },
    status: { received: 'Received', preparing: 'Preparing', ready: 'Ready', served: 'Served', cancelled: 'Cancelled' },
    pay: { counter: 'Cash', gcash: 'GCash', maya: 'Maya', card: 'Card' }
  };

  // Photos that fail to load fall back to a plain panel.
  document.addEventListener('error', function (e) {
    if (e.target && e.target.tagName === 'IMG' && e.target.closest('.photo')) {
      e.target.closest('.photo').classList.add('nophoto'); e.target.remove();
    }
  }, true);
})();
