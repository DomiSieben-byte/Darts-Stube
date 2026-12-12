const E = require('./src/engine.js'), assert = require('assert');
const P = (t, m='darts') => E.parseSpeech(t, m);
const sum = t => P(t,'sum') && P(t,'sum').num;
for (const [t,n] of [['sechzig',60],['Hundertvierzig',140],['einhundertachtzig',180],['sechsundzwanzig',26],['one hundred and forty',140],['one hundred forty one',141],['45.',45],['no score',0]]) assert.strictEqual(sum(t),n,t);
const D = t => ((P(t)||{}).darts||[]).map(E.dname).join(' ');
for (const [t,r] of [['Triple zwanzig, zwanzig, eins','T20 20 1'],['T20 T19 D12','T20 T19 D12'],['Doppel 16','D16'],['Bullseye','D25'],['Bull','25'],['Double 25','D25'],['bull daneben','25 Daneben'],['double top',''],['dreimal 20 5 1','T20 5 1'],['Doppel-Bull','D25']]) assert.strictEqual(D(t),r,t);
const show = r => r && r.map(E.dname).join(' ');
for (const n of [170,167,100,61,40,50,32,81,121]) console.log(n, show(E.route(n)));
assert.strictEqual(E.route(169), null);
const cfg = (game, extra={}, teams=2, size=1) => ({ game, start:501, in:'straight', out:'double', legs:2, sets:1, seed:5, cricket:'standard',
  teams: Array.from({length:teams}, (_,i) => ({ name:'T'+i, members: Array.from({length:size},(_,j)=>({id:`p${i}${j}`,name:`P${i}${j}`,bot:5})) })), ...extra });
// Doppel-Reihenfolge
let c = cfg('x01',{},2,2), s = E.newState(c), order=[];
for (let i=0;i<5;i++){ order.push(s.teams[s.turn].members[s.teams[s.turn].mi].id); E.apply(s,{k:'s',v:60}); }
assert.deepStrictEqual(order, ['p00','p10','p01','p11','p00']);
assert.strictEqual(s.teams[0].score, 501-180);
// Bust
s = E.newState(cfg('x01',{start:40})); E.apply(s,{k:'d',n:20,m:3}); assert.strictEqual(s.teams[0].score,40); assert.strictEqual(s.turn,1); assert.strictEqual(s.stats.p00.darts,3);
// alle Spiele laufen mit Bots bis zum Ende
for (const g of ['x01','cricket','countup','shanghai','atc','bobs','checkout']) for (const cr of g==='cricket'?['standard','cutthroat','noscore']:['standard']) for (const size of [1,2]) {
  const c = cfg(g,{cricket:cr},2,size), s = E.newState(c), ev=[];
  while(!s.over && ev.length<5000){ const e=E.botDart(s); ev.push(e); E.apply(s,e); }
  assert(s.over, g+cr);
  assert.deepStrictEqual(E.replay(c,ev).winners, s.winners);
}
// Bot-Spielstärke
for (let lv=1; lv<=10; lv++) { let p=0,d=0; for (let k=0;k<60;k++){ const c=cfg('x01',{legs:1},1,1); c.teams[0].members[0].bot=lv; const s=E.newState(c); let g=0; while(!s.over&&g++<3000) E.apply(s,E.botDart(s)); p+=s.stats.p00.pts; d+=s.stats.p00.darts; } process.stdout.write(`L${lv}:${(p/d*3).toFixed(0)} `); }
console.log('\nOK');
for (const t of ['ich hab drei Bier getrunken','komm gleich zurück','mach mal weiter so','das war vor 20 Jahren','zwei drei']) assert.strictEqual(E.parseSpeech(t,'sum'),null,t);
assert.strictEqual(E.parseSpeech('gib mir mal zwei','darts'),null);
assert.strictEqual(E.parseSpeech('zurück','sum').cmd,'undo'); assert.strictEqual(E.parseSpeech('60 Punkte','sum').num,60);
console.log('Unterhaltung wird ignoriert: OK');
const T = require('./src/tourn.js');
for (let n = 3; n <= 16; n++) for (const f of ['league','ko']) {
  const t = T.newTourn(f, Array.from({length:n},(_,i)=>({name:'T'+i})), {});
  let guard = 0;
  while (!T.champions(t).length && guard++ < 500) { let done=false; t.rounds.forEach((r,ri)=>r.forEach((m,i)=>{ if(!done && m.w===null){ T.recordResult(t,ri,i,Math.random()<.5?0:1,[1,0]); done=true; } })); }
  const played = t.rounds.flat().filter(m=>m.b!==null).length;
  assert.strictEqual(played, f==='ko' ? n-1 : n*(n-1)/2, f+n);
  assert(T.champions(t).length >= 1);
}
console.log('Turnier OK');
