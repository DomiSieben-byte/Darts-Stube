const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
const uid = () => Math.random().toString(36).slice(2, 9);
const KEY = 'zum-doppel-v1';
const BOT_AVG = [15, 22, 30, 37, 45, 52, 60, 68, 80, 95];

let db = { players:[{ id:uid(), name:'Seven' }, { id:uid(), name:'Gast' }], matches:[], current:null,
  settings:{ caller:true, lang:'de-DE', voice:'', askDoubles:true, inputMode:'sum', mic:'tap' }, setup:null };
try { const raw = localStorage.getItem(KEY); if (raw) db = Object.assign(db, JSON.parse(raw)); } catch (e) {}
db.settings.mic = db.settings.mic || 'tap';
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) {} };

const setup = db.setup || { game:'x01', start:501, in:'straight', out:'double', legs:3, sets:1, cricket:'standard', doubles:false, sel:[] };
if (!setup.teams) setup.teams = [{ name:'', sel:[] }, { name:'', sel:[] }];
let activeTeam = 0;
let view = 'home', game = null, pad = { sum:'', m:1 }, modal = null, heard = '', notice = '', botTimer = null, statsPlayer = null, wake = null;

const applySettings = () => { Voice.enabled = db.settings.caller; Voice.lang = db.settings.lang; Voice.voiceName = db.settings.voice; };
applySettings();

/* ---------- Spielablauf ---------- */
const members = () => game.state.teams.flatMap(t => t.members);
const isBotTurn = () => game && !game.state.over && !!thrower(game.state).bot;
const inputMode = () => {
  const s = game.state, g = s.cfg.game;
  if (!['x01','countup'].includes(g)) return 'darts';
  return s.visit.darts.length ? 'darts' : db.settings.inputMode;
};
const persist = () => { db.current = { cfg:game.cfg, events:game.events, date:game.date }; save(); };

function openGame(cfg, events = [], date = Date.now()) {
  game = { cfg, events, date, state: replay(cfg, events) };
  view = 'game'; pad = { sum:'', m:1 }; modal = null;
  if (game.state.over) modal = { type:'result' }; heard = ''; notice = '';
  persist(); lockScreen(); render(); scheduleBot();
}

function push(ev) {
  const s = game.state, before = thrower(s), nDarts = s.visit.darts.length;
  const calls = apply(s, ev);
  game.events.push(ev);
  if (s.over) modal = { type:'result' };
  pad = { sum:'', m:1 }; notice = '';
  persist(); announce(calls, ev, before, nDarts);
  render(); scheduleBot();
}

function announce(calls, ev, before) {
  const s = game.state;
  if (!calls.length) return;
  for (const c of calls) {
    if (c.type === 'bust') Voice.say('Bust. No score.');
    else if (c.type === 'visit') {
      if (c.game === 'x01' || c.game === 'countup') Voice.say(c.pts === 180 ? 'One hundred and eighty!' : c.pts ? String(c.pts) : 'No score', { big: c.pts >= 140 });
      else if (c.game === 'cricket') { if (c.pts) Voice.say(`${c.pts} points`); }
      else if (c.game === 'checkout') Voice.say(c.pts ? 'Checkout!' : 'No checkout');
      else if (c.game === 'atc') Voice.say(c.pts ? `${c.pts} hit${c.pts > 1 ? 's' : ''}` : 'No score');
      else Voice.say(c.pts > 0 ? String(c.pts) : c.pts < 0 ? `minus ${-c.pts}` : 'No score');
    } else if (c.type === 'leg') Voice.say(`Game shot, and the leg, ${s.teams[c.team].name}!`, { big:true });
    else if (c.type === 'set') Voice.say(`Game shot, and the set, ${s.teams[c.team].name}!`, { big:true });
    else if (c.type === 'match') Voice.say(c.team < 0 ? "Game over. It's a draw." : s.cfg.game === 'x01' || s.cfg.game === 'cricket' ? `Game shot, and the match, ${s.teams[c.team].name}!` : `The winner is ${s.teams[c.team].name}!`, { big:true });
  }
  if (!s.over) {
    const t = s.teams[s.turn], p = thrower(s);
    if (s.cfg.game === 'x01' && t.score <= 170 && route(t.score, 3, s.cfg.out)) Voice.say(`${p.name}, you require ${t.score}`);
    else if (s.cfg.game === 'checkout') Voice.say(`${p.name}, check out ${t.co}`);
  }
}

function scheduleBot() {
  clearTimeout(botTimer);
  if (view !== 'game' || !isBotTurn() || modal) return;
  botTimer = setTimeout(() => push(botDart(game.state)), game.state.visit.darts.length ? 750 : 1800);
}

function undo() {
  if (!game.events.length) return;
  clearTimeout(botTimer); Voice.hush();
  // Würfe des Computers mit zurücknehmen, sonst wirft er sofort wieder
  do game.events.pop(); while (game.events.length && replayBot());
  game.state = replay(game.cfg, game.events);
  modal = null; pad = { sum:'', m:1 }; persist(); render(); scheduleBot();
}
function replayBot() { const s = replay(game.cfg, game.events); return !s.over && !!thrower(s).bot; }

function enterSum(v) {
  const s = game.state, t = s.teams[s.turn], c = s.cfg;
  if (s.over || isBotTurn()) return;
  if (!Number.isInteger(v) || v < 0 || v > 180 || !POSSIBLE.has(v)) { notice = `${v} kann man mit drei Darts nicht werfen.`; return render(); }
  const ev = { k:'s', v };
  if (c.game === 'x01' && c.out !== 'straight') {
    const rest = t.score - v, finish = rest === 0 && route(t.score, 3, c.out);
    const minDarts = finish ? finish.length : 0;
    const onDouble = t.score <= 170 && route(t.score, 3, c.out) && rest >= 0 && rest <= 50;
    if (finish || (db.settings.askDoubles && onDouble)) {
      modal = { type:'finish', ev, finish:!!finish, minDarts, darts: finish ? null : 3, dbl: db.settings.askDoubles ? null : 1 };
      return render();
    }
  }
  push(ev);
}
function answerFinish(field, n) {
  modal[field] = n;
  const m = modal, needD = m.finish && m.darts === null, needB = db.settings.askDoubles && m.dbl === null;
  if (!needD && !needB) { modal = null; push({ ...m.ev, darts: m.darts || 3, dbl: m.dbl || 0 }); } else render();
}

function enterDart(n, m) {
  if (game.state.over || isBotTurn() || modal) return;
  push({ k:'d', n, m });
}

/* ---------- Sprache ---------- */
let micTimer = null;
const armMic = () => { clearTimeout(micTimer); if (db.settings.mic === 'tap' && Voice.isListening()) micTimer = setTimeout(() => { Voice.stop(); render(); }, 15000); };
const turnKey = () => game ? game.state.legIndex + ':' + game.state.visitNo + ':' + game.state.over : '';
Voice.on.text = text => {
  if (db.settings.mic === 'tap' && !Voice.isListening()) return;
  const before = turnKey();
  hear(text);
  // Ein Tipp = eine Aufnahme: danach ist das Mikro wieder zu
  if (db.settings.mic === 'tap' && view === 'game' && !modal && turnKey() !== before) { clearTimeout(micTimer); Voice.stop(); render(); }
  else armMic();
};
const hear = text => {
  if (view !== 'game' || !text) return;
  heard = text;
  if (modal) {
    if (modal.type === 'finish') {
      if (/zurück|undo|abbrechen/i.test(text)) { modal = null; return render(); }
      const p = parseSpeech(text, 'sum');
      if (p && p.num >= 0 && p.num <= 3) {
        const field = modal.finish && modal.darts === null ? 'darts' : 'dbl';
        if (field === 'dbl' || p.num >= Math.max(1, modal.minDarts)) return answerFinish(field, p.num);
      }
    }
    return render();
  }
  const mode = game.state.visit.darts.length || !['x01','countup'].includes(game.cfg.game) ? 'darts' : db.settings.inputMode;
  const p = parseSpeech(text, mode);
  if (p && p.cmd === 'undo') return undo();
  if (game.state.over || isBotTurn()) return render();
  if (!p) { notice = db.settings.mic === 'tap' ? 'Nicht verstanden. Sag nur die Zahl oder tippe sie ein.' : ''; return render(); }
  if (p.cmd === 'next') return push(mode === 'sum' ? { k:'s', v:0 } : { k:'e' });
  if (p.cmd === 'bust') { if (mode === 'sum' && game.cfg.game === 'x01') push({ k:'s', v:0, bust:true }); return render(); }
  if (mode === 'sum') return enterSum(p.num);
  const vn = game.state.visitNo, li = game.state.legIndex;
  for (const d of p.darts) { // nie über die eigene Aufnahme hinaus eintragen
    if (game.state.over || game.state.visitNo !== vn || game.state.legIndex !== li) break;
    enterDart(d.n, d.m);
  }
};
Voice.on.partial = t => { if (view === 'game' && t) { heard = t; const el = $('#heard'); if (el) el.textContent = '„' + t + '“'; } };
Voice.on.state = on => { if (on) armMic(); const b = $('#mic'); if (b) { b.classList.toggle('live', on); b.setAttribute('aria-pressed', on); b.querySelector('span').textContent = micLabel(on); } };
Voice.on.error = msg => { if (msg) { notice = msg; render(); } };

async function lockScreen() { try { wake = await navigator.wakeLock.request('screen'); } catch (e) {} }
document.addEventListener('visibilitychange', () => { if (!document.hidden && view === 'game') lockScreen(); });

/* ---------- Ansichten ---------- */
const micLabel = on => on ? 'Ich höre zu' : db.settings.mic === 'tap' ? 'Antippen und ansagen' : 'Mikro an';
const seg = (act, current, options) => `<div class="seg">${options.map(([v, l]) => `<button data-a="${act}" data-v="${v}" aria-pressed="${String(v) === String(current)}">${l}</button>`).join('')}</div>`;

const known = x => x.bot || db.players.some(p => p.id === x.id);
const nameOf = x => x.bot ? `Computer Stufe ${x.bot}` : db.players.find(p => p.id === x.id).name;
const teamsReady = () => setup.teams.every(t => t.sel.length === 2);
function addThrower(x) {
  if (!setup.doubles) { if (setup.sel.length < 8) setup.sel.push(x); return; }
  if (setup.teams[activeTeam].sel.length >= 2) activeTeam = setup.teams.findIndex(t => t.sel.length < 2);
  if (activeTeam < 0) { activeTeam = 0; return; }
  setup.teams[activeTeam].sel.push(x);
  const next = setup.teams.findIndex(t => t.sel.length < 2);
  if (setup.teams[activeTeam].sel.length === 2 && next >= 0) activeTeam = next;
}
function teamEditor() {
  return `<div class="teams">${setup.teams.map((t, i) => `<div class="team ${i === activeTeam ? 'active' : ''}" data-a="team" data-v="${i}">
    <input data-team="${i}" maxlength="18" value="${esc(t.name)}" placeholder="Teamname ${i + 1}" aria-label="Name für Team ${i + 1}">
    <div class="chips">${[0, 1].map(j => t.sel[j] ? `<button data-a="unteam" data-v="${i}-${j}" aria-label="${esc(nameOf(t.sel[j]))} entfernen">${esc(nameOf(t.sel[j]))} ✕</button>` : `<button class="free" data-a="team" data-v="${i}">freier Platz</button>`).join('')}</div>
    </div>`).join('')}</div>
    <div class="row">${setup.teams.length < 4 ? '<button class="btn" data-a="team-add">Team hinzufügen</button>' : ''}${setup.teams.length > 2 ? '<button class="link" data-a="team-del">Letztes Team entfernen</button>' : ''}</div>`;
}

const HELP = {
  x01: ['Jeder startet mit der gewählten Punktzahl und wirft sich genau auf 0 herunter.',
    'Double Out: Der letzte Dart muss ein Doppel sein (Bull zählt). Straight: jedes Feld. Master: Doppel oder Triple.',
    'Double In oder Master In: Punkte zählen erst ab dem ersten passenden Treffer.',
    'Überworfen (Bust): Wer unter 0 kommt oder nicht mehr ausmachen kann, verliert die ganze Aufnahme.'],
  cricket: ['Es zählen nur 15 bis 20 und Bull. Drei Treffer schließen eine Zahl (Double zählt 2, Triple 3, Bull 2).',
    'Standard: Weitere Treffer auf deine geschlossene Zahl bringen dir Punkte, solange ein Gegner sie noch offen hat. Gewonnen hat, wer alles geschlossen hat und mindestens gleich viele Punkte hat.',
    'Cut Throat: Die Punkte bekommen die Gegner, die die Zahl noch offen haben. Wenig Punkte sind gut.',
    'Ohne Punkte: Wer zuerst alles geschlossen hat, gewinnt.'],
  countup: ['Acht Runden lang so viele Punkte wie möglich sammeln.', 'Die höchste Summe gewinnt. Gut zum Aufwärmen und Messen.'],
  shanghai: ['Sieben Runden. In Runde 1 zählt nur die 1, in Runde 2 nur die 2 und so weiter bis zur 7.',
    'Single, Double und Triple der Zahl in einer Aufnahme (ein „Shanghai“) gewinnt sofort.', 'Sonst gewinnt die höchste Punktzahl.'],
  atc: ['Triff der Reihe nach 1, 2, 3 bis 20 und zum Schluss Bull.', 'Jeder Ring der Zahl zählt. Wer zuerst durch ist, gewinnt.'],
  bobs: ['Doppeltraining. Du startest mit 27 Punkten und wirfst jede Runde drei Darts auf ein Doppel: D1, D2 bis D20, dann Bull.',
    'Jeder Treffer bringt den Wert des Doppels (D5 = 10). Triffst du gar nicht, wird der Wert einmal abgezogen.',
    'Bei 0 oder weniger bist du raus. Die meisten Punkte gewinnen.'],
  checkout: ['Finish-Training. Jede Runde gibt es eine Zahl zwischen 41 und 100, für alle dieselbe.',
    'Du hast drei Darts, um sie mit einem Doppel auf 0 zu bringen. Jedes geschaffte Finish ist ein Punkt.', 'Nach zehn Runden gewinnt, wer die meisten hat.'],
};
const helpList = g => `<ul class="help">${HELP[g].map(t => `<li>${t}</li>`).join('')}</ul>`;
let showHelp = false;

function home() {
  const c = setup, g = c.game;
  const sel = c.sel.filter(known);
  c.sel = sel;
  c.teams.forEach(t => t.sel = t.sel.filter(known));
  const chosen = c.doubles ? c.teams.flatMap(t => t.sel) : sel;
  const ready = c.doubles ? teamsReady() : sel.length > 0;
  return `<header class="sign"><h1>Darts Stube</h1><p>Steeldarts für Amateure</p></header>
  <main class="home">
  ${db.current ? `<div class="resume"><button class="btn big" data-a="resume">Laufendes Spiel fortsetzen</button><button class="link" data-a="discard">Verwerfen</button></div>` : ''}
  <section class="board">
    <div class="headrow"><h2>Was wird gespielt?</h2><button class="q" data-a="help" aria-expanded="${showHelp}" aria-label="Erklärung zu ${GAMES[g]}">?</button></div>
    <div class="games">${Object.entries(GAMES).map(([k, l]) => `<button data-a="game" data-v="${k}" aria-pressed="${k === g}">${l}</button>`).join('')}</div>
    ${showHelp ? `<div class="helpbox"><h3>So geht ${GAMES[g]}</h3>${helpList(g)}</div>` : ''}
    ${g === 'x01' ? `<label>Punkte</label>${seg('start', c.start, [[101,101],[301,301],[501,501],[701,701],[1001,1001]])}
      <label>Start</label>${seg('in', c.in, [['straight','Straight In'],['double','Double In'],['master','Master In']])}
      <label>Ende</label>${seg('out', c.out, [['straight','Straight Out'],['double','Double Out'],['master','Master Out']])}` : ''}
    ${g === 'cricket' ? `<label>Variante</label>${seg('cricket', c.cricket, [['standard','Standard'],['cutthroat','Cut Throat'],['noscore','Ohne Punkte']])}` : ''}
    ${['x01','cricket','atc'].includes(g) ? `<label>Legs zum Sieg (je Satz)</label>${seg('legs', c.legs, [1,2,3,5,7].map(n => [n,n]))}
      <label>Sätze zum Sieg</label>${seg('sets', c.sets, [1,2,3,5].map(n => [n,n]))}` : ''}
  </section>
  <section class="board">
    <h2>Wer wirft?</h2>
    ${seg('doubles', c.doubles, [[false,'Jeder für sich'],[true,'Doppel (Teams)']])}
    ${c.doubles ? teamEditor() : ''}
    <label>${c.doubles ? 'Spieler antippen, er kommt ins markierte Team' : 'Spieler in Wurfreihenfolge antippen'}</label>
    <div class="chips">${db.players.map(p => `<button data-a="pick" data-v="${p.id}" aria-pressed="${chosen.some(x => x.id === p.id)}">${esc(p.name)}</button>`).join('')}</div>
    <form class="row" data-f="player"><input name="name" maxlength="14" placeholder="Neuer Name" aria-label="Neuer Spielername"><button class="btn">Anlegen</button></form>
    <label>Computergegner dazusetzen (Zahl = Stufe, Ø = ungefährer Average)</label>
    <div class="chips bots">${BOT_AVG.map((a, i) => `<button data-a="bot" data-v="${i + 1}">${i + 1}<small>Ø ${a}</small></button>`).join('')}</div>
    ${!c.doubles && sel.length ? `<ol class="lineup">${sel.map((x, i) => `<li><b>${i + 1}.</b><span>${esc(nameOf(x))}</span>
      <button data-a="up" data-v="${i}" aria-label="Nach oben" ${i ? '' : 'disabled'}>▲</button><button data-a="drop" data-v="${i}" aria-label="Entfernen">✕</button></li>`).join('')}</ol>` : ''}
    ${c.doubles && !ready ? '<p class="hint">Jedes Team braucht zwei Werfer.</p>' : ''}
  </section>
  <button class="btn big go" data-a="start-game" ${ready ? '' : 'disabled'}>Game on</button>
  <nav class="row"><button class="btn wood" data-a="view" data-v="stats">Statistiken</button><button class="btn wood" data-a="view" data-v="settings">Einstellungen</button></nav>
  </main>`;
}

function startGame() {
  const toMember = x => x.bot ? { id:'bot' + x.bot + '-' + x.id, name:'Computer ' + x.bot, bot:x.bot } : { ...db.players.find(p => p.id === x.id) };
  const teams = setup.doubles
    ? setup.teams.map((t, i) => ({ name: t.name.trim() || 'Team ' + (i + 1), members: t.sel.map(toMember) }))
    : setup.sel.map(toMember).map(m => ({ name:m.name, members:[m] }));
  const legged = ['x01','cricket','atc'].includes(setup.game);
  const cfg = { game:setup.game, start:setup.start, in:setup.in, out:setup.out, cricket:setup.cricket, legs: legged ? setup.legs : 1, sets: legged ? setup.sets : 1, seed: Math.floor(Math.random() * 1e6), teams };
  db.setup = setup;
  openGame(cfg);
  const p = thrower(game.state);
  Voice.hush(); Voice.say(`Game on! ${p.name} to throw first.`);
}

const avg3 = st => st.darts ? (st.pts / st.darts * 3).toFixed(1) : '–';
const mpr = st => st.darts ? (st.marks / st.darts * 3).toFixed(2) : '–';
function liveAvg(c, m) {
  const st = game.state.stats[m.id];
  if (c.game === 'x01' || c.game === 'countup') return 'Ø ' + avg3(st);
  if (c.game === 'cricket') return 'MPR ' + mpr(st);
  return st.darts + ' Darts';
}
const scoreText = (c, t) => c.game === 'atc' ? (t.target >= 21 ? '✓' : t.target === 20 ? 'Bull' : t.target + 1) : t.score;

function scoreboard() {
  const s = game.state, c = s.cfg;
  return `<div class="slate n${Math.min(s.teams.length, 5)}">${s.teams.map((t, i) => {
    const active = i === s.turn && !s.over;
    return `<article class="${active ? 'active' : ''} ${t.out ? 'gone' : ''}">
      <h3>${esc(t.name)}</h3>
      ${t.members.length > 1 ? `<p class="who">${active ? 'am Wurf: <b>' + esc(t.members[t.mi].name) + '</b>' : '&nbsp;'}</p>` : ''}
      <div class="score" aria-label="Stand ${t.score}">${scoreText(c, t)}</div>
      ${c.legs > 1 || c.sets > 1 ? `<p class="legs">${c.sets > 1 ? `Sätze ${t.sets}, ` : ''}Legs ${t.legs}</p>` : ''}
      <ul class="avgs">${t.members.map((m, j) => `<li class="${active && j === t.mi && t.members.length > 1 ? 'on' : ''}">${t.members.length > 1 ? `<span>${esc(m.name)}</span>` : ''}<span>${liveAvg(c, m)}</span></li>`).join('')}</ul>
      ${c.game === 'cricket' ? '' : `<ol class="tally">${t.log.slice(-4).map(l => `<li><span>${l.bust ? 'Bust' : l.pts}</span><s>${c.game === 'atc' ? '' : l.score}</s></li>`).join('')}</ol>`}
    </article>`;
  }).join('')}</div>
  ${c.game === 'cricket' ? `<table class="slate cricket"><tbody>${CRICKET.map(n => `<tr><th>${n === 25 ? 'Bull' : n}</th>${s.teams.map(t => `<td aria-label="${t.marks[n]} Marks">${['', '/', 'X', 'Ⓧ'][t.marks[n]]}</td>`).join('')}</tr>`).join('')}</tbody><tfoot><tr><th></th>${s.teams.map(t => `<td>${esc(t.name)}</td>`).join('')}</tr></tfoot></table>` : ''}`;
}

function hint() {
  const s = game.state, c = s.cfg, t = s.teams[s.turn], left = 3 - s.visit.darts.length;
  if (s.over) return '';
  const way = (rem, out) => { const r = route(rem, left, out); return r ? r.map(d => `<b>${dname(d)}</b>`).join(' ') : ''; };
  if (c.game === 'x01') {
    if (!t.opened) return c.in === 'double' ? 'Erst ein Doppel zum Eröffnen' : 'Erst ein Doppel oder Triple zum Eröffnen';
    const w = way(t.score, c.out); return w ? `Checkout ${t.score}: ${w}` : '';
  }
  if (c.game === 'checkout') return `Rest ${s.visit.rem}: ${way(s.visit.rem, 'double') || 'nicht mehr zu schaffen'}`;
  if (c.game === 'shanghai') return `Runde ${s.round} von ${c.rounds || 7}: Ziel ist die <b>${s.round}</b>`;
  if (c.game === 'bobs') return `Runde ${s.round} von 21: Ziel ist <b>${s.round <= 20 ? 'D' + s.round : 'Bull'}</b>`;
  if (c.game === 'countup') return `Runde ${s.round} von ${c.rounds || 8}`;
  if (c.game === 'atc') return `Nächstes Ziel: <b>${t.target < 20 ? t.target + 1 : 'Bull'}</b>`;
  return '';
}

function keypad() {
  const s = game.state, mode = inputMode();
  if (isBotTurn()) return `<div class="keys botwait"><p>${esc(thrower(s).name)} wirft …</p><button class="btn wood" data-a="undo">Zurücknehmen</button></div>`;
  const canSwitch = ['x01','countup'].includes(s.cfg.game) && !s.visit.darts.length;
  const sw = canSwitch ? seg('mode', mode, [['sum','Summe'],['darts','Einzeldarts']]) : '';
  if (mode === 'sum') return `<div class="keys">${sw}
    <output class="display" aria-live="polite">${pad.sum || '&nbsp;'}</output>
    <div class="quick">${[26,41,45,60,81,85,100,140].map(n => `<button data-a="quick" data-v="${n}">${n}</button>`).join('')}</div>
    <div class="numpad">${[1,2,3,4,5,6,7,8,9].map(n => `<button data-a="digit" data-v="${n}">${n}</button>`).join('')}
      <button class="alt" data-a="undo">Zurück</button><button data-a="digit" data-v="0">0</button><button class="ok" data-a="enter">${pad.sum === '' ? 'No Score' : 'OK'}</button></div>
    </div>`;
  const slots = [0,1,2].map(i => `<span class="${s.visit.darts[i] ? 'full' : ''}">${s.visit.darts[i] ? dname(s.visit.darts[i]) : ''}</span>`).join('');
  const nums = s.cfg.game === 'cricket' ? [15,16,17,18,19,20] : Array.from({ length:20 }, (_, i) => i + 1);
  return `<div class="keys">${sw}
    <div class="slots">${slots}</div>
    ${seg('mult', pad.m, [[1,'Single'],[2,'Double'],[3,'Triple']])}
    <div class="grid ${s.cfg.game === 'cricket' ? 'six' : ''}">${nums.map(n => `<button data-a="num" data-v="${n}">${pad.m === 2 ? 'D' : pad.m === 3 ? 'T' : ''}${n}</button>`).join('')}</div>
    <div class="row4"><button data-a="bull" data-v="1">25</button><button data-a="bull" data-v="2">Bull</button><button data-a="num" data-v="0">Daneben</button><button class="alt" data-a="undo">Zurück</button></div>
    <button class="ok wide" data-a="next">Aufnahme beenden</button></div>`;
}

function finishModal() {
  const m = modal;
  return `<div class="shade"><div class="modal board" role="dialog" aria-modal="true">
    ${m.finish ? `<h2>Game shot!</h2><p>Mit wie vielen Darts?</p><div class="seg">${[1,2,3].map(n => `<button data-a="ans" data-f="darts" data-v="${n}" aria-pressed="${m.darts === n}" ${n < m.minDarts ? 'disabled' : ''}>${n}</button>`).join('')}</div>` : ''}
    ${db.settings.askDoubles ? `<p>Wie viele Darts gingen aufs ${game.cfg.out === 'master' ? 'Finish' : 'Doppel'}?</p><div class="seg">${(m.finish ? [1,2,3] : [0,1,2,3]).map(n => `<button data-a="ans" data-f="dbl" data-v="${n}" aria-pressed="${m.dbl === n}">${n}</button>`).join('')}</div>` : ''}
    <button class="link" data-a="cancel">Abbrechen</button></div></div>`;
}

function matchStats() {
  const s = game.state, c = s.cfg, ms = members();
  const q = (h, d) => d ? (h / d * 3).toFixed(1) : '–';
  const rows = c.game === 'x01' ? [['Average', avg3], ['First 9', t => q(t.f9p, t.f9d)], ['Höchste Aufnahme', t => t.high], ['60+', t => t.c60], ['100+', t => t.c100], ['140+', t => t.c140], ['180', t => t.c180],
      ['Checkout-Quote', t => t.coAtt ? Math.round(t.coHit / t.coAtt * 100) + '%' : '–'], ['Aufs Doppel', t => t.coAtt ? t.coHit + ' von ' + t.coAtt : '–'], ['Höchstes Finish', t => t.highFin || '–'], ...(s.teams.some(t => t.members.length > 1) ? [] : [['Kürzestes Leg', t => t.bestLeg || '–']]), ['Darts', t => t.darts]]
    : c.game === 'cricket' ? [['Marks pro Runde', mpr], ['Marks', t => t.marks], ['Darts', t => t.darts]]
    : c.game === 'countup' ? [['Average', avg3], ['Höchste Aufnahme', t => t.high], ['180', t => t.c180], ['Darts', t => t.darts]]
    : c.game === 'checkout' ? [['Geschafft', t => t.coHit], ['Höchstes Finish', t => t.highFin || '–'], ['Darts', t => t.darts]]
    : [['Darts', t => t.darts]];
  const teamRow = s.teams.some(t => t.members.length > 1) && ['x01','cricket','countup'].includes(c.game)
    ? `<p class="teamavg">${s.teams.map(t => { const sum = k => t.members.reduce((x, m) => x + s.stats[m.id][k], 0);
        return `<span>${esc(t.name)}: <b>${c.game === 'cricket' ? q(sum('marks'), sum('darts')) + ' MPR' : 'Ø ' + q(sum('pts'), sum('darts'))}</b></span>`; }).join('')}</p>` : '';
  return `${teamRow}<div class="scroll"><table><thead><tr><th></th>${ms.map(m => `<th>${esc(m.name)}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(([label, f]) => `<tr><th>${label}</th>${ms.map(m => `<td>${f(s.stats[m.id])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

const winnerText = () => { const s = game.state; return s.winners.length === 1 ? esc(s.teams[s.winners[0]].name) + ' gewinnt' : 'Unentschieden'; };
function resultPanel() {
  return `<section class="board result"><h2>${winnerText()}</h2>
    <button class="btn big" data-a="show-result">Spielstatistik</button>
    <button class="btn wood" data-a="save-match">Schließen</button></section>`;
}
function resultModal() {
  return `<div class="shade"><div class="modal board result wide" role="dialog" aria-modal="true" aria-label="Spielstatistik">
    <h2>${winnerText()}</h2>${matchStats()}
    <button class="btn big" data-a="save-match">Schließen</button>
    <div class="row"><button class="btn wood" data-a="rematch">Revanche</button><button class="btn wood" data-a="all-stats">Alle Statistiken</button></div>
    <button class="link" data-a="undo">Letzten Wurf korrigieren</button></div></div>`;
}

function helpModal() {
  const g = game.cfg.game;
  return `<div class="shade"><div class="modal board wide" role="dialog" aria-modal="true"><h2>So geht ${GAMES[g]}</h2>${helpList(g)}<button class="btn big" data-a="close-help">Weiterspielen</button></div></div>`;
}
function gameView() {
  const s = game.state, c = s.cfg;
  return `<header class="bar"><button data-a="leave">Menü</button>
    <h2>${GAMES[c.game]}${c.game === 'x01' ? ' ' + c.start : ''}${c.legs > 1 || c.sets > 1 ? `, ${c.sets > 1 ? 'Satz ' + s.setNo + ', ' : ''}Leg ${s.legNo}` : ''}</h2>
    <button class="q" data-a="game-help" aria-label="Regeln erklären">?</button>
    <button data-a="caller" aria-pressed="${db.settings.caller}">Caller ${db.settings.caller ? 'an' : 'aus'}</button></header>
  <main class="game"><div class="left">${scoreboard()}<p class="hintline">${hint()}</p></div>
  <div class="right">${s.over ? resultPanel() : `<div class="voice"><button id="mic" class="${Voice.isListening() ? 'live' : ''}" data-a="mic" aria-pressed="${Voice.isListening()}"><i></i><span>${micLabel(Voice.isListening())}</span></button><p id="heard">${heard ? '„' + esc(heard) + '“' : ''}</p></div>
    ${notice ? `<p class="notice" role="alert">${esc(notice)}</p>` : ''}${keypad()}`}</div></main>
  ${modal ? (modal.type === 'result' ? resultModal() : modal.type === 'help' ? helpModal() : finishModal()) : ''}`;
}

function saveMatch() {
  const s = game.state;
  const winners = s.winners.length === 1 ? s.teams[s.winners[0]].members.map(m => m.id) : [];
  db.matches.push({ date:game.date, game:s.cfg.game, start:s.cfg.start, doubles:s.teams.some(t => t.members.length > 1), winners,
    players: members().filter(m => !m.bot).map(m => ({ id:m.id, s:s.stats[m.id] })), names: s.teams.map(t => t.name) });
  db.current = null; save();
}

/* ---------- Statistik ---------- */
function totals(id) {
  const t = emptyStat(); let games = 0, wins = 0; const avgs = [], best = {};
  for (const m of db.matches) {
    const p = m.players.find(x => x.id === id); if (!p) continue;
    games++; if (m.winners.includes(id)) wins++;
    const s = p.s;
    for (const k in s.hits) t.hits[k] = (t.hits[k] || 0) + s.hits[k];
    if (m.game === 'x01') {
      for (const k of ['pts','darts','f9p','f9d','c60','c100','c140','c180','coAtt','coHit']) t[k] += s[k];
      t.high = Math.max(t.high, s.high); t.highFin = Math.max(t.highFin, s.highFin);
      if (s.bestLeg && (!best[m.start] || s.bestLeg < best[m.start])) best[m.start] = s.bestLeg;
      if (s.darts) avgs.push(s.pts / s.darts * 3);
    } else if (m.game === 'cricket') { t.marks += s.marks; t.cd = (t.cd || 0) + s.darts; }
    else { const score = m.game === 'checkout' ? s.coHit : m.game === 'countup' ? s.pts : null; if (score !== null) best[m.game] = Math.max(best[m.game] || 0, score); }
  }
  return { t, games, wins, avgs, best };
}

function chart(values) {
  if (values.length < 2) return '<p class="hint">Ab zwei X01-Spielen siehst du hier deinen Verlauf.</p>';
  const v = values.slice(-30), min = Math.min(...v) - 3, max = Math.max(...v) + 3;
  const pts = v.map((y, i) => [30 + i * 280 / (v.length - 1), 100 - (y - min) / (max - min) * 90]);
  return `<svg viewBox="0 0 320 110" role="img" aria-label="Average der letzten ${v.length} Spiele"><text x="0" y="14">${Math.round(max)}</text><text x="0" y="102">${Math.round(min)}</text>
    <polyline points="${pts.map(p => p.join(',')).join(' ')}"/>${pts.map((p, i) => `<circle cx="${p[0]}" cy="${p[1]}" r="3"><title>${v[i].toFixed(1)}</title></circle>`).join('')}</svg>`;
}

function heatmap(hits) {
  const max = Math.max(1, ...Object.values(hits)), total = Object.values(hits).reduce((a, b) => a + b, 0);
  if (!total) return '<p class="hint">Das Trefferbild füllt sich, sobald du Einzeldarts einträgst.</p>';
  const P = (r, a) => { const x = a * Math.PI / 180; return `${(Math.sin(x) * r).toFixed(1)} ${(-Math.cos(x) * r).toFixed(1)}`; };
  const ring = (i, r1, r2, key) => { const a = i * 18 - 9, b = a + 18, n = hits[key] || 0;
    return `<path d="M${P(r2, a)}A${r2} ${r2} 0 0 1 ${P(r2, b)}L${P(r1, b)}A${r1} ${r1} 0 0 0 ${P(r1, a)}Z" style="fill-opacity:${n ? .2 + .8 * n / max : .04}"><title>${key}: ${n}</title></path>`; };
  const order = [20,1,18,4,13,6,10,15,2,17,3,19,7,16,8,11,14,9,12,5];
  const top = Object.entries(hits).sort((a, b) => b[1] - a[1]).slice(0, 5);
  return `<svg class="heat" viewBox="-120 -120 240 240" role="img" aria-label="Trefferbild">${order.map((n, i) =>
    ring(i, 16, 56, String(n)) + ring(i, 57, 68, 'T' + n) + ring(i, 69, 88, String(n)) + ring(i, 89, 100, 'D' + n) + `<text x="${P(111, i * 18).split(' ')[0]}" y="${+P(111, i * 18).split(' ')[1] + 4}">${n}</text>`).join('')}
    <circle r="15" style="fill-opacity:${.04 + .96 * (hits['25'] || 0) / max}"/><circle r="7" style="fill-opacity:${.04 + .96 * (hits['Bull'] || 0) / max}"/></svg>
    <p class="hint">Am häufigsten: ${top.map(([k, n]) => `${k} (${Math.round(n / total * 100)}%)`).join(', ')}</p>`;
}

function statsView() {
  if (!db.players.some(p => p.id === statsPlayer)) statsPlayer = db.players[0] && db.players[0].id;
  const head = `<header class="bar"><button data-a="view" data-v="home">Menü</button><h2>Statistiken</h2><span></span></header>`;
  if (!statsPlayer) return head + '<main class="page"><p class="hint">Lege zuerst im Menü einen Spieler an.</p></main>';
  const { t, games, wins, avgs, best } = totals(statsPlayer);
  const tile = (l, v) => `<div><strong>${v}</strong><span>${l}</span></div>`;
  const recent = db.matches.filter(m => m.players.some(p => p.id === statsPlayer)).slice(-10).reverse();
  return `${head}<main class="page">
    <div class="chips">${db.players.map(p => `<button data-a="stat-player" data-v="${p.id}" aria-pressed="${p.id === statsPlayer}">${esc(p.name)}</button>`).join('')}</div>
    <section class="board tiles">${tile('Spiele', games)}${tile('Siege', games ? Math.round(wins / games * 100) + '%' : '–')}${tile('3-Dart-Average', avg3(t))}${tile('First 9', t.f9d ? (t.f9p / t.f9d * 3).toFixed(1) : '–')}
      ${tile('Checkout-Quote', t.coAtt ? Math.round(t.coHit / t.coAtt * 100) + '%' : '–')}${tile('Höchstes Finish', t.highFin || '–')}${tile('Höchste Aufnahme', t.high || '–')}${tile('Cricket MPR', t.cd ? (t.marks / t.cd * 3).toFixed(2) : '–')}
      ${tile('60+', t.c60)}${tile('100+', t.c100)}${tile('140+', t.c140)}${tile('180', t.c180)}</section>
    <section class="board"><h2>Average im Verlauf</h2>${chart(avgs)}</section>
    <section class="board"><h2>Trefferbild</h2>${heatmap(t.hits)}</section>
    <section class="board"><h2>Bestleistungen</h2>${Object.keys(best).length ? `<ul class="list">${Object.entries(best).map(([k, v]) => `<li><span>${GAMES[k] || 'Kürzestes Leg ' + k}</span><b>${v}${GAMES[k] ? '' : ' Darts'}</b></li>`).join('')}</ul>` : '<p class="hint">Noch keine. Ran an die Scheibe.</p>'}</section>
    <section class="board"><h2>Letzte Spiele</h2>${recent.length ? `<ul class="list">${recent.map(m => `<li><span>${new Date(m.date).toLocaleDateString('de-DE')} ${GAMES[m.game]}${m.game === 'x01' ? ' ' + m.start : ''}, ${esc(m.names.join(' gegen '))}</span><b>${m.winners.includes(statsPlayer) ? 'Sieg' : m.players.length && m.names.length > 1 ? 'Niederlage' : ''}</b></li>`).join('')}</ul>` : '<p class="hint">Noch keine gespeicherten Spiele.</p>'}</section>
  </main>`;
}

function settingsView() {
  const st = db.settings;
  return `<header class="bar"><button data-a="view" data-v="home">Menü</button><h2>Einstellungen</h2><span></span></header><main class="page">
    <section class="board"><h2>Caller</h2>${seg('set-caller', st.caller, [[true,'An'],[false,'Aus']])}
      <label for="voice">Stimme</label><select id="voice"><option value="">Automatisch (britisch)</option>${Voice.voices().map(v => `<option ${v.name === st.voice ? 'selected' : ''} value="${esc(v.name)}">${esc(v.name)} (${v.lang})</option>`).join('')}</select>
      <button class="btn" data-a="test-voice">Probehören</button></section>
    <section class="board"><h2>Mikrofon</h2><label>Zuhören</label>${seg('set-mic', st.mic, [['tap','Antippen pro Aufnahme'],['cont','Durchgehend']])}<label>Ich diktiere auf</label>${seg('lang', st.lang, [['de-DE','Deutsch'],['en-GB','Englisch']])}
      <p class="hint">Summe: „sechzig“. Einzeldarts: „Triple 20, 20, Doppel 16“. Außerdem: „daneben“, „Bull“, „Bullseye“, „weiter“, „überworfen“, „zurück“.</p></section>
    <section class="board"><h2>Zählen</h2><label>Nach Darts aufs Doppel fragen (für die Checkout-Quote)</label>${seg('set-ask', st.askDoubles, [[true,'Ja'],[false,'Nein']])}</section>
    <section class="board"><h2>Sicherung</h2><p class="hint">Spieler und Statistiken liegen nur auf diesem Gerät. Kopiere den Text, um sie zu sichern oder auf ein anderes Gerät zu übertragen.</p>
      <textarea id="backup" rows="4" aria-label="Sicherungstext"></textarea>
      <div class="row"><button class="btn" data-a="export">Sicherung kopieren</button><button class="btn" data-a="import">Sicherung einspielen</button></div>
      <p id="backup-msg" class="hint" role="status"></p></section>
    <section class="board"><h2>Spieler entfernen</h2><div class="chips">${db.players.map(p => `<button data-a="del-player" data-v="${p.id}">${esc(p.name)} ✕</button>`).join('')}</div></section>
  </main>`;
}

function render() {
  const y = window.scrollY;
  document.body.dataset.view = view;
  $('#app').innerHTML = view === 'game' ? gameView() : view === 'stats' ? statsView() : view === 'settings' ? settingsView() : home();
  window.scrollTo(0, y);
}

/* ---------- Eingaben ---------- */
let armed = null;
function confirmTwice(btn, label) { // ohne Browser-Dialoge
  if (armed === btn) return true;
  armed = btn; btn.textContent = label; return false;
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-a]'); if (!b) return;
  const a = b.dataset.a, v = b.dataset.v, n = Number(v);
  if (a === 'view') { view = v; window.scrollTo(0, 0); render(); }
  else if (a === 'game') { setup.game = v; render(); }
  else if (a === 'help') { showHelp = !showHelp; render(); }
  else if (a === 'game-help') { if (!modal) { clearTimeout(botTimer); modal = { type:'help' }; render(); } }
  else if (a === 'close-help') { modal = null; render(); scheduleBot(); }
  else if (['start','legs','sets'].includes(a)) { setup[a] = n; render(); }
  else if (['in','out','cricket'].includes(a)) { setup[a] = v; render(); }
  else if (a === 'doubles') { setup.doubles = v === 'true'; activeTeam = 0; render(); }
  else if (a === 'team') { activeTeam = n; if (!e.target.closest('input')) render(); else document.querySelectorAll('.team').forEach((el, i) => el.classList.toggle('active', i === n)); }
  else if (a === 'unteam') { const [i, j] = v.split('-').map(Number); setup.teams[i].sel.splice(j, 1); activeTeam = i; render(); }
  else if (a === 'team-add') { setup.teams.push({ name:'', sel:[] }); activeTeam = setup.teams.length - 1; render(); }
  else if (a === 'team-del') { setup.teams.pop(); activeTeam = 0; render(); }
  else if (a === 'pick') {
    let had = false;
    for (const list of setup.doubles ? setup.teams.map(t => t.sel) : [setup.sel]) { const i = list.findIndex(x => x.id === v); if (i >= 0) { list.splice(i, 1); had = true; } }
    if (!had) addThrower({ id:v });
    render();
  }
  else if (a === 'bot') { addThrower({ id:uid(), bot:n }); render(); }
  else if (a === 'up') { [setup.sel[n - 1], setup.sel[n]] = [setup.sel[n], setup.sel[n - 1]]; render(); }
  else if (a === 'drop') { setup.sel.splice(n, 1); render(); }
  else if (a === 'start-game') startGame();
  else if (a === 'resume') openGame(db.current.cfg, db.current.events, db.current.date);
  else if (a === 'discard') { if (confirmTwice(b, 'Wirklich verwerfen?')) { db.current = null; save(); render(); } }
  else if (a === 'leave') { if (game.state.over) saveMatch(); modal = null; clearTimeout(botTimer); Voice.stop(); Voice.hush(); view = 'home'; render(); }
  else if (a === 'caller') { db.settings.caller = !db.settings.caller; applySettings(); if (!db.settings.caller) Voice.hush(); save(); render(); }
  else if (a === 'mic') { notice = ''; Voice.toggle(); }
  else if (a === 'mode') { db.settings.inputMode = v; pad.sum = ''; save(); render(); }
  else if (a === 'digit') { const x = pad.sum + v; if (+x <= 180) pad.sum = String(+x); notice = ''; render(); }
  else if (a === 'quick') enterSum(n);
  else if (a === 'enter') enterSum(Number(pad.sum || 0));
  else if (a === 'undo') { if (pad.sum) { pad.sum = pad.sum.slice(0, -1); render(); } else undo(); }
  else if (a === 'mult') { pad.m = n; render(); }
  else if (a === 'num') enterDart(n, n ? pad.m : 1);
  else if (a === 'bull') enterDart(25, n);
  else if (a === 'next') push({ k:'e' });
  else if (a === 'ans') answerFinish(b.dataset.f, n);
  else if (a === 'cancel') { modal = null; render(); }
  else if (a === 'save-match') { saveMatch(); Voice.stop(); modal = null; view = 'home'; render(); }
  else if (a === 'show-result') { modal = { type:'result' }; render(); }
  else if (a === 'all-stats') { saveMatch(); Voice.stop(); modal = null; statsPlayer = (members().find(m => !m.bot) || {}).id; view = 'stats'; window.scrollTo(0, 0); render(); }
  else if (a === 'rematch') {
    saveMatch();
    const cfg = { ...game.cfg, teams:[...game.cfg.teams.slice(1), game.cfg.teams[0]], seed: game.cfg.seed + 1 };
    openGame(cfg); Voice.say(`Game on! ${thrower(game.state).name} to throw first.`);
  }
  else if (a === 'stat-player') { statsPlayer = v; render(); }
  else if (a === 'set-caller') { db.settings.caller = v === 'true'; applySettings(); save(); render(); }
  else if (a === 'set-ask') { db.settings.askDoubles = v === 'true'; save(); render(); }
  else if (a === 'set-mic') { db.settings.mic = v; Voice.stop(); save(); render(); }
  else if (a === 'lang') { db.settings.lang = v; applySettings(); save(); render(); }
  else if (a === 'test-voice') { Voice.enabled = true; Voice.say('One hundred and eighty!', { big:true }); applySettings(); }
  else if (a === 'export') {
    const text = JSON.stringify({ players:db.players, matches:db.matches }), box = $('#backup');
    box.value = text; box.select();
    const done = m => $('#backup-msg').textContent = m;
    navigator.clipboard ? navigator.clipboard.writeText(text).then(() => done('Kopiert.'), () => done('Text ist markiert, bitte selbst kopieren.')) : done('Text ist markiert, bitte selbst kopieren.');
  }
  else if (a === 'import') {
    try {
      const d = JSON.parse($('#backup').value);
      if (!Array.isArray(d.players) || !Array.isArray(d.matches)) throw 0;
      for (const p of d.players) if (!db.players.some(q => q.id === p.id)) db.players.push({ id:String(p.id), name:String(p.name) });
      for (const m of d.matches) if (!db.matches.some(q => q.date === m.date)) db.matches.push(m);
      save(); render(); $('#backup-msg').textContent = 'Sicherung eingespielt.';
    } catch (err) { $('#backup-msg').textContent = 'Der Text ist keine gültige Sicherung. Füge ihn vollständig ein.'; }
  }
  else if (a === 'del-player') { if (confirmTwice(b, 'Wirklich entfernen?')) { db.players = db.players.filter(p => p.id !== v); save(); render(); } }
});
document.addEventListener('submit', e => {
  e.preventDefault();
  const name = new FormData(e.target).get('name').trim();
  if (!name) return;
  const p = { id:uid(), name };
  db.players.push(p); addThrower({ id:p.id });
  save(); render();
});
document.addEventListener('input', e => { if (e.target.dataset.team !== undefined) { setup.teams[+e.target.dataset.team].name = e.target.value; db.setup = setup; save(); } });
document.addEventListener('change', e => { if (e.target.id === 'voice') { db.settings.voice = e.target.value; applySettings(); save(); } });
document.addEventListener('keydown', e => {
  if (view !== 'game' || modal || game.state.over || isBotTurn() || inputMode() !== 'sum' || e.target.closest('input,textarea')) return;
  if (/^\d$/.test(e.key)) { if (+(pad.sum + e.key) <= 180) pad.sum = String(+(pad.sum + e.key)); render(); }
  else if (e.key === 'Enter') { e.preventDefault(); enterSum(Number(pad.sum || 0)); }
  else if (e.key === 'Backspace') { pad.sum ? (pad.sum = pad.sum.slice(0, -1), render()) : undo(); }
});
render();
