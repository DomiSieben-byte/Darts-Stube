const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
const uid = () => Math.random().toString(36).slice(2, 9);
const KEY = 'zum-doppel-v1';
const BOT_AVG = [15, 22, 30, 37, 45, 52, 60, 68, 80, 95];

let db = { players:[{ id:uid(), name:'Seven' }, { id:uid(), name:'Gast' }], matches:[], current:null,
  settings:{ caller:true, cheer:true, lang:'de-DE', mic:'tap' }, setup:null };
try { const raw = localStorage.getItem(KEY); if (raw) db = Object.assign(db, JSON.parse(raw)); } catch (e) {}
db.settings.mic = db.settings.mic || 'tap';
if (db.settings.cheer === undefined) db.settings.cheer = true;
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) {} };

const setup = db.setup || { game:'x01', start:501, in:'straight', out:'double', legs:3, sets:1, cricket:'standard', doubles:false, sel:[] };
if (!setup.teams) setup.teams = [{ name:'', sel:[] }, { name:'', sel:[] }];
let activeTeam = 0, rival = null;
if (!setup.area) setup.area = 'play';
if (!setup.format) setup.format = 'league';
const AREAS = { play:['x01','cricket','shanghai'], train:['countup','atc','bobs','checkout'], tourn:['x01','cricket'] };
const maxSingles = () => setup.area === 'tourn' ? 16 : 8, maxTeams = () => setup.area === 'tourn' ? 8 : 4;
let view = 'home', game = null, pad = { m:1 }, modal = null, heard = '', notice = '', botTimer = null, statsPlayer = null, wake = null;

const applySettings = () => { Voice.enabled = db.settings.caller; Voice.lang = db.settings.lang; };
applySettings();

/* ---------- Spielablauf ---------- */
const members = () => game.state.teams.flatMap(t => t.members);
const isBotTurn = () => game && !game.state.over && !!thrower(game.state).bot;
const persist = () => { db.current = { cfg:game.cfg, events:game.events, date:game.date }; save(); };

function openGame(cfg, events = [], date = Date.now()) {
  game = { cfg, events, date, state: replay(cfg, events) };
  view = 'game'; pad = { m:1 }; modal = null;
  if (game.state.over) modal = { type:'result' }; heard = ''; notice = '';
  persist(); lockScreen(); render(); scheduleBot();
}

function push(ev) {
  const s = game.state;
  const calls = apply(s, ev);
  game.events.push(ev);
  if (s.over) modal = { type:'result' };
  pad = { m:1 }; notice = '';
  persist(); announce(calls);
  render(); scheduleBot();
}

function announce(calls) {
  const s = game.state;
  if (!calls.length) return;
  const num = n => 'n' + n;
  for (const c of calls) {
    if (c.type === 'bust') Voice.say('bust');
    else if (c.type === 'visit') {
      if (c.game === 'x01' || c.game === 'countup') { Voice.say(c.pts ? num(c.pts) : 'noscore'); if (db.settings.cheer && c.pts >= 140) Voice.say(c.pts === 180 ? 'jubel180' : 'jubel'); }
      else if (c.game === 'cricket') { if (c.pts) Voice.say(num(c.pts), 'points'); }
      else if (c.game === 'checkout') Voice.say(c.pts ? 'checkout' : 'nocheckout');
      else if (c.game === 'atc') c.pts ? Voice.say(num(c.pts), c.pts > 1 ? 'hits' : 'hit') : Voice.say('noscore');
      else if (c.pts < 0) Voice.say('minus', num(-c.pts));
      else Voice.say(c.pts ? num(c.pts) : 'noscore');
    } else if (c.type === 'leg' || c.type === 'set') Voice.say(c.type);
    else if (c.type === 'match') { Voice.say(c.team < 0 ? 'draw' : ['x01','cricket'].includes(s.cfg.game) ? 'match' : 'winner'); if (db.settings.cheer && c.team >= 0) Voice.say('jubel'); }
  }
  if (!s.over) {
    const t = s.teams[s.turn];
    if (s.cfg.game === 'x01' && t.score <= 170 && route(t.score, 3, s.cfg.out)) Voice.say('r' + t.score);
    else if (s.cfg.game === 'checkout') Voice.say('r' + t.co);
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
  modal = null; pad = { m:1 }; persist(); render(); scheduleBot();
}
function replayBot() { const s = replay(game.cfg, game.events); return !s.over && !!thrower(s).bot; }

function enterDart(n, m) {
  if (game.state.over || isBotTurn() || modal) return;
  push({ k:'d', n, m });
}

/* ---------- Sprache ---------- */
// Im Dauerbetrieb geht das Mikro beim Spielstart selbst an (der Klick erlaubt es dem Browser)
const autoMic = () => { if (db.settings.mic === 'cont' && !Voice.isListening()) Voice.toggle(); };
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
  if (modal) return render();
  const p = parseSpeech(text, 'darts');
  if (p && p.cmd === 'undo') return undo();
  if (game.state.over || isBotTurn()) return render();
  if (!p) { notice = db.settings.mic === 'tap' ? 'Nicht verstanden. Sag z. B. „Triple 20“ oder tippe den Dart an.' : ''; return render(); }
  if (p.cmd === 'next') return push({ k:'e' });
  if (p.cmd === 'bust') return render();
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
const ARROW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/></svg>';
const micLabel = on => on ? 'Ich höre zu' : db.settings.mic === 'tap' ? 'Antippen' : 'Mikro an';
const seg = (act, current, options) => `<div class="seg">${options.map(([v, l]) => `<button data-a="${act}" data-v="${v}" aria-pressed="${String(v) === String(current)}">${l}</button>`).join('')}</div>`;

const known = x => x.bot || db.players.some(p => p.id === x.id);
const nameOf = x => x.bot ? `Computer Stufe ${x.bot}` : db.players.find(p => p.id === x.id).name;
const teamsReady = () => setup.teams.every(t => t.sel.length === 2);
function addThrower(x) {
  if (!setup.doubles) { if (setup.sel.length < maxSingles()) setup.sel.push(x); return; }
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
    <div class="row">${setup.teams.length < maxTeams() ? '<button class="btn" data-a="team-add">Team hinzufügen</button>' : ''}${setup.teams.length > 2 ? '<button class="link" data-a="team-del">Letztes Team entfernen</button>' : ''}</div>`;
}

const HELP = {
  x01: ['Jeder startet mit der gewählten Punktzahl und wirft sich genau auf 0 herunter.',
    'Double Out: Der letzte Dart muss ein Doppel sein (Double 25 zählt). Straight: jedes Feld. Master: Doppel oder Triple.',
    'Double In oder Master In: Punkte zählen erst ab dem ersten passenden Treffer.',
    'Überworfen (Bust): Wer unter 0 kommt oder nicht mehr ausmachen kann, verliert die ganze Aufnahme.'],
  cricket: ['Es zählen nur 15 bis 20 und Bull. Drei Treffer schließen eine Zahl (Double zählt 2, Triple 3, Double Bull 2).',
    'Standard: Weitere Treffer auf deine geschlossene Zahl bringen dir Punkte, solange ein Gegner sie noch offen hat. Gewonnen hat, wer alles geschlossen hat und mindestens gleich viele Punkte hat.',
    'Cut Throat: Die Punkte bekommen die Gegner, die die Zahl noch offen haben. Wenig Punkte sind gut.',
    'Ohne Punkte: Wer zuerst alles geschlossen hat, gewinnt.'],
  countup: ['Acht Runden lang so viele Punkte wie möglich sammeln.', 'Die höchste Summe gewinnt. Gut zum Aufwärmen und Messen.'],
  shanghai: ['Sieben Runden. In Runde 1 zählt nur die 1, in Runde 2 nur die 2 und so weiter bis zur 7.',
    'Single, Double und Triple der Zahl in einer Aufnahme (ein „Shanghai“) gewinnt sofort.', 'Sonst gewinnt die höchste Punktzahl.'],
  atc: ['Triff der Reihe nach 1, 2, 3 bis 20 und zum Schluss Bull.', 'Jeder Ring der Zahl zählt. Wer zuerst durch ist, gewinnt.'],
  bobs: ['Doppeltraining. Du startest mit 27 Punkten und wirfst jede Runde drei Darts auf ein Doppel: D1, D2 bis D20, dann Double 25.',
    'Jeder Treffer bringt den Wert des Doppels (D5 = 10). Triffst du gar nicht, wird der Wert einmal abgezogen.',
    'Bei 0 oder weniger bist du raus. Die meisten Punkte gewinnen.'],
  checkout: ['Finish-Training. Jede Runde gibt es eine Zahl zwischen 41 und 100, für alle dieselbe.',
    'Du hast drei Darts, um sie mit einem Doppel auf 0 zu bringen. Jedes geschaffte Finish ist ein Punkt.', 'Nach zehn Runden gewinnt, wer die meisten hat.'],
};
const helpList = g => `<ul class="help">${HELP[g].map(t => `<li>${t}</li>`).join('')}</ul>`;
let showHelp = false;

const ICON = {
  play:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>',
  tourn:'<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H4a4 4 0 0 0 4 5M16 6h4a4 4 0 0 1-4 5M12 13v4M8 20h8M9 20l1-3h4l1 3"/>',
  train:'<path d="M3 21l7-7M14 10l6-6M10 14l4-4M16 3l1 4 4 1M10 14l-4-1-3 3 5 1 1 4 3-3z"/>',
  stats:'<path d="M4 20V11M10 20V5M16 20v-7M22 20H2"/>',
  settings:'<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2.2"/><circle cx="8" cy="17" r="2.2"/>',
};
const sign = '<header class="sign"><h1>Darts Stube</h1><p>Steeldarts für Amateure</p></header>';
const head = title => `<header class="bar"><button data-a="view" data-v="home">Menü</button><h2>${title}</h2><span></span></header>`;

function home() {
  const item = (attr, icon, title, sub) => `<button ${attr}><svg viewBox="0 0 24 24" aria-hidden="true">${ICON[icon]}</svg><span><b>${title}</b><small>${sub}</small></span></button>`;
  const running = db.tourn && !champions(db.tourn).length;
  return `${sign}<main class="menu">
    ${db.current ? `<div class="resume"><button class="btn big" data-a="resume">Laufendes Spiel fortsetzen</button><button class="link" data-a="discard">Verwerfen</button></div>` : ''}
    ${item('data-a="area" data-v="play"', 'play', 'Spielen', 'X01, Cricket, Shanghai')}
    ${item('data-a="area" data-v="tourn"', 'tourn', 'Turnier', running ? 'Ein Turnier läuft gerade' : db.tourn ? 'Letztes Turnier ansehen' : 'Liga oder K.O.')}
    ${item('data-a="area" data-v="train"', 'train', 'Training', 'Count Up, Doppel, Checkouts')}
    ${item('data-a="view" data-v="stats"', 'stats', 'Statistiken', 'Averages, Trefferbild, Direktvergleich')}
    ${item('data-a="view" data-v="settings"', 'settings', 'Einstellungen', 'Caller, Jubel, Mikrofon, Sicherung')}
  </main>`;
}

function setupView() {
  const c = setup, tourn = c.area === 'tourn';
  if (!AREAS[c.area].includes(c.game)) c.game = AREAS[c.area][0];
  const g = c.game;
  const sel = c.sel.filter(known);
  c.sel = sel;
  c.teams.forEach(t => t.sel = t.sel.filter(known));
  const chosen = c.doubles ? c.teams.flatMap(t => t.sel) : sel;
  const ready = c.doubles ? teamsReady() : sel.length > 0;
  const entries = c.doubles ? c.teams.length : sel.length;
  return `${head(tourn ? 'Neues Turnier' : c.area === 'train' ? 'Training' : 'Spielen')}
  <main class="home">
  <section class="board">
    <div class="headrow"><h2>Was wird gespielt?</h2><button class="q" data-a="help" aria-expanded="${showHelp}" aria-label="Erklärung zu ${GAMES[g]}">?</button></div>
    <div class="games">${AREAS[c.area].map(k => `<button data-a="game" data-v="${k}" aria-pressed="${k === g}">${GAMES[k]}</button>`).join('')}</div>
    ${showHelp ? `<div class="helpbox"><h3>So geht ${GAMES[g]}</h3>${helpList(g)}</div>` : ''}
    ${g === 'x01' ? `<label>Punkte</label>${seg('start', c.start, [[101,101],[301,301],[501,501],[701,701],[1001,1001]])}
      <label>Start</label>${seg('in', c.in, [['straight','Straight In'],['double','Double In'],['master','Master In']])}
      <label>Ende</label>${seg('out', c.out, [['straight','Straight Out'],['double','Double Out'],['master','Master Out']])}` : ''}
    ${g === 'cricket' ? `<label>Variante</label>${seg('cricket', c.cricket, [['standard','Standard'],['cutthroat','Cut Throat'],['noscore','Ohne Punkte']])}` : ''}
    ${tourn ? `<label>Turnierform</label>${seg('format', c.format, [['league','Liga (jeder gegen jeden)'],['ko','K.O.']])}<label>Legs zum Sieg</label>${seg('legs', c.legs, [1,2,3,5].map(n => [n,n]))}` : ''}
    ${!tourn && ['x01','cricket','atc'].includes(g) ? `<label>Legs zum Sieg (je Satz)</label>${seg('legs', c.legs, [1,2,3,5,7].map(n => [n,n]))}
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
  ${tourn && entries < 3 ? '<p class="hint go">Ein Turnier braucht mindestens drei Teilnehmer.</p>' : ''}
  <button class="btn big go" data-a="start-game" ${ready && (!tourn || entries >= 3) ? '' : 'disabled'}>${tourn ? 'Turnier auslosen' : 'Game on'}</button>
  </main>`;
}

function startGame() {
  const toMember = x => x.bot ? { id:'bot' + x.bot + '-' + x.id, name:'Computer ' + x.bot, bot:x.bot } : { ...db.players.find(p => p.id === x.id) };
  const teams = setup.doubles
    ? setup.teams.map((t, i) => ({ name: t.name.trim() || 'Team ' + (i + 1), members: t.sel.map(toMember) }))
    : setup.sel.map(toMember).map(m => ({ name:m.name, members:[m] }));
  db.setup = setup;
  if (setup.area === 'tourn') {
    const rules = { game:setup.game, start:setup.start, in:setup.in, out:setup.out, cricket:setup.cricket, legs:setup.legs > 5 ? 5 : setup.legs, sets:1 };
    db.tourn = newTourn(setup.format, teams, rules); save(); view = 'tourn'; window.scrollTo(0, 0); return render();
  }
  const legged = ['x01','cricket','atc'].includes(setup.game);
  const cfg = { game:setup.game, start:setup.start, in:setup.in, out:setup.out, cricket:setup.cricket, legs: legged ? setup.legs : 1, sets: legged ? setup.sets : 1, seed: Math.floor(Math.random() * 1e6), teams };
  openGame(cfg);
  Voice.hush(); Voice.say('gameon'); autoMic();
}

/* ---------- Turnier ---------- */
const roundName = (t, r) => {
  if (t.format === 'league') return 'Runde ' + (r + 1);
  const n = t.rounds[r].length;
  return n === 1 ? 'Finale' : n === 2 ? 'Halbfinale' : n === 4 ? 'Viertelfinale' : 'Runde ' + (r + 1);
};
const isCurrent = (t, r, i) => { const x = db.current && db.current.cfg.tourn; return x && x.id === t.id && x.r === r && x.i === i; };
function tournView() {
  const t = db.tourn, name = i => esc(t.teams[i].name), champs = champions(t);
  const rounds = t.rounds.map((round, r) => `<h3>${roundName(t, r)}</h3><ul class="list matches">${round.map((m, i) => m.b === null
    ? `<li><span><b>${name(m.a)}</b></span><em>Freilos</em></li>`
    : `<li><span class="${m.w === m.a ? 'won' : ''}">${name(m.a)}</span><em>gegen</em><span class="${m.w === m.b ? 'won' : ''}">${name(m.b)}</span>
      ${m.w !== null ? `<strong>${m.legs[0]}:${m.legs[1]}</strong>` : `<button class="btn" data-a="t-play" data-v="${r}-${i}">${isCurrent(t, r, i) ? 'Weiter' : 'Spielen'}</button>`}</li>`).join('')}</ul>`).join('');
  const table = t.format === 'league' ? `<section class="board result"><h2>Tabelle</h2><div class="scroll"><table><thead><tr><th></th><th>Spiele</th><th>Siege</th><th>Legs</th></tr></thead><tbody>${standings(t).map((x, k) => `<tr><th>${k + 1}. ${name(x.i)}</th><td>${x.played}</td><td>${x.wins}</td><td>${x.lf}:${x.la}</td></tr>`).join('')}</tbody></table></div></section>` : '';
  return `${head('Turnier')}<main class="page">
    ${champs.length ? `<section class="board champ"><svg viewBox="0 0 24 24" aria-hidden="true">${ICON.tourn}</svg><h2>${champs.map(name).join(' und ')}</h2><p>${champs.length > 1 ? 'teilen sich den Turniersieg' : 'gewinnt das Turnier'}</p></section>` : ''}
    <p class="hint">${GAMES[t.cfg.game]}${t.cfg.game === 'x01' ? ' ' + t.cfg.start : ''}, ${t.format === 'league' ? 'jeder gegen jeden' : 'K.O.'}, ${t.cfg.legs} Leg${t.cfg.legs > 1 ? 's' : ''} zum Sieg</p>
    ${table}<section class="board">${rounds}</section>
    <div class="row"><button class="btn wood" data-a="t-end">${champs.length ? 'Neues Turnier' : 'Turnier abbrechen'}</button></div></main>`;
}
function playMatch(r, i) {
  const t = db.tourn;
  if (isCurrent(t, r, i)) { openGame(db.current.cfg, db.current.events, db.current.date); return autoMic(); }
  const m = t.rounds[r][i];
  openGame({ ...t.cfg, seed: Math.floor(Math.random() * 1e6), teams:[t.teams[m.a], t.teams[m.b]], tourn:{ id:t.id, r, i } });
  Voice.hush(); Voice.say('gameon'); autoMic();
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
  if (c.game === 'bobs') return `Runde ${s.round} von 21: Ziel ist <b>${s.round <= 20 ? 'D' + s.round : 'D25'}</b>`;
  if (c.game === 'countup') return `Runde ${s.round} von ${c.rounds || 8}`;
  if (c.game === 'atc') return `Nächstes Ziel: <b>${t.target < 20 ? t.target + 1 : 'Bull'}</b>`;
  return '';
}

function keypad() {
  const s = game.state;
  if (isBotTurn()) return `<div class="keys botwait"><p>${esc(thrower(s).name)} wirft …</p><button class="btn wood undo" data-a="undo" aria-label="Zurücknehmen">${ARROW}</button></div>`;
  const slots = [0,1,2].map(i => `<span class="${s.visit.darts[i] ? 'full' : ''}">${s.visit.darts[i] ? dname(s.visit.darts[i]) : ''}</span>`).join('');
  const nums = s.cfg.game === 'cricket' ? [15,16,17,18,19,20] : Array.from({ length:20 }, (_, i) => i + 1);
  return `<div class="keys">
    <div class="slots">${slots}</div>
    <div class="mults">${[[2,'Double'],[3,'Triple']].map(([v, l]) => `<button data-a="mult" data-v="${v}" aria-pressed="${pad.m === v}">${l}</button>`).join('')}</div>
    <div class="grid ${s.cfg.game === 'cricket' ? 'six' : ''}">${nums.map(n => `<button data-a="num" data-v="${n}">${n}</button>`).join('')}</div>
    <div class="row3"><button data-a="bull" ${pad.m === 3 ? 'disabled' : ''}>25</button><button data-a="num" data-v="0">Daneben</button><button class="alt undo" data-a="undo" aria-label="Letzten Dart zurücknehmen">${ARROW}</button></div></div>`;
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
    <button class="btn wood" data-a="save-match">${game.cfg.tourn ? 'Weiter zum Turnier' : 'Schließen'}</button></section>`;
}
function resultModal() {
  return `<div class="shade"><div class="modal board result wide" role="dialog" aria-modal="true" aria-label="Spielstatistik">
    <h2>${winnerText()}</h2>${matchStats()}
    <button class="btn big" data-a="save-match">${game.cfg.tourn ? 'Weiter zum Turnier' : 'Schließen'}</button>
    <div class="row">${game.cfg.tourn ? '' : '<button class="btn wood" data-a="rematch">Revanche</button>'}<button class="btn wood" data-a="all-stats">Alle Statistiken</button></div>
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
  <div class="right">${s.over ? resultPanel() : `<div class="voice"><button id="mic" class="${Voice.isListening() ? 'live' : ''}" data-a="mic" aria-pressed="${Voice.isListening()}"><i></i><span>${micLabel(Voice.isListening())}</span></button><button class="always" data-a="always" aria-pressed="${db.settings.mic === 'cont'}">Dauerhaft ${db.settings.mic === 'cont' ? 'an' : 'aus'}</button><p id="heard">${heard ? '„' + esc(heard) + '“' : ''}</p></div>
    ${notice ? `<p class="notice" role="alert">${esc(notice)}</p>` : ''}${keypad()}`}</div></main>
  ${modal ? (modal.type === 'result' ? resultModal() : helpModal()) : ''}`;
}

function saveMatch() {
  const s = game.state;
  if (db.matches.some(m => m.date === game.date)) { db.current = null; return save(); }
  const winners = s.winners.length === 1 ? s.teams[s.winners[0]].members.map(m => m.id) : [];
  db.matches.push({ date:game.date, game:s.cfg.game, start:s.cfg.start, doubles:s.teams.some(t => t.members.length > 1), winners,
    players: members().filter(m => !m.bot).map(m => ({ id:m.id, s:s.stats[m.id] })), names: s.teams.map(t => t.name), teams: s.teams.map(t => t.members.map(m => m.id)) });
  const x = s.cfg.tourn;
  if (x && db.tourn && db.tourn.id === x.id && s.winners.length === 1) recordResult(db.tourn, x.r, x.i, s.winners[0], s.teams.map(t => t.legs));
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

function duel(a, b) {
  let games = 0, wa = 0, wb = 0; const sum = { [a]:[0, 0], [b]:[0, 0] };
  for (const m of db.matches) {
    const pa = m.players.find(x => x.id === a), pb = m.players.find(x => x.id === b);
    if (!pa || !pb) continue;
    const together = m.teams ? m.teams.some(t => t.includes(a) && t.includes(b)) : m.doubles;
    if (together) continue;
    games++;
    if (m.winners.includes(a)) wa++; else if (m.winners.includes(b)) wb++;
    if (m.game === 'x01') for (const [id, p] of [[a, pa], [b, pb]]) { sum[id][0] += p.s.pts; sum[id][1] += p.s.darts; }
  }
  const avg = id => sum[id][1] ? (sum[id][0] / sum[id][1] * 3).toFixed(1) : '–';
  return { games, wa, wb, avgA: avg(a), avgB: avg(b) };
}
function duelSection() {
  const others = db.players.filter(p => p.id !== statsPlayer);
  if (!others.length) return '';
  if (!others.some(p => p.id === rival)) rival = others[0].id;
  const me = db.players.find(p => p.id === statsPlayer), you = others.find(p => p.id === rival), d = duel(statsPlayer, rival);
  return `<section class="board duel"><h2>Direktvergleich</h2><div class="chips">${others.map(p => `<button data-a="rival" data-v="${p.id}" aria-pressed="${p.id === rival}">${esc(p.name)}</button>`).join('')}</div>
    ${d.games ? `<div class="versus"><span><b>${esc(me.name)}</b><small>Ø ${d.avgA}</small></span><strong>${d.wa} : ${d.wb}</strong><span><b>${esc(you.name)}</b><small>Ø ${d.avgB}</small></span></div>
      <p class="hint">${d.games} Spiel${d.games > 1 ? 'e' : ''} gegeneinander, Ø zählt nur X01.</p>` : `<p class="hint">Ihr habt noch nicht gegeneinander gespielt.</p>`}</section>`;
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
    <circle r="15" style="fill-opacity:${.04 + .96 * (hits['25'] || 0) / max}"/><circle r="7" style="fill-opacity:${.04 + .96 * ((hits['D25'] || 0) + (hits['Bull'] || 0)) / max}"/></svg>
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
    ${duelSection()}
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
      <button class="btn" data-a="test-voice">Probehören</button>
      <label>Jubel und Applaus ab 140 und beim Sieg</label>${seg('set-cheer', st.cheer, [[true,'An'],[false,'Aus']])}</section>
    <section class="board"><h2>Mikrofon</h2><label>Zuhören</label>${seg('set-mic', st.mic, [['tap','Antippen pro Aufnahme'],['cont','Durchgehend']])}<label>Ich diktiere auf</label>${seg('lang', st.lang, [['de-DE','Deutsch'],['en-GB','Englisch']])}
      <p class="hint">Sag die Darts einzeln, z. B. „Triple 20, 20, Doppel 16“. Außerdem: „daneben“, „Bull“ (25), „Double Bull“ (Double 25), „weiter“, „zurück“.</p></section>
    <section class="board"><h2>Sicherung</h2><p class="hint">Spieler und Statistiken liegen nur auf diesem Gerät. Kopiere den Text, um sie zu sichern oder auf ein anderes Gerät zu übertragen.</p>
      <textarea id="backup" rows="4" aria-label="Sicherungstext"></textarea>
      <div class="row"><button class="btn" data-a="export">Sicherung kopieren</button><button class="btn" data-a="import">Sicherung einspielen</button></div>
      <p id="backup-msg" class="hint" role="status"></p></section>
    <section class="board"><h2>Spieler entfernen</h2><div class="chips">${db.players.map(p => `<button data-a="del-player" data-v="${p.id}">${esc(p.name)} ✕</button>`).join('')}</div></section>
  </main>`;
}

/* Jede Unterseite bekommt einen Verlaufseintrag, damit "Zurück" nicht die App schließt */
let pushed = false;
function syncHistory() {
  try {
    if (view !== 'home' && !pushed) { history.pushState({ sub:1 }, ''); pushed = true; }
    else if (view === 'home' && pushed) { pushed = false; history.back(); }
  } catch (e) {}
}
window.addEventListener('popstate', () => {
  if (view === 'home') return;
  pushed = false;
  if (view === 'game') {
    if (game.state.over && db.current) saveMatch();
    clearTimeout(botTimer); Voice.stop(); Voice.hush(); modal = null;
  }
  view = 'home'; window.scrollTo(0, 0); render();
});
function render() {
  syncHistory();
  const y = window.scrollY;
  document.body.dataset.view = view;
  $('#app').innerHTML = view === 'game' ? gameView() : view === 'stats' ? statsView() : view === 'settings' ? settingsView() : view === 'setup' ? setupView() : view === 'tourn' && db.tourn ? tournView() : home();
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
  else if (a === 'area') {
    setup.area = v; activeTeam = 0; showHelp = false;
    if (v !== 'tourn') { setup.sel = setup.sel.slice(0, 8); setup.teams = setup.teams.slice(0, 4); }
    view = v === 'tourn' && db.tourn ? 'tourn' : 'setup'; window.scrollTo(0, 0); render();
  }
  else if (a === 'format') { setup.format = v; render(); }
  else if (a === 't-play') {
    const [r, i] = v.split('-').map(Number);
    if (db.current && !isCurrent(db.tourn, r, i) && !confirmTwice(b, 'Laufendes Spiel verwerfen?')) return;
    playMatch(r, i);
  }
  else if (a === 't-end') {
    if (!champions(db.tourn).length && !confirmTwice(b, 'Wirklich abbrechen?')) return;
    if (db.current && db.current.cfg.tourn) db.current = null;
    db.tourn = null; save(); view = 'setup'; window.scrollTo(0, 0); render();
  }
  else if (a === 'rival') { rival = v; render(); }
  else if (a === 'set-cheer') { db.settings.cheer = v === 'true'; save(); render(); }
  else if (a === 'game') { setup.game = v; render(); }
  else if (a === 'help') { showHelp = !showHelp; render(); }
  else if (a === 'game-help') { if (!modal) { clearTimeout(botTimer); modal = { type:'help' }; render(); } }
  else if (a === 'close-help') { modal = null; render(); scheduleBot(); }
  else if (['start','legs','sets'].includes(a)) { setup[a] = n; render(); }
  else if (['in','out','cricket'].includes(a)) { setup[a] = v; render(); }
  else if (a === 'doubles') { setup.doubles = v === 'true'; activeTeam = 0; render(); }
  else if (a === 'team') { activeTeam = n; if (!e.target.closest('input')) render(); else document.querySelectorAll('.team').forEach((el, i) => el.classList.toggle('active', i === n)); }
  else if (a === 'unteam') { const [i, j] = v.split('-').map(Number); setup.teams[i].sel.splice(j, 1); activeTeam = i; render(); }
  else if (a === 'team-add') { if (setup.teams.length < maxTeams()) setup.teams.push({ name:'', sel:[] }); activeTeam = setup.teams.length - 1; render(); }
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
  else if (a === 'resume') { openGame(db.current.cfg, db.current.events, db.current.date); autoMic(); }
  else if (a === 'discard') { if (confirmTwice(b, 'Wirklich verwerfen?')) { db.current = null; save(); render(); } }
  else if (a === 'leave') { if (game.state.over) saveMatch(); modal = null; clearTimeout(botTimer); Voice.stop(); Voice.hush(); view = 'home'; render(); }
  else if (a === 'caller') { db.settings.caller = !db.settings.caller; applySettings(); if (!db.settings.caller) Voice.hush(); save(); render(); }
  else if (a === 'mic') { notice = ''; Voice.toggle(); }
  else if (a === 'always') {
    db.settings.mic = db.settings.mic === 'cont' ? 'tap' : 'cont'; clearTimeout(micTimer); notice = ''; save();
    db.settings.mic === 'cont' ? autoMic() : Voice.stop();
    render();
  }
  else if (a === 'undo') undo();
  else if (a === 'mult') { pad.m = pad.m === n ? 1 : n; render(); }
  else if (a === 'num') enterDart(n, n ? pad.m : 1);
  else if (a === 'bull') enterDart(25, pad.m);
  else if (a === 'save-match') { saveMatch(); Voice.stop(); modal = null; view = game.cfg.tourn && db.tourn ? 'tourn' : 'home'; window.scrollTo(0, 0); render(); }
  else if (a === 'show-result') { modal = { type:'result' }; render(); }
  else if (a === 'all-stats') { saveMatch(); Voice.stop(); modal = null; statsPlayer = (members().find(m => !m.bot) || {}).id; view = 'stats'; window.scrollTo(0, 0); render(); }
  else if (a === 'rematch') {
    saveMatch();
    const cfg = { ...game.cfg, teams:[...game.cfg.teams.slice(1), game.cfg.teams[0]], seed: game.cfg.seed + 1 };
    openGame(cfg); Voice.hush(); Voice.say('gameon'); autoMic();
  }
  else if (a === 'stat-player') { statsPlayer = v; render(); }
  else if (a === 'set-caller') { db.settings.caller = v === 'true'; applySettings(); save(); render(); }
  else if (a === 'set-mic') { db.settings.mic = v; Voice.stop(); save(); render(); }
  else if (a === 'lang') { db.settings.lang = v; applySettings(); save(); render(); }
  else if (a === 'test-voice') { Voice.enabled = true; Voice.hush(); Voice.say('n180'); if (db.settings.cheer) Voice.say('jubel180'); applySettings(); }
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
render();
