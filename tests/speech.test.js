import test from "node:test";
import assert from "node:assert/strict";
import {
  createSpeechController,
  isSpeechStuck,
  pickJapaneseVoice,
  shouldCancelSpeech,
} from "../lib/speech.js";

function fakeUtterance(text) {
  this.text = text;
  this.lang = "";
  this.volume = 1;
  this.voice = null;
  this.onend = null;
  this.onerror = null;
}

test("picks a Japanese voice and still allows empty voice lists", () => {
  assert.equal(pickJapaneseVoice([]), null);
  const ja = pickJapaneseVoice([
    { lang: "en-US", name: "English" },
    { lang: "ja-JP", name: "Japanese" },
  ]);
  assert.equal(ja.name, "Japanese");
});

test("does not cancel and speak in the same tick", async () => {
  const events = [];
  const synth = {
    speaking: true,
    pending: false,
    paused: false,
    cancel() {
      events.push(["cancel", Date.now()]);
      this.speaking = false;
    },
    resume() {},
    speak(utterance) {
      events.push(["speak", Date.now(), utterance.text]);
      queueMicrotask(() => utterance.onend && utterance.onend());
    },
    getVoices() {
      return [];
    },
  };
  const speech = createSpeechController({
    synth,
    Utterance: fakeUtterance,
    delay: async (ms) => {
      events.push(["delay", ms]);
    },
  });
  await speech.speak("ナビを開始します");
  const cancelAt = events.findIndex((row) => row[0] === "cancel");
  const delayAt = events.findIndex((row) => row[0] === "delay");
  const speakAt = events.findIndex((row) => row[0] === "speak" && row[2] === "ナビを開始します");
  assert.ok(cancelAt >= 0);
  assert.ok(delayAt > cancelAt);
  assert.ok(speakAt > delayAt);
  assert.equal(events[delayAt][1], 100);
});

test("unlock speaks immediately and resume is used when paused", () => {
  const spoken = [];
  const synth = {
    speaking: false,
    pending: false,
    paused: true,
    resumed: false,
    cancel() {},
    resume() {
      this.resumed = true;
      this.paused = false;
    },
    speak(utterance) {
      spoken.push(utterance.text);
    },
    getVoices() {
      return [];
    },
  };
  const speech = createSpeechController({
    synth,
    Utterance: fakeUtterance,
  });
  speech.unlock();
  assert.equal(synth.resumed, true);
  assert.equal(speech.getState().unlocked, true);
  speech.speakImmediate("音声案内をオンにしました");
  assert.equal(spoken.at(-1), "音声案内をオンにしました");
});

test("detects a stuck speaking queue", () => {
  assert.equal(shouldCancelSpeech({ speaking: true, pending: false }), true);
  assert.equal(isSpeechStuck({ speaking: true, pending: false }, 1000, 17000), true);
  assert.equal(isSpeechStuck({ speaking: false, pending: false }, 1000, 17000), false);
});
