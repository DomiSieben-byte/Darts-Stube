/* Caller (Sprachausgabe) und Mikrofon */
const Voice = (() => {
  /* Caller: vorab erzeugte Aufnahmen (CLIPS), auf jedem Gerät dieselbe Männerstimme */
  let speakingUntil = 0, pending = 0, generation = 0, ctx = null, nextAt = 0, chain = Promise.resolve();
  const cache = {}, sources = new Set();
  const busy = () => pending > 0 || Date.now() < speakingUntil;
  function unlock() { // Browser erlauben Ton erst nach einer Berührung
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!ctx && AC) ctx = new AC();
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
  }
  ['pointerdown','keydown'].forEach(e => document.addEventListener(e, unlock, true));
  const load = key => cache[key] || (cache[key] = ctx.decodeAudioData(Uint8Array.from(atob(CLIPS[key]), c => c.charCodeAt(0)).buffer));
  function done(gen) {
    if (gen !== generation) return;
    pending = Math.max(0, pending - 1);
    if (!pending) { speakingUntil = Date.now() + 700; setTimeout(resumeWeb, 500); }
  }
  function say(...keys) {
    if (!Voice.enabled) return;
    unlock();
    if (!ctx) return;
    for (const key of keys) {
      if (!CLIPS[key]) continue;
      const gen = generation;
      pending++; pauseWeb();
      Voice.played.push(key); Voice.played.splice(0, Voice.played.length - 20);
      chain = chain.then(async () => {
        const buffer = await load(key);
        if (gen !== generation) return;
        const src = ctx.createBufferSource();
        src.buffer = buffer; src.connect(ctx.destination);
        const at = Math.max(ctx.currentTime, nextAt);
        nextAt = at + buffer.duration + 0.08;
        sources.add(src);
        let ended = false;
        const end = () => { if (ended) return; ended = true; sources.delete(src); done(gen); };
        src.onended = end;
        src.start(at);
        setTimeout(end, (nextAt - ctx.currentTime) * 1000 + 800); // falls der Ton blockiert ist
      }).catch(() => done(gen));
    }
  }
  function hush() {
    generation++;
    sources.forEach(s => { try { s.stop(); } catch (e) {} }); sources.clear();
    pending = 0; speakingUntil = 0; nextAt = 0; chain = Promise.resolve();
  }

  /* Mikrofon: in Claude über "dictation", sonst über die Spracherkennung des Browsers */
  let dictation = null, rec = null, wanted = false, listening = false, echoed = false;
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const handlers = { text:() => {}, partial:() => {}, state:() => {}, error:() => {} };
  const setState = on => { listening = on; handlers.state(on); };
  const MSG = {
    not_granted:'Mikrofon ist nicht erlaubt. Gib es in den Berechtigungen frei.',
    unavailable:'Spracheingabe ist in dieser Ansicht nicht verfügbar. Öffne die Seite in Chrome.',
    rate_limited:'Spracheingabe gerade ausgelastet. Gleich noch einmal tippen.',
    upstream_error:'Das Mikrofon hat nicht geantwortet. Noch einmal tippen.',
  };

  const ready = (async () => {
    if (window.claude && window.claude.use) {
      try { dictation = await window.claude.use('dictation'); } catch (e) { dictation = null; }
      if (dictation) {
        dictation.onPartial(({ text }) => { if (busy()) { if (text) echoed = true; return; } handlers.partial(text); });
        dictation.onFinal(({ text }) => { if (busy() || echoed) { echoed = false; return; } handlers.text(text.trim()); });
        dictation.onState(({ state, reason }) => {
          setState(state === 'listening' || state === 'starting');
          if (state === 'idle' && MSG[reason]) handlers.error(MSG[reason]);
        });
      }
    }
  })();

  function makeRec() {
    const r = new SR();
    r.lang = Voice.lang; r.continuous = true; r.interimResults = true;
    r.onresult = e => {
      if (busy()) return;
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0].transcript.trim();
        if (e.results[i].isFinal) handlers.text(t); else handlers.partial(t);
      }
    };
    r.onerror = e => {
      if (['not-allowed','service-not-allowed','audio-capture','network'].includes(e.error)) {
        wanted = false; setState(false);
        handlers.error(e.error === 'network' ? 'Die Spracherkennung braucht Internet.' : MSG.not_granted);
      }
    };
    r.onend = () => { if (rec === r) { rec = null; if (wanted) setTimeout(resumeWeb, 250); } };
    return r;
  }
  function resumeWeb() {
    if (dictation || !SR || !wanted || rec || pending) return;
    rec = makeRec();
    try { rec.start(); } catch (e) { rec = null; }
  }
  function pauseWeb() { if (rec) { const r = rec; rec = null; r.abort(); } }

  // Wachhund: Android beendet die Erkennung nach Stille, im Dauerbetrieb starten wir sie neu
  setInterval(() => { if (wanted && !rec && !document.hidden) resumeWeb(); }, 2000);
  function toggle() { // muss direkt aus einem Klick kommen
    if (dictation) {
      if (dictation.active()) dictation.stop().catch(() => {});
      else dictation.start({ language: Voice.lang.slice(0, 2) }).catch(e => handlers.error(MSG[e.code] || ''));
      return;
    }
    if (!SR || (window.claude && window.claude.use)) return handlers.error(MSG.unavailable);
    wanted = !wanted;
    if (wanted) resumeWeb(); else pauseWeb();
    setState(wanted);
  }
  function stop() {
    wanted = false; pauseWeb();
    if (dictation && dictation.active()) dictation.stop().catch(() => {});
    setState(false);
  }
  return { enabled:true, lang:'de-DE', played:[], say, hush, toggle, stop, on:handlers, ready,
    isListening: () => listening };
})();
