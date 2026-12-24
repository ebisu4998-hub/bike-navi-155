/** Android Chrome / PWA speech helpers. Safe to unit-test with a fake synth. */

export const SPEAK_GAP_MS = 100;
export const STUCK_SPEAK_MS = 15000;

export function pickJapaneseVoice(voices) {
  const list = Array.isArray(voices) ? voices : [];
  return (
    list.find((voice) => voice && voice.lang === "ja-JP") ||
    list.find((voice) => String(voice?.lang || "").toLowerCase().startsWith("ja")) ||
    null
  );
}

export function shouldCancelSpeech(synth) {
  return Boolean(synth && (synth.speaking || synth.pending));
}

export function isSpeechStuck(synth, startedAt, now, limitMs = STUCK_SPEAK_MS) {
  if (!synth || !startedAt) return false;
  if (!(synth.speaking || synth.pending)) return false;
  return now - startedAt >= limitMs;
}

export function createSpeechController(options = {}) {
  const synth = options.synth || null;
  const Utterance = options.Utterance || null;
  const delay = options.delay || ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const now = options.now || (() => Date.now());
  const AudioContextCtor = options.AudioContext || null;
  const onStatus = typeof options.onStatus === "function" ? options.onStatus : () => {};

  const state = {
    unlocked: false,
    voices: [],
    queue: Promise.resolve(),
    speakStartedAt: 0,
    lastError: "",
    audioContext: null,
    generation: 0,
  };

  function refreshVoices() {
    if (!synth || typeof synth.getVoices !== "function") {
      state.voices = [];
      return state.voices;
    }
    try {
      state.voices = synth.getVoices() || [];
    } catch {
      state.voices = [];
    }
    return state.voices;
  }

  function ensureAudioContext() {
    if (state.audioContext || !AudioContextCtor) return state.audioContext;
    try {
      state.audioContext = new AudioContextCtor();
    } catch {
      state.audioContext = null;
    }
    return state.audioContext;
  }

  function unlock() {
    state.unlocked = true;
    refreshVoices();
    const ctx = ensureAudioContext();
    if (ctx && ctx.state === "suspended" && typeof ctx.resume === "function") {
      ctx.resume().catch(() => {});
    }
    if (synth && typeof synth.resume === "function" && synth.paused) {
      try {
        synth.resume();
      } catch {
        /* ignore */
      }
    }
    return state.unlocked;
  }

  function buildUtterance(text) {
    const utterance = new Utterance(text);
    utterance.lang = "ja-JP";
    const voice = pickJapaneseVoice(state.voices);
    if (voice) utterance.voice = voice;
    return utterance;
  }

  function speakImmediate(text) {
    unlock();
    const phrase = String(text || "").trim();
    if (!synth || !Utterance || !phrase) return false;
    refreshVoices();
    if (typeof synth.resume === "function" && synth.paused) {
      try {
        synth.resume();
      } catch {
        /* ignore */
      }
    }
    const utterance = buildUtterance(phrase);
    utterance.onerror = (event) => {
      const reason = event?.error || "speech-error";
      if (reason === "interrupted" || reason === "canceled") return;
      state.lastError = `音声案内に失敗しました（${reason}）。`;
      onStatus(state.lastError, true);
    };
    utterance.onend = () => {
      state.speakStartedAt = 0;
    };
    try {
      state.speakStartedAt = now();
      synth.speak(utterance);
      return true;
    } catch (err) {
      state.lastError = err?.message || "音声案内を開始できませんでした。";
      onStatus(state.lastError, true);
      return false;
    }
  }

  function playChime() {
    const ctx = ensureAudioContext();
    if (!ctx) return false;
    try {
      if (ctx.state === "suspended" && typeof ctx.resume === "function") {
        ctx.resume().catch(() => {});
      }
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.09, ctx.currentTime + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.16);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.18);
      return true;
    } catch {
      return false;
    }
  }

  async function speakNow(text, generation) {
    if (!synth || !Utterance || !text) return false;
    if (generation !== state.generation) return false;

    refreshVoices();
    if (typeof synth.resume === "function" && synth.paused) {
      try {
        synth.resume();
      } catch {
        /* ignore */
      }
    }

    if (isSpeechStuck(synth, state.speakStartedAt, now())) {
      try {
        synth.cancel();
      } catch {
        /* ignore */
      }
      await delay(SPEAK_GAP_MS);
    } else if (shouldCancelSpeech(synth)) {
      try {
        synth.cancel();
      } catch {
        /* ignore */
      }
      await delay(SPEAK_GAP_MS);
    }

    if (generation !== state.generation) return false;

    const utterance = buildUtterance(text);

    return await new Promise((resolve) => {
      let settled = false;
      const finish = (ok, errorText) => {
        if (settled) return;
        settled = true;
        state.speakStartedAt = 0;
        if (!ok && errorText) {
          state.lastError = errorText;
          onStatus(errorText, true);
        }
        resolve(ok);
      };
      utterance.onend = () => finish(true);
      utterance.onerror = (event) => {
        const reason = event?.error || "speech-error";
        if (reason === "interrupted" || reason === "canceled") {
          finish(true);
          return;
        }
        finish(false, `音声案内に失敗しました（${reason}）。`);
      };
      try {
        state.speakStartedAt = now();
        synth.speak(utterance);
      } catch (err) {
        finish(false, err?.message || "音声案内を開始できませんでした。");
      }
    });
  }

  function speak(text) {
    const generation = state.generation;
    const run = state.queue.then(() => speakNow(String(text || "").trim(), generation));
    state.queue = run.catch(() => false);
    return run;
  }

  function cancel() {
    state.generation += 1;
    state.speakStartedAt = 0;
    if (synth && shouldCancelSpeech(synth)) {
      try {
        synth.cancel();
      } catch {
        /* ignore */
      }
    }
  }

  if (synth && typeof synth.addEventListener === "function") {
    synth.addEventListener("voiceschanged", refreshVoices);
  }
  refreshVoices();

  return {
    unlock,
    speak,
    speakImmediate,
    cancel,
    playChime,
    refreshVoices,
    getState() {
      return {
        unlocked: state.unlocked,
        voices: state.voices.slice(),
        lastError: state.lastError,
        audioReady: Boolean(state.audioContext),
      };
    },
  };
}
