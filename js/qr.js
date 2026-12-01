/* Small QR code maker (byte mode, medium error correction, versions 1 to 15). QR.svg(text) returns an SVG string. */
(function () {
  'use strict';
  var ECC = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24];
  var BLOCKS = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10];

  function rawModules(v) {
    var r = (16 * v + 128) * v + 64;
    if (v >= 2) { var n = Math.floor(v / 7) + 2; r -= (25 * n - 10) * n - 55; if (v >= 7) r -= 36; }
    return r;
  }
  function dataCodewords(v) { return Math.floor(rawModules(v) / 8) - ECC[v] * BLOCKS[v]; }
  function mul(x, y) {
    var z = 0;
    for (var i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11D); z ^= ((y >>> i) & 1) * x; }
    return z;
  }
  function divisor(deg) {
    var r = []; for (var i = 0; i < deg - 1; i++) r.push(0); r.push(1);
    var root = 1;
    for (i = 0; i < deg; i++) {
      for (var j = 0; j < deg; j++) { r[j] = mul(r[j], root); if (j + 1 < deg) r[j] ^= r[j + 1]; }
      root = mul(root, 2);
    }
    return r;
  }
  function remainder(data, div) {
    var r = div.map(function () { return 0; });
    data.forEach(function (b) {
      var f = b ^ r.shift(); r.push(0);
      div.forEach(function (c, i) { r[i] ^= mul(c, f); });
    });
    return r;
  }
  function alignment(v) {
    if (v === 1) return [];
    var n = Math.floor(v / 7) + 2, step = Math.ceil((v * 4 + 4) / (n * 2 - 2)) * 2, res = [6];
    for (var p = v * 4 + 10; res.length < n; p -= step) res.splice(1, 0, p);
    return res;
  }

  function matrix(text) {
    var bytes = Array.from(new TextEncoder().encode(text)), v = 1, i, j, x, y;
    for (; ; v++) {
      if (v > 15) throw new Error('Link is too long for a QR code');
      if (4 + (v < 10 ? 8 : 16) + bytes.length * 8 <= dataCodewords(v) * 8) break;
    }
    var bits = [];
    function put(val, len) { for (var k = len - 1; k >= 0; k--) bits.push((val >>> k) & 1); }
    put(4, 4); put(bytes.length, v < 10 ? 8 : 16); bytes.forEach(function (b) { put(b, 8); });
    var cap = dataCodewords(v) * 8;
    put(0, Math.min(4, cap - bits.length)); put(0, (8 - bits.length % 8) % 8);
    for (var padb = 0xEC; bits.length < cap; padb ^= 0xEC ^ 0x11) put(padb, 8);
    var data = [];
    bits.forEach(function (b, k) { data[k >> 3] = (data[k >> 3] || 0) | (b << (7 - (k & 7))); });

    // Split into blocks, add error correction, interleave.
    var nb = BLOCKS[v], el = ECC[v], raw = Math.floor(rawModules(v) / 8), nShort = nb - raw % nb, sl = Math.floor(raw / nb);
    var blocks = [], div = divisor(el), k = 0;
    for (i = 0; i < nb; i++) {
      var d = data.slice(k, k + sl - el + (i < nShort ? 0 : 1)); k += d.length;
      var e = remainder(d, div);
      if (i < nShort) d.push(0);
      blocks.push(d.concat(e));
    }
    var out = [];
    for (i = 0; i < blocks[0].length; i++)
      for (j = 0; j < nb; j++) if (i !== sl - el || j >= nShort) out.push(blocks[j][i]);

    // Draw.
    var size = v * 4 + 17, m = [], f = [];
    for (i = 0; i < size; i++) { m.push(new Array(size).fill(false)); f.push(new Array(size).fill(false)); }
    function set(cx, cy, dark) { m[cy][cx] = dark; f[cy][cx] = true; }
    for (i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    function finder(cx, cy) {
      for (var dy = -4; dy <= 4; dy++) for (var dx = -4; dx <= 4; dx++) {
        var dist = Math.max(Math.abs(dx), Math.abs(dy)), xx = cx + dx, yy = cy + dy;
        if (xx >= 0 && xx < size && yy >= 0 && yy < size) set(xx, yy, dist !== 2 && dist !== 4);
      }
    }
    finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
    var al = alignment(v), n = al.length;
    for (i = 0; i < n; i++) for (j = 0; j < n; j++) {
      if ((i === 0 && j === 0) || (i === 0 && j === n - 1) || (i === n - 1 && j === 0)) continue;
      for (var dy = -2; dy <= 2; dy++) for (var dx = -2; dx <= 2; dx++) set(al[i] + dx, al[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
    function format(mask) {
      var rem = mask; // error correction level M has format bits 00
      for (var q = 0; q < 10; q++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
      var b = ((mask << 10) | rem) ^ 0x5412;
      function bit(q) { return ((b >>> q) & 1) !== 0; }
      for (q = 0; q <= 5; q++) set(8, q, bit(q));
      set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
      for (q = 9; q < 15; q++) set(14 - q, 8, bit(q));
      for (q = 0; q < 8; q++) set(size - 1 - q, 8, bit(q));
      for (q = 8; q < 15; q++) set(8, size - 15 + q, bit(q));
      set(8, size - 8, true);
    }
    format(0);
    if (v >= 7) {
      var rem = v; for (i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1F25);
      var vb = (v << 12) | rem;
      for (i = 0; i < 18; i++) {
        var on = ((vb >>> i) & 1) !== 0, a = size - 11 + i % 3, c = Math.floor(i / 3);
        set(a, c, on); set(c, a, on);
      }
    }
    var idx = 0;
    for (var right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (var vert = 0; vert < size; vert++) for (j = 0; j < 2; j++) {
        x = right - j; var up = ((right + 1) & 2) === 0; y = up ? size - 1 - vert : vert;
        if (!f[y][x] && idx < out.length * 8) { m[y][x] = ((out[idx >> 3] >>> (7 - (idx & 7))) & 1) !== 0; idx++; }
      }
    }
    var MASKS = [
      function (x, y) { return (x + y) % 2 === 0; }, function (x, y) { return y % 2 === 0; },
      function (x) { return x % 3 === 0; }, function (x, y) { return (x + y) % 3 === 0; },
      function (x, y) { return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0; },
      function (x, y) { return x * y % 2 + x * y % 3 === 0; },
      function (x, y) { return (x * y % 2 + x * y % 3) % 2 === 0; },
      function (x, y) { return ((x + y) % 2 + x * y % 3) % 2 === 0; }];
    function mask(q) { for (var yy = 0; yy < size; yy++) for (var xx = 0; xx < size; xx++) if (!f[yy][xx] && MASKS[q](xx, yy)) m[yy][xx] = !m[yy][xx]; }
    function penalty() {
      var p = 0, dark = 0, yy, xx;
      function line(get) {
        var s = '';
        for (var q = 0; q < size; q++) s += get(q) ? '1' : '0';
        (s.match(/0{5,}|1{5,}/g) || []).forEach(function (r) { p += r.length - 2; });
        for (q = 0; q + 11 <= size; q++) { var t = s.substr(q, 11); if (t === '10111010000' || t === '00001011101') p += 40; }
      }
      for (yy = 0; yy < size; yy++) { (function (r) { line(function (q) { return m[r][q]; }); line(function (q) { return m[q][r]; }); })(yy); }
      for (yy = 0; yy < size; yy++) for (xx = 0; xx < size; xx++) {
        if (m[yy][xx]) dark++;
        if (yy + 1 < size && xx + 1 < size && m[yy][xx] === m[yy][xx + 1] && m[yy][xx] === m[yy + 1][xx] && m[yy][xx] === m[yy + 1][xx + 1]) p += 3;
      }
      return p + Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size)) * 10;
    }
    var best = 0, bestP = Infinity;
    for (i = 0; i < 8; i++) { format(i); mask(i); var pp = penalty(); if (pp < bestP) { bestP = pp; best = i; } mask(i); }
    format(best); mask(best);
    return m;
  }

  window.QR = {
    matrix: matrix,
    _ecc: function (data, deg) { return remainder(data, divisor(deg)); },
    svg: function (text) {
      var m = matrix(text), s = m.length + 8, d = '';
      m.forEach(function (row, y) { row.forEach(function (on, x) { if (on) d += 'M' + (x + 4) + ' ' + (y + 4) + 'h1v1h-1z'; }); });
      return '<svg viewBox="0 0 ' + s + ' ' + s + '" role="img" aria-label="QR code" shape-rendering="crispEdges"><rect width="' + s + '" height="' + s + '" fill="#fff"/><path d="' + d + '" fill="#000"/></svg>';
    }
  };
})();
