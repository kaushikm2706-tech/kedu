// speech.js - thin wrapper over the browser's Web Speech API. Works in Chrome and Edge. No keys, no server.
// Honest limits: recognition quality depends on the browser and its language model; Tamil (ta-IN) support varies;
// Chrome may send audio to Google to transcribe it. The text box always works as a fallback.
export function speechSupport() {
  const SR = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
  return { stt: !!SR, tts: typeof window !== 'undefined' && 'speechSynthesis' in window, SR };
}

export function makeListener({ lang = 'en-IN', onInterim, onFinal, onState, onError } = {}) {
  const { SR } = speechSupport();
  if (!SR) return null;
  let rec = null; let listening = false; let gotFinal = false;
  return {
    get listening() { return listening; },
    setLang(l) { lang = l; },
    start() {
      if (listening) return;
      rec = new SR(); rec.lang = lang; rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 3;
      gotFinal = false;
      rec.onstart = () => { listening = true; onState && onState('listening'); };
      rec.onresult = (ev) => {
        let interim = '';
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          const r = ev.results[i];
          if (r.isFinal) { gotFinal = true; onFinal && onFinal(r[0].transcript.trim(), { confidence: r[0].confidence, alternatives: [...r].map((a) => a.transcript) }); }
          else interim += r[0].transcript;
        }
        if (interim && onInterim) onInterim(interim);
      };
      rec.onerror = (e) => { onError && onError(e.error); };
      rec.onend = () => { listening = false; onState && onState(gotFinal ? 'done' : 'idle'); };
      try { rec.start(); } catch (e) { onError && onError(String(e)); }
    },
    stop() { try { rec && rec.stop(); } catch { /* already stopped */ } },
  };
}

export function speak(text, lang = 'en-IN', { onEnd } = {}) {
  if (!speechSupport().tts) { onEnd && onEnd(); return; }
  const synth = window.speechSynthesis; synth.cancel();
  const u = new SpeechSynthesisUtterance(text.replace(/\s+/g, ' '));
  u.lang = lang; u.rate = 1.02;
  const v = synth.getVoices().find((x) => x.lang === lang) || synth.getVoices().find((x) => x.lang.startsWith(lang.slice(0, 2)));
  if (v) u.voice = v;
  u.onend = () => onEnd && onEnd(); u.onerror = () => onEnd && onEnd();
  synth.speak(u);
}
export const stopSpeaking = () => { if (speechSupport().tts) window.speechSynthesis.cancel(); };
