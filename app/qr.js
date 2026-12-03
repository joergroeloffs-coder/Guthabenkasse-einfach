/* QR-Code erzeugen: Version 1 bis 10, Fehlerkorrektur M. */
function utf8(s){
  var b=[];
  for(var i=0;i<s.length;i++){
    var c=s.codePointAt(i);
    if(c>0xFFFF) i++;
    if(c<128)b.push(c);
    else if(c<2048)b.push(192|(c>>6),128|(c&63));
    else if(c<65536)b.push(224|(c>>12),128|((c>>6)&63),128|(c&63));
    else b.push(240|(c>>18),128|((c>>12)&63),128|((c>>6)&63),128|(c&63));
  }
  return b;
}

/* ============================ QR-Code ============================
   Version 1 bis 10, Fehlerkorrektur M. Reicht für die kurzen Codes
   dieser Kasse um ein Vielfaches. */
function qrMatrix(text, ecl) {
  ecl = ecl || 'M';
  var ECB = {
    L: [[7,1,19,0,0],[10,1,34,0,0],[15,1,55,0,0],[20,1,80,0,0],[26,1,108,0,0],[18,2,68,0,0],[20,2,78,0,0],[24,2,97,0,0],[30,2,116,0,0],[18,2,68,2,69]],
    M: [[10,1,16,0,0],[16,1,28,0,0],[26,1,44,0,0],[18,2,32,0,0],[24,2,43,0,0],[16,4,27,0,0],[18,4,31,0,0],[22,2,38,2,39],[22,3,36,2,37],[26,4,43,1,44]],
    Q: [[13,1,13,0,0],[22,1,22,0,0],[18,2,17,0,0],[26,2,24,0,0],[18,2,15,2,16],[24,4,19,0,0],[18,2,14,4,15],[22,4,18,2,19],[20,4,16,4,17],[24,6,19,2,20]],
    H: [[17,1,9,0,0],[28,1,16,0,0],[22,2,13,0,0],[16,4,9,0,0],[22,2,11,2,12],[28,4,15,0,0],[26,4,13,1,14],[26,4,14,2,15],[24,4,12,4,13],[28,6,15,2,16]]
  };
  var ALIGN = [[],[6,18],[6,22],[6,26],[6,30],[6,34],[6,22,38],[6,24,42],[6,26,46],[6,28,50]];
  var ECBITS = {L:1, M:0, Q:3, H:2};

  var EXP = new Array(512), LOG = new Array(256), x = 1;
  for (var i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
  for (i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
  function mul(a, b) { return (a === 0 || b === 0) ? 0 : EXP[LOG[a] + LOG[b]]; }

  function genPoly(n) {
    var p = [1];
    for (var i = 0; i < n; i++) {
      var q = p.slice(); q.push(0);
      for (var j = 0; j < p.length; j++) q[j + 1] ^= mul(p[j], EXP[i]);
      p = q;
    }
    return p;
  }
  function ecc(data, n) {
    var g = genPoly(n), res = new Array(n).fill(0);
    for (var i = 0; i < data.length; i++) {
      var f = data[i] ^ res[0];
      res.shift(); res.push(0);
      for (var j = 0; j < n; j++) res[j] ^= mul(g[j + 1], f);
    }
    return res;
  }

  var bytes = utf8(text), j2;

  var ver = 0;
  for (var v = 1; v <= 10; v++) {
    var e = ECB[ecl][v - 1];
    var total = e[1] * e[2] + e[3] * e[4];
    var cap = total - 2 - (v >= 10 ? 1 : 0);
    if (bytes.length <= cap) { ver = v; break; }
  }
  if (!ver) throw new Error('Inhalt zu lang');

  var eb = ECB[ecl][ver - 1];
  var ecPer = eb[0], nb1 = eb[1], dc1 = eb[2], nb2 = eb[3], dc2 = eb[4];
  var totalData = nb1 * dc1 + nb2 * dc2;
  var cntBits = ver >= 10 ? 16 : 8;

  var bits = [];
  function push(val, n) { for (var k = n - 1; k >= 0; k--) bits.push((val >> k) & 1); }
  push(4, 4);
  push(bytes.length, cntBits);
  for (i = 0; i < bytes.length; i++) push(bytes[i], 8);
  var cap2 = totalData * 8;
  for (i = 0; i < 4 && bits.length < cap2; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);
  var dcw = [];
  for (i = 0; i < bits.length; i += 8) {
    var b = 0; for (j2 = 0; j2 < 8; j2++) b = (b << 1) | bits[i + j2];
    dcw.push(b);
  }
  var pad = [0xEC, 0x11], pi = 0;
  while (dcw.length < totalData) { dcw.push(pad[pi % 2]); pi++; }

  var blocks = [], off = 0;
  for (i = 0; i < nb1; i++) { blocks.push(dcw.slice(off, off + dc1)); off += dc1; }
  for (i = 0; i < nb2; i++) { blocks.push(dcw.slice(off, off + dc2)); off += dc2; }
  var eblocks = blocks.map(function (b) { return ecc(b, ecPer); });

  var out = [], maxD = Math.max(dc1, dc2);
  for (i = 0; i < maxD; i++) for (j2 = 0; j2 < blocks.length; j2++) if (i < blocks[j2].length) out.push(blocks[j2][i]);
  for (i = 0; i < ecPer; i++) for (j2 = 0; j2 < eblocks.length; j2++) out.push(eblocks[j2][i]);

  var size = 17 + ver * 4;
  var m = [], res2 = [];
  for (i = 0; i < size; i++) { m.push(new Array(size).fill(0)); res2.push(new Array(size).fill(0)); }

  function finder(r, c) {
    for (var dr = -1; dr <= 7; dr++) for (var dc = -1; dc <= 7; dc++) {
      var rr = r + dr, cc = c + dc;
      if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue;
      var on = (dr >= 0 && dr <= 6 && (dc === 0 || dc === 6)) || (dc >= 0 && dc <= 6 && (dr === 0 || dr === 6)) || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4);
      m[rr][cc] = on ? 1 : 0; res2[rr][cc] = 1;
    }
  }
  finder(0, 0); finder(0, size - 7); finder(size - 7, 0);

  for (i = 8; i < size - 8; i++) {
    var t = (i % 2 === 0) ? 1 : 0;
    m[6][i] = t; res2[6][i] = 1;
    m[i][6] = t; res2[i][6] = 1;
  }

  var ap = ALIGN[ver - 1], last = ap.length - 1;
  for (i = 0; i < ap.length; i++) for (j2 = 0; j2 < ap.length; j2++) {
    if ((i === 0 && j2 === 0) || (i === 0 && j2 === last) || (i === last && j2 === 0)) continue;
    var r0 = ap[i], c0 = ap[j2];
    for (var dr2 = -2; dr2 <= 2; dr2++) for (var dc2 = -2; dc2 <= 2; dc2++) {
      var on2 = Math.max(Math.abs(dr2), Math.abs(dc2)) !== 1;
      m[r0 + dr2][c0 + dc2] = on2 ? 1 : 0; res2[r0 + dr2][c0 + dc2] = 1;
    }
  }

  m[size - 8][8] = 1; res2[size - 8][8] = 1;
  for (i = 0; i <= 8; i++) { if (!res2[8][i]) res2[8][i] = 1; if (!res2[i][8]) res2[i][8] = 1; }
  for (i = 0; i < 8; i++) { res2[8][size - 1 - i] = 1; res2[size - 1 - i][8] = 1; }

  if (ver >= 7) {
    var rem = ver;
    for (i = 0; i < 12; i++) rem = ((rem << 1) ^ (((rem >>> 11) & 1) * 0x1F25)) & 0xFFFFFF;
    var vbits = (ver << 12) | (rem & 0xFFF);
    for (i = 0; i < 18; i++) {
      var bit = (vbits >> i) & 1;
      var rr2 = Math.floor(i / 3), cc2 = i % 3;
      m[rr2][size - 11 + cc2] = bit; res2[rr2][size - 11 + cc2] = 1;
      m[size - 11 + cc2][rr2] = bit; res2[size - 11 + cc2][rr2] = 1;
    }
  }

  var di = 0, up = true;
  for (var col = size - 1; col > 0; col -= 2) {
    if (col === 6) col = 5;
    for (var k = 0; k < size; k++) {
      var row = up ? size - 1 - k : k;
      for (var s = 0; s < 2; s++) {
        var cc3 = col - s;
        if (res2[row][cc3]) continue;
        var bit2 = 0;
        if (di < out.length * 8) { bit2 = (out[di >> 3] >> (7 - (di & 7))) & 1; }
        di++;
        m[row][cc3] = bit2;
      }
    }
    up = !up;
  }

  function maskFn(k, r, c) {
    switch (k) {
      case 0: return (r + c) % 2 === 0;
      case 1: return r % 2 === 0;
      case 2: return c % 3 === 0;
      case 3: return (r + c) % 3 === 0;
      case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
      case 5: return (r * c) % 2 + (r * c) % 3 === 0;
      case 6: return ((r * c) % 2 + (r * c) % 3) % 2 === 0;
      case 7: return ((r + c) % 2 + (r * c) % 3) % 2 === 0;
    }
  }

  function penalty(g) {
    var p = 0, i, j, k, run, dark = 0;
    for (i = 0; i < size; i++) {
      run = 1;
      for (j = 1; j < size; j++) {
        if (g[i][j] === g[i][j - 1]) run++; else { if (run >= 5) p += 3 + (run - 5); run = 1; }
      }
      if (run >= 5) p += 3 + (run - 5);
      run = 1;
      for (j = 1; j < size; j++) {
        if (g[j][i] === g[j - 1][i]) run++; else { if (run >= 5) p += 3 + (run - 5); run = 1; }
      }
      if (run >= 5) p += 3 + (run - 5);
    }
    for (i = 0; i < size - 1; i++) for (j = 0; j < size - 1; j++) {
      var s2 = g[i][j] + g[i][j + 1] + g[i + 1][j] + g[i + 1][j + 1];
      if (s2 === 0 || s2 === 4) p += 3;
    }
    var pat1 = [1,0,1,1,1,0,1,0,0,0,0], pat2 = [0,0,0,0,1,0,1,1,1,0,1];
    for (i = 0; i < size; i++) for (j = 0; j <= size - 11; j++) {
      var ok1 = true, ok2 = true, ok3 = true, ok4 = true;
      for (k = 0; k < 11; k++) {
        if (g[i][j + k] !== pat1[k]) ok1 = false;
        if (g[i][j + k] !== pat2[k]) ok2 = false;
        if (g[j + k][i] !== pat1[k]) ok3 = false;
        if (g[j + k][i] !== pat2[k]) ok4 = false;
      }
      if (ok1) p += 40; if (ok2) p += 40; if (ok3) p += 40; if (ok4) p += 40;
    }
    for (i = 0; i < size; i++) for (j = 0; j < size; j++) dark += g[i][j];
    var pct = dark * 100 / (size * size);
    p += Math.floor(Math.abs(pct - 50) / 5) * 10;
    return p;
  }

  var best = null, bestP = Infinity;
  for (var mk = 0; mk < 8; mk++) {
    var g2 = m.map(function (r) { return r.slice(); });
    for (i = 0; i < size; i++) for (j2 = 0; j2 < size; j2++) if (!res2[i][j2] && maskFn(mk, i, j2)) g2[i][j2] ^= 1;
    var fmt = (ECBITS[ecl] << 3) | mk, r3 = fmt;
    for (i = 0; i < 10; i++) r3 = ((r3 << 1) ^ (((r3 >>> 9) & 1) * 0x537)) & 0xFFFFF;
    var fbits = (((fmt << 10) | (r3 & 0x3FF)) ^ 0x5412) & 0x7FFF;
    for (i = 0; i <= 5; i++) g2[i][8] = (fbits >> i) & 1;
    g2[7][8] = (fbits >> 6) & 1;
    g2[8][8] = (fbits >> 7) & 1;
    g2[8][7] = (fbits >> 8) & 1;
    for (i = 9; i <= 14; i++) g2[8][14 - i] = (fbits >> i) & 1;
    for (i = 0; i <= 7; i++) g2[8][size - 1 - i] = (fbits >> i) & 1;
    for (i = 8; i <= 14; i++) g2[size - 15 + i][8] = (fbits >> i) & 1;
    g2[size - 8][8] = 1;
    var p2 = penalty(g2);
    if (p2 < bestP) { bestP = p2; best = g2; }
  }
  return best;
}

/* Die Größe bestimmt das Blatt, nicht der Code: das SVG füllt seinen
   Platz. So bleibt der Ausdruck bei jeder Auflösung scharf. */
function qrSvg(text){
  var m=qrMatrix(text,'M'), n=m.length, q=2, tot=n+q*2, d="";
  for(var i=0;i<n;i++)for(var j=0;j<n;j++) if(m[i][j]) d+="M"+(j+q)+" "+(i+q)+"h1v1h-1z";
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+tot+' '+tot+'" '+
    'preserveAspectRatio="xMidYMid meet" shape-rendering="crispEdges">'+
    '<rect width="'+tot+'" height="'+tot+'" fill="#fff"/><path d="'+d+'" fill="#000"/></svg>';
}
