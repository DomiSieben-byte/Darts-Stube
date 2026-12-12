const ORDER = [20,1,18,4,13,6,10,15,2,17,3,19,7,16,8,11,14,9,12,5];
const CRICKET = [20,19,18,17,16,15,25];
const GAMES = { x01:'X01', cricket:'Cricket', countup:'Count Up', shanghai:'Shanghai', atc:'Around the Clock', bobs:"Bob's 27", checkout:'Checkout-Training' };
const val = d => d.n * d.m;
const dname = d => !d.n ? 'Daneben' : d.n === 25 ? (d.m === 2 ? 'Bull' : '25') : (d.m === 3 ? 'T' : d.m === 2 ? 'D' : '') + d.n;

/* ---------- Checkout-Wege ---------- */
const ALL = [];
for (let n = 1; n <= 20; n++) for (let m = 1; m <= 3; m++) ALL.push({ n, m });
ALL.push({ n:25, m:1 }, { n:25, m:2 });
const isOut = (d, out) => out === 'straight' || d.m === 2 || (out === 'master' && d.m === 3);
const FIN = { 20:10, 16:10, 8:8, 10:8, 18:7, 12:7, 4:6, 25:1 };
const finPref = d => d.m === 2 ? (FIN[d.n] || (d.n >= 10 ? 5 : 2)) : d.m === 1 ? 9 : 3;
const setPref = d => d.n === 25 ? (d.m === 1 ? 4 : 1) : d.m === 1 ? 8 + d.n / 100 : d.m === 3 ? (d.n >= 17 ? d.n - 12 : d.n >= 10 ? 1 : -3) : 0;
const coCache = {};
function route(rem, darts = 3, out = 'double') {
  if (rem < 1 || rem > 180) return null;
  const key = rem + '|' + darts + '|' + out;
  if (key in coCache) return coCache[key];
  let best = null, bs = -1;
  for (let len = 1; len <= darts && !best; len++) {
    for (const last of ALL) {
      if (!isOut(last, out)) continue;
      const r = rem - val(last);
      if (len === 1) { if (r === 0 && finPref(last) > bs) { best = [last]; bs = finPref(last); } continue; }
      if (r <= 0) continue;
      for (const a of ALL) {
        if (len === 2) {
          if (val(a) === r) { const s = finPref(last) + setPref(a); if (s > bs) { best = [a, last]; bs = s; } }
        } else {
          const r2 = r - val(a);
          if (r2 <= 0) continue;
          for (const b of ALL) if (val(b) === r2) {
            const s = finPref(last) + setPref(a) + setPref(b) + ([a, b].some(x => x.m === 3 && x.n === 20) ? 5 : [a, b].some(x => x.m === 3 && x.n === 19) ? 3 : 0);
            if (s > bs) { best = val(a) >= val(b) ? [a, b, last] : [b, a, last]; bs = s; }
          }
        }
      }
    }
  }
  return coCache[key] = best;
}
const POSSIBLE = (() => { const s = new Set([0]); const v = [0, ...new Set(ALL.map(val))]; for (const a of v) for (const b of v) for (const c of v) s.add(a + b + c); return s; })();

/* ---------- Spielstand aus Ereignissen ---------- */
const emptyStat = () => ({ pts:0, darts:0, f9p:0, f9d:0, visits:0, high:0, c60:0, c100:0, c140:0, c180:0, coAtt:0, coHit:0, highFin:0, bestLeg:0, legs:0, marks:0, hits:{} });

function rnd(seed) { let x = Math.sin(seed) * 10000; return x - Math.floor(x); }
function coTarget(cfg, round) {
  for (let i = 0; ; i++) {
    const t = 41 + Math.floor(rnd(cfg.seed + round * 31 + i * 7) * ((cfg.coMax || 100) - 40));
    if (route(t, 3, 'double')) return t;
  }
}

function newState(cfg) {
  const s = { cfg, teams: cfg.teams.map(t => ({ ...t, legs:0, sets:0, mi:0 })), stats:{}, legIndex:0, setNo:1, legNo:1, over:false, winners:[] };
  cfg.teams.forEach(t => t.members.forEach(m => s.stats[m.id] = emptyStat()));
  resetLeg(s);
  return s;
}
function startScore(cfg) { return cfg.game === 'x01' ? cfg.start : cfg.game === 'bobs' ? 27 : 0; }
function resetLeg(s) {
  const n = s.teams.length;
  s.teams.forEach(t => {
    Object.assign(t, { score:startScore(s.cfg), marks:{}, opened: s.cfg.game !== 'x01' || s.cfg.in === 'straight', log:[], legDarts:0, target:0, out:false, visitsInLeg:{} });
    CRICKET.forEach(c => t.marks[c] = 0);
    t.mi = Math.floor(s.legIndex / n) % t.members.length;
  });
  s.turn = s.legIndex % n;
  s.visitNo = 0;
  startVisit(s);
}
function startVisit(s) {
  const t = s.teams[s.turn];
  s.visit = { darts:[], startScore:t.score, opened:t.opened, pts:0 };
  s.round = Math.floor(s.visitNo / s.teams.length) + 1;
  if (s.cfg.game === 'checkout') { t.co = coTarget(s.cfg, s.round); s.visit.rem = t.co; }
}
const thrower = s => { const t = s.teams[s.turn]; return t.members[t.mi]; };
const lastRound = c => c.game === 'shanghai' ? (c.rounds || 7) : c.game === 'bobs' ? 21 : c.game === 'countup' ? (c.rounds || 8) : c.game === 'checkout' ? (c.rounds || 10) : 0;

function apply(s, ev) {
  const calls = [];
  if (s.over) return calls;
  if (ev.k === 's') sumVisit(s, ev, calls);
  else if (ev.k === 'd') dart(s, { n:ev.n, m:ev.n ? ev.m : 1 }, calls);
  else if (ev.k === 'e') { const vn = s.visitNo, li = s.legIndex; while (!s.over && s.visitNo === vn && s.legIndex === li) dart(s, { n:0, m:1 }, calls); }
  return calls;
}

function dart(s, d, calls) {
  const c = s.cfg, t = s.teams[s.turn], p = thrower(s), st = s.stats[p.id], v = s.visit;
  v.darts.push(d); st.darts++; t.legDarts++;
  if (d.n) st.hits[dname(d)] = (st.hits[dname(d)] || 0) + 1;
  let end = v.darts.length >= 3, bust = false, won = false;
  if (c.game === 'x01') {
    if (c.out !== 'straight' && t.opened && route(t.score, 1, c.out)) st.coAtt++;
    if (!t.opened && (c.in === 'double' ? d.m === 2 : d.m >= 2)) t.opened = true;
    const value = t.opened ? val(d) : 0, r = t.score - value;
    if (r < 0 || (c.out !== 'straight' && r === 1) || (r === 0 && !isOut(d, c.out))) { bust = true; end = true; }
    else { t.score = r; v.pts += value; if (r === 0) { won = true; end = true; if (c.out !== 'straight') st.coHit++; } }
  } else if (c.game === 'cricket') {
    if (CRICKET.includes(d.n)) {
      const before = t.marks[d.n], close = Math.min(3 - before, d.m), extra = d.m - close;
      t.marks[d.n] += close;
      const open = s.teams.filter(o => o !== t && o.marks[d.n] < 3);
      let counted = close;
      if (extra > 0 && c.cricket !== 'noscore' && open.length) {
        counted += extra;
        const pts = extra * d.n;
        v.pts += pts;
        if (c.cricket === 'cutthroat') open.forEach(o => o.score += pts); else t.score += pts;
      }
      st.marks += counted;
    }
    const closed = CRICKET.every(x => t.marks[x] >= 3);
    const lead = c.cricket === 'noscore' || s.teams.every(o => c.cricket === 'cutthroat' ? t.score <= o.score : t.score >= o.score);
    if (closed && lead) { won = true; end = true; }
  } else if (c.game === 'countup') {
    t.score += val(d); v.pts += val(d);
  } else if (c.game === 'shanghai') {
    if (d.n === s.round) { t.score += val(d); v.pts += val(d); }
    if ([1,2,3].every(m => v.darts.some(x => x.n === s.round && x.m === m))) { won = true; end = true; }
  } else if (c.game === 'atc') {
    const want = t.target < 20 ? t.target + 1 : 25;
    if (d.n === want) { t.target++; t.score = t.target; v.pts++; }
    if (t.target >= 21) { won = true; end = true; }
  } else if (c.game === 'bobs') {
    const n = s.round <= 20 ? s.round : 25;
    if (d.n === n && d.m === 2) { t.score += n * 2; v.pts += n * 2; }
    if (end && !v.darts.some(x => x.n === n && x.m === 2)) { t.score -= n * 2; v.pts = -n * 2; if (t.score <= 0) t.out = true; }
  } else if (c.game === 'checkout') {
    st.coAtt += route(v.rem, 1, 'double') ? 1 : 0;
    const r = v.rem - val(d);
    if (r === 0 && d.m === 2) { t.score++; st.coHit++; st.highFin = Math.max(st.highFin, t.co); v.pts = t.co; end = true; }
    else if (r <= 1) end = true;
    else v.rem = r;
  }
  if (end) finishVisit(s, { bust, won, dartsUsed: v.darts.length }, calls);
}

function sumVisit(s, ev, calls) {
  const c = s.cfg, t = s.teams[s.turn], p = thrower(s), st = s.stats[p.id], v = s.visit;
  let pts = ev.v, bust = !!ev.bust, won = false, used = 3;
  if (c.game === 'x01') {
    if (pts > 0) t.opened = true;
    const r = t.score - pts;
    if (bust || r < 0 || (c.out !== 'straight' && r === 1) || (r === 0 && !route(t.score, 3, c.out))) { bust = true; pts = 0; }
    else {
      t.score = r;
      if (r === 0) { won = true; used = ev.darts || 3; if (c.out !== 'straight') st.coHit++; }
    }
    if (c.out !== 'straight') st.coAtt += Math.max(ev.dbl || 0, won ? 1 : 0);
  } else t.score += pts;
  v.pts = pts; v.sum = true;
  st.darts += used; t.legDarts += used;
  finishVisit(s, { bust, won, dartsUsed: used }, calls);
}

function finishVisit(s, { bust, won, dartsUsed }, calls) {
  const c = s.cfg, t = s.teams[s.turn], p = thrower(s), st = s.stats[p.id], v = s.visit;
  if (c.game === 'x01') {
    if (bust) {
      t.score = v.startScore; t.opened = v.opened; v.pts = 0;
      if (!v.sum) { const pad = 3 - v.darts.length; st.darts += pad; t.legDarts += pad; dartsUsed = 3; }
    }
    st.pts += v.pts;
    const nth = t.visitsInLeg[p.id] = (t.visitsInLeg[p.id] || 0) + 1;
    if (nth <= 3) { st.f9p += v.pts; st.f9d += dartsUsed; }
    if (won) st.highFin = Math.max(st.highFin, v.startScore);
  } else if (c.game === 'countup') st.pts += v.pts;
  if (c.game === 'x01' || c.game === 'countup') {
    st.high = Math.max(st.high, v.pts);
    if (v.pts === 180) st.c180++; else if (v.pts >= 140) st.c140++; else if (v.pts >= 100) st.c100++; else if (v.pts >= 60) st.c60++;
  }
  st.visits++;
  t.log.push({ pts:v.pts, score:t.score, bust, who:p.name });
  calls.push({ type: bust ? 'bust' : 'visit', pts:v.pts, game:c.game });
  t.mi = (t.mi + 1) % t.members.length;

  if (won) return winLeg(s, s.turn, p, calls);
  s.visitNo++;
  const n = s.teams.length, last = lastRound(c);
  if (c.game === 'bobs' && s.teams.every(x => x.out)) return decide(s, calls);
  if (last && s.visitNo >= last * n) return decide(s, calls);
  do { s.turn = (s.turn + 1) % n; if (s.teams[s.turn].out) { s.visitNo++; if (last && s.visitNo >= last * n) return decide(s, calls); } } while (s.teams[s.turn].out);
  startVisit(s);
}

function decide(s, calls) {
  const best = Math.max(...s.teams.map(t => t.score));
  const w = s.teams.map((t, i) => i).filter(i => s.teams[i].score === best);
  s.over = true; s.winners = w;
  if (w.length === 1) s.teams[w[0]].members.forEach(m => s.stats[m.id].legs++);
  calls.push({ type:'match', team: w.length === 1 ? w[0] : -1 });
}

function winLeg(s, i, p, calls) {
  const c = s.cfg, t = s.teams[i];
  t.members.forEach(m => s.stats[m.id].legs++);
  if (c.game === 'x01' && t.members.length === 1) { const st = s.stats[p.id]; st.bestLeg = st.bestLeg ? Math.min(st.bestLeg, t.legDarts) : t.legDarts; }
  t.legs++;
  let setWon = false;
  if (t.legs >= (c.legs || 1)) { t.sets++; setWon = true; }
  if (setWon && t.sets >= (c.sets || 1)) { s.over = true; s.winners = [i]; calls.push({ type:'match', team:i }); return; }
  calls.push({ type: setWon && (c.sets || 1) > 1 ? 'set' : 'leg', team:i });
  if (setWon) { s.teams.forEach(x => x.legs = 0); s.setNo++; s.legNo = 1; } else s.legNo++;
  s.legIndex++;
  resetLeg(s);
}

const replay = (cfg, events) => { const s = newState(cfg); events.forEach(e => apply(s, e)); return s; };

/* ---------- Computergegner: echte Streuung auf der Scheibe ---------- */
const SIGMA = [48, 34, 26.5, 21.5, 18, 15.5, 13.2, 11.2, 9.3, 7.4];
function hitAt(x, y) {
  const r = Math.hypot(x, y);
  if (r <= 6.35) return { n:25, m:2 };
  if (r <= 15.9) return { n:25, m:1 };
  if (r > 170) return { n:0, m:1 };
  const a = (Math.atan2(x, y) * 180 / Math.PI + 360 + 9) % 360;
  const n = ORDER[Math.floor(a / 18)];
  return { n, m: r >= 99 && r <= 107 ? 3 : r >= 162 ? 2 : 1 };
}
function throwAt(d, level, random = Math.random) {
  const sg = SIGMA[level - 1];
  let x = 0, y = 0;
  if (d.n !== 25) { const a = ORDER.indexOf(d.n) * 18 * Math.PI / 180, r = d.m === 3 ? 103 : d.m === 2 ? 166 : 134; x = Math.sin(a) * r; y = Math.cos(a) * r; }
  const u = Math.sqrt(-2 * Math.log(random() || 1e-9)), w = 2 * Math.PI * random();
  return hitAt(x + sg * u * Math.cos(w), y + sg * u * Math.sin(w));
}
function botAim(s) {
  const c = s.cfg, t = s.teams[s.turn], v = s.visit, left = 3 - v.darts.length;
  const T = n => ({ n, m:3 }), D = n => ({ n, m:2 });
  if (c.game === 'x01') {
    if (!t.opened) return D(20);
    const now = route(t.score, left, c.out);
    if (now) return now[0];
    if (t.score > 170) return T(20);
    const later = route(t.score, 3, c.out);
    if (later) return later[0];
    if (t.score <= 60) return { n: Math.max(1, Math.min(20, t.score - 32)), m:1 };
    return T(19);
  }
  if (c.game === 'cricket') {
    const open = CRICKET.filter(n => t.marks[n] < 3);
    const scoring = CRICKET.filter(n => t.marks[n] >= 3 && s.teams.some(o => o !== t && o.marks[n] < 3));
    const behind = c.cricket === 'cutthroat' ? s.teams.some(o => o !== t && t.score > o.score) : s.teams.some(o => o !== t && o.score > t.score);
    const n = (behind && c.cricket !== 'noscore' && scoring.length) ? scoring[0] : open.length ? open[0] : scoring[0] || 20;
    return n === 25 ? D(25) : T(n);
  }
  if (c.game === 'shanghai') return T(s.round);
  if (c.game === 'atc') return t.target < 20 ? { n:t.target + 1, m:1 } : D(25);
  if (c.game === 'bobs') return D(s.round <= 20 ? s.round : 25);
  if (c.game === 'checkout') { const r = route(v.rem, left, 'double') || route(v.rem, 3, 'double'); return r ? r[0] : T(19); }
  return T(20);
}
const botDart = (s, random) => ({ k:'d', ...throwAt(botAim(s), thrower(s).bot, random) });

/* ---------- Sprache verstehen ---------- */
const UNITS = { null:0, ein:1, eins:1, eine:1, zwei:2, zwo:2, drei:3, vier:4, fünf:5, sechs:6, sieben:7, acht:8, neun:9 };
const TEENS = { zehn:10, elf:11, zwölf:12, dreizehn:13, vierzehn:14, fünfzehn:15, sechzehn:16, siebzehn:17, achtzehn:18, neunzehn:19 };
const TENS = { zwanzig:20, dreißig:30, dreissig:30, vierzig:40, fünfzig:50, sechzig:60, siebzig:70, achtzig:80, neunzig:90 };
function german(w) {
  if (w in UNITS) return UNITS[w];
  if (w in TEENS) return TEENS[w];
  if (w in TENS) return TENS[w];
  const h = w.indexOf('hundert');
  if (h >= 0) {
    const a = w.slice(0, h), b = w.slice(h + 7).replace(/^und/, '');
    const x = a ? german(a) : 1, y = b ? german(b) : 0;
    return x === null || y === null ? null : x * 100 + y;
  }
  const u = w.split('und');
  if (u.length === 2 && u[0] in UNITS && u[1] in TENS) return UNITS[u[0]] + TENS[u[1]];
  return null;
}
const EN = { zero:0, one:1, two:2, three:3, four:4, five:5, six:6, seven:7, eight:8, nine:9, ten:10, eleven:11, twelve:12, thirteen:13, fourteen:14, fifteen:15, sixteen:16, seventeen:17, eighteen:18, nineteen:19, twenty:20, thirty:30, forty:40, fifty:50, sixty:60, seventy:70, eighty:80, ninety:90 };
const FILLER = new Set(['punkte','punkt','points','und','and']);
function parseSpeech(text, mode) {
  let s = ' ' + text.toLowerCase().replace(/[.,!?;:]/g, ' ').replace(/-/g, ' ') + ' ';
  const only = s.trim().split(/\s+/).filter(w => !FILLER.has(w)).join(' ');
  if (/^(zurück|korrektur|korrigieren|undo|rückgängig|falsch)$/.test(only)) return { cmd:'undo' };
  if (/^(bust|überworfen|überwurf)$/.test(only)) return { cmd:'bust' };
  if (/^(weiter|nächster|next)$/.test(only)) return { cmd:'next' };
  s = s.replace(/bull'?s? ?eye/g, ' dbull ')
    .replace(/(doppel|double|doppelt|zweimal|zwei mal) ?bull/g, ' dbull ')
    .replace(/(single|einfach)/g, ' ')
    .replace(/(triple|trippel|tripple|tripel|treble|dreimal|drei mal|dreifach)/g, ' TT ')
    .replace(/(doppelte|doppelt|doppel|double|zweimal|zwei mal|zweifach)/g, ' DD ')
    .replace(/(daneben|vorbei|miss|außerhalb|no score|kein(e)? punkte|nichts)/g, ' 0 ')
    .replace(/(^| )t ?(\d+)/g, ' TT $2').replace(/(^| )d ?(\d+)/g, ' DD $2');
  const items = [];
  let cur = null, foreign = false;
  const flush = () => { if (cur !== null) { items.push(cur); cur = null; } };
  for (const w of s.split(/\s+/).filter(Boolean)) {
    if (/^\d+$/.test(w)) { flush(); items.push(+w); }
    else if (w === 'hundred') cur = (cur || 1) * 100;
    else if (w === 'and' && cur !== null && cur >= 100) continue;
    else if (w in EN) {
      const n = EN[w];
      if (cur !== null && ((cur >= 100 && cur % 100 === 0) || (cur % 10 === 0 && cur % 100 >= 20 && n < 10 && n > 0))) cur += n;
      else { flush(); cur = n; }
    } else {
      flush();
      if (w === 'TT' || w === 'DD' || w === 'dbull') items.push(w);
      else if (w === 'bull') items.push('bull');
      else { const g = german(w); if (g !== null) items.push(g); else if (!FILLER.has(w)) foreign = true; }
    }
  }
  flush();
  if (foreign) return null; // ganze Sätze sind Unterhaltung, keine Eingabe
  if (mode === 'sum') {
    const nums = items.filter(x => typeof x === 'number');
    return nums.length === 1 && items.length === 1 ? { num: nums[0] } : null;
  }
  const darts = [];
  let m = 1;
  for (const x of items) {
    if (x === 'TT') { m = 3; continue; }
    if (x === 'DD') { m = 2; continue; }
    if (x === 'dbull') darts.push({ n:25, m:2 });
    else if (x === 'bull') darts.push({ n:25, m: m === 2 ? 2 : 1 });
    else if (x === 0) darts.push({ n:0, m:1 });
    else if (x >= 1 && x <= 20) darts.push({ n:x, m });
    else if (x === 25 && m < 3) darts.push({ n:25, m });
    else if (x === 50 && m === 1) darts.push({ n:25, m:2 });
    else return null;
    m = 1;
  }
  return darts.length && darts.length <= 3 ? { darts } : null;
}

if (typeof module !== 'undefined') module.exports = { route, replay, newState, apply, botDart, parseSpeech, throwAt, POSSIBLE, CRICKET, val, dname };
