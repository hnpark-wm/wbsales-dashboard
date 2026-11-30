// 엑셀 표시 형식 → 화면 문자열 (성과 시트에서 쓰는 형식 위주)
(function () {
  const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
  const cache = new Map();
  function serialToParts(v) {
    const ms = Math.round((v - 25569) * 86400000);
    const d = new Date(ms);
    return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), w: d.getUTCDay(), H: d.getUTCHours(), M: d.getUTCMinutes(), S: d.getUTCSeconds() };
  }
  const pad = (n, k = 2) => String(n).padStart(k, '0');
  function withComma(s) { const [i, f] = s.split('.'); return i.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (f !== undefined ? '.' + f : ''); }
  function general(v) {
    if (Number.isInteger(v)) return Math.abs(v) >= 1e11 ? v.toExponential(5).replace('e+', 'E+') : String(v);
    const a = Math.abs(v);
    if (a >= 1e11 || (a < 1e-9 && a > 0)) return v.toExponential(5).replace(/\.?0+e/, 'e').replace('e+', 'E+').replace('e-', 'E-');
    const intLen = Math.max(1, Math.floor(Math.log10(a)) + 1);
    let s = v.toFixed(Math.max(0, 10 - intLen));
    if (s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, '');
    return s;
  }
  function compile(fmt) {
    if (cache.has(fmt)) return cache.get(fmt);
    let fn;
    const secs = splitSections(fmt);
    const sec0 = secs[0] || 'General';
    if (/^general$/i.test(fmt) || fmt === '') fn = (v) => general(v);
    else if (/[ymdhs]/i.test(stripQuoted(sec0)) && !/[#0]/.test(stripQuoted(sec0))) fn = (v) => dateFmt(sec0, v);
    else fn = (v) => {
      let sec = sec0, neg = false;
      if (v < 0 && secs[1] !== undefined) { sec = secs[1]; neg = true; }
      else if (v === 0 && secs[2] !== undefined) sec = secs[2];
      return numFmt(sec, neg ? -v : v);
    };
    cache.set(fmt, fn);
    return fn;
  }
  function splitSections(f) { const out = []; let cur = '', q = false; for (let i = 0; i < f.length; i++) { const c = f[i]; if (c === '"') q = !q; if (c === '\\' && !q) { cur += c + (f[++i] || ''); continue; } if (c === ';' && !q) { out.push(cur); cur = ''; continue; } cur += c; } out.push(cur); return out; }
  function stripQuoted(s) { return s.replace(/"[^"]*"/g, '').replace(/\\./g, '').replace(/\[[^\]]*\]/g, ''); }
  function literalize(sec) {
    // 반환: 토큰 배열 [{lit}|{code}]
    const toks = []; let i = 0;
    while (i < sec.length) {
      const c = sec[i];
      if (c === '"') { const j = sec.indexOf('"', i + 1); toks.push({ lit: sec.slice(i + 1, j < 0 ? undefined : j) }); i = j < 0 ? sec.length : j + 1; continue; }
      if (c === '\\') { toks.push({ lit: sec[i + 1] || '' }); i += 2; continue; }
      if (c === '_') { toks.push({ lit: ' ' }); i += 2; continue; }
      if (c === '*') { i += 2; continue; }
      if (c === '[') { const j = sec.indexOf(']', i); i = j < 0 ? sec.length : j + 1; continue; }
      toks.push({ code: c }); i++;
    }
    return toks;
  }
  function numFmt(sec, v) {
    const toks = literalize(sec);
    const code = toks.filter(t => t.code).map(t => t.code).join('');
    if (code === '@') return String(v);
    const pct = (code.match(/%/g) || []).length;
    let x = v * Math.pow(100, pct);
    const m = code.match(/[#0,]*\.?[#0]*/g).filter(Boolean).join('');
    const numPart = code.replace(/[^#0.,]/g, '');
    if (!numPart) { // 숫자 자리 없는 구역 (예: "-")
      return toks.map(t => t.lit !== undefined ? t.lit : (t.code === '-' ? '-' : '')).join('');
    }
    const dot = numPart.indexOf('.');
    const dec = dot < 0 ? 0 : numPart.slice(dot + 1).replace(/[^#0]/g, '').length;
    const comma = /[#0],[#0]/.test(numPart);
    let s = Math.abs(x).toFixed(dec);
    if (comma) s = withComma(s);
    const minInt = (dot < 0 ? numPart : numPart.slice(0, dot)).replace(/[^0]/g, '').length;
    if (minInt === 0 && s.startsWith('0.')) s = s.slice(1);
    if (x < 0 && Number(s.replace(/,/g, '')) !== 0) s = '-' + s;
    // 숫자 코드 묶음을 하나로 치환
    let out = '', placed = false;
    for (const t of toks) {
      if (t.lit !== undefined) { out += t.lit; continue; }
      if (/[#0.,?]/.test(t.code)) { if (!placed) { out += s; placed = true; } continue; }
      out += t.code;
    }
    return out;
  }
  function dateFmt(sec, v) {
    const p = serialToParts(v);
    const toks = literalize(sec);
    let out = '';
    const codes = toks.map(t => t.code ? t.code : null);
    for (let i = 0; i < toks.length; i++) {
      const t = toks[i];
      if (t.lit !== undefined) { out += t.lit; continue; }
      let c = t.code, j = i; while (j + 1 < toks.length && toks[j + 1].code && toks[j + 1].code.toLowerCase() === c.toLowerCase()) j++;
      const run = j - i + 1; const lc = c.toLowerCase();
      if (lc === 'y') out += run <= 2 ? pad(p.y % 100) : String(p.y);
      else if (lc === 'm') {
        const prev = codes.slice(0, i).reverse().find(x => x && /[a-z]/i.test(x));
        const nxt = codes.slice(j + 1).find(x => x && /[a-z]/i.test(x));
        const isMin = (prev && /h/i.test(prev)) || (nxt && /s/i.test(nxt));
        out += isMin ? pad(p.M) : (run === 1 ? String(p.m) : pad(p.m));
      }
      else if (lc === 'd') out += run === 1 ? String(p.d) : run === 2 ? pad(p.d) : WEEK[p.w] + (run >= 4 ? '요일' : '');
      else if (lc === 'a') out += run >= 4 ? WEEK[p.w] + '요일' : WEEK[p.w];
      else if (lc === 'h') out += run === 1 ? String(p.H) : pad(p.H);
      else if (lc === 's') out += run === 1 ? String(p.S) : pad(p.S);
      else out += c.repeat(run);
      i = j;
    }
    return out;
  }
  window.xlFormat = function (v, fmt) {
    if (v === null || v === undefined) return '';
    if (typeof v === 'object' && v.err) return v.err;
    if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
    if (typeof v === 'string') {
      const secs = splitSections(fmt || 'General');
      if (secs[3] !== undefined) return literalize(secs[3]).map(t => t.lit !== undefined ? t.lit : (t.code === '@' ? v : '')).join('').trim() || v;
      return v;
    }
    try { return compile(fmt || 'General')(v); } catch (e) { return general(v); }
  };
})();
