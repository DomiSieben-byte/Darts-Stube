/* Caller (Sprachausgabe) und Mikrofon */
const Voice = (() => {
  let speakingUntil = 0, pending = 0, voices = [];
  const synth = window.speechSynthesis;
  const loadVoices = () => { voices = synth ? synth.getVoices() : []; };
  if (synth) { loadVoices(); synth.onvoiceschanged = loadVoices; }
  const busy = () => pending > 0 || Date.now() < speakingUntil;

  function callerVoice() {
    const en = voices.filter(v => /^en[-_]/i.test(v.lang));
    const male = v => /\bmale\b|daniel|arthur|george|oliver|ryan|thomas|david|james/i.test(v.name) && !/female/i.test(v.name);
    const gb = v => /GB/i.test(v.lang);
    return en.find(v => v.name === Voice.voiceName) || en.find(v => gb(v) && male(v)) || en.find(male) || en.find(gb) || en[0];
  }
  function say(text, { big = false } = {}) {
    if (!Voice.enabled || !synth) return;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'en-GB';
    const v = callerVoice(); if (v) u.voice = v;
    u.rate = big ? 0.82 : 1; u.pitch = big ? 0.95 : 0.8; // tiefer, klingt männlicher
    pending++; pauseWeb();
    let done = false;
    const end = () => { if (done) return; done = true; pending = Math.max(0, pending - 1); speakingUntil = Date.now() + 700; if (!pending) setTimeout(resumeWeb, 500); };
    u.onend = end; u.onerror = end;
    setTimeout(end, 1500 + text.length * 120); // falls der Browser onend verschluckt
    synth.speak(u);
  }
  function hush() { if (synth) synth.cancel(); pending = 0; speakingUntil = 0; }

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
    r.onend = () => { if (rec === r) { rec = null; if (wanted && !busy()) setTimeout(resumeWeb, 200); } };
    return r;
  }
  function resumeWeb() {
    if (dictation || !SR || !wanted || rec || pending) return;
    rec = makeRec();
    try { rec.start(); } catch (e) { rec = null; }
  }
  function pauseWeb() { if (rec) { const r = rec; rec = null; r.abort(); } }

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
  return { enabled:true, lang:'de-DE', voiceName:'', say, hush, toggle, stop, on:handlers, ready,
    voices: () => voices.filter(v => /^en[-_]/i.test(v.lang)), isListening: () => listening };
})();
