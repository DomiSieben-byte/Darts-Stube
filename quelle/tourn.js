/* Turnier: Liga (jeder gegen jeden) oder K.O. */
function newTourn(format, teams, cfg, random = Math.random) {
  const list = teams.slice();
  for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
  const t = { id: Date.now().toString(36) + Math.floor(random() * 1e6), format, cfg, teams: list, rounds: [] };
  const match = (a, b) => ({ a, b, w: b === null ? a : null, legs: [0, 0] });
  if (format === 'league') {
    const ring = list.map((_, i) => i);
    if (ring.length % 2) ring.push(null);
    for (let r = 0; r < ring.length - 1; r++) {
      const round = [];
      for (let i = 0; i < ring.length / 2; i++) {
        const a = ring[i], b = ring[ring.length - 1 - i];
        if (a !== null && b !== null) round.push(match(a, b));
      }
      t.rounds.push(round);
      ring.splice(1, 0, ring.pop());
    }
  } else {
    let size = 2; while (size < list.length) size *= 2;
    const byes = size - list.length, round = [];
    let next = 0;
    for (let i = 0; i < size / 2; i++) round.push(i < byes ? match(next++, null) : match(next++, next++));
    t.rounds.push(round);
  }
  return t;
}
function recordResult(t, r, i, side, legs) {
  const m = t.rounds[r] && t.rounds[r][i];
  if (!m || m.w !== null) return;
  m.w = side === 0 ? m.a : m.b; m.legs = legs;
  if (t.format === 'ko' && r === t.rounds.length - 1 && t.rounds[r].length > 1 && t.rounds[r].every(x => x.w !== null)) {
    const w = t.rounds[r].map(x => x.w), round = [];
    for (let k = 0; k < w.length; k += 2) round.push({ a: w[k], b: w[k + 1], w: null, legs: [0, 0] });
    t.rounds.push(round);
  }
}
function standings(t) {
  const rows = t.teams.map((_, i) => ({ i, played: 0, wins: 0, lf: 0, la: 0 }));
  t.rounds.flat().forEach(m => {
    if (m.b === null || m.w === null) return;
    const a = rows[m.a], b = rows[m.b];
    a.played++; b.played++; rows[m.w].wins++;
    a.lf += m.legs[0]; a.la += m.legs[1]; b.lf += m.legs[1]; b.la += m.legs[0];
  });
  return rows.sort((x, y) => y.wins - x.wins || (y.lf - y.la) - (x.lf - x.la) || y.lf - x.lf);
}
/* Liste der Sieger-Indizes, leer solange das Turnier läuft */
function champions(t) {
  if (!t.rounds.flat().every(m => m.w !== null)) return [];
  if (t.format === 'ko') return [t.rounds[t.rounds.length - 1][0].w];
  const s = standings(t), top = s[0];
  return s.filter(x => x.wins === top.wins && x.lf - x.la === top.lf - top.la && x.lf === top.lf).map(x => x.i);
}
if (typeof module !== 'undefined') module.exports = { newTourn, recordResult, standings, champions };
