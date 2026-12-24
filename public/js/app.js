import { decodePolyline6 } from "./polyline.js";
import {
  chooseHeading,
  compassHeadingFromOrientation,
  beginReroute,
  createOffRouteTracker,
  createRerouteController,
  cumulativeDistances,
  finishReroute,
  formatCountdown,
  formatEta,
  formatHeading,
  haversineMeters,
  isUsableGpsFix,
  normalizeHeading,
  OFF_ROUTE_THRESHOLD_M,
  maneuverArrow,
  maneuverProgress,
  projectToPolyline,
  shouldSpeakCue,
  smoothHeading,
  updateOffRouteTracker,
} from "../lib/nav.js";
import { createSpeechController } from "../lib/speech.js";
import { apiErrorMessage, isAuthFailure } from "../lib/api-error.js";
import {
  buildGeocodeQueries,
  normalizeJapaneseAddress,
  parseGsiResults,
} from "../lib/geocode.js";

const NISHI_FUNABASHI = [139.959, 35.707];
const STORAGE_KEY = "bike-navi-155.valhallaBaseUrl";
const ROAD_MODE_KEY = "bike-navi-155.roadMode";
const VOICE_KEY = "bike-navi-155.voiceOn";
const DEFAULT_PUBLIC_VALHALLA = "https://valhalla1.openstreetmap.de";
const SIM_MODE = new URLSearchParams(location.search).has("sim");

const ROAD_MODES = {
  local: { use_highways: 0.0, use_tolls: 0.0, use_trails: 0.0 },
  express: { use_highways: 0.8, use_tolls: 1.0, use_trails: 0.0 },
};

const ARROW_GLYPH = {
  straight: "↑",
  left: "←",
  "slight-left": "↖",
  right: "→",
  "sharp-right": "↘",
  uturn: "↩",
  arrive: "◎",
  roundabout: "↻",
};

const OSM_STYLE = {
  version: 8,
  sources: {
    osm: {
      type: "raster",
      tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
      tileSize: 256,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxzoom: 19,
    },
  },
  layers: [{ id: "osm", type: "raster", source: "osm" }],
};

const GSI_STYLE = {
  version: 8,
  sources: {
    gsi: {
      type: "raster",
      tiles: ["https://cyberjapandata.gsi.go.jp/xyz/std/{z}/{x}/{y}.png"],
      tileSize: 256,
      attribution:
        '<a href="https://maps.gsi.go.jp/development/ichiran.html">国土地理院</a>',
      maxzoom: 18,
    },
  },
  layers: [{ id: "gsi", type: "raster", source: "gsi" }],
};

const state = {
  start: null,
  dest: null,
  gps: null,
  gpsSpeed: null,
  gpsHeading: null,
  compassHeading: null,
  heading: null,
  basemap: "osm",
  roadMode: "local",
  route: null,
  trip: null,
  coordinates: null,
  navigating: false,
  follow: true,
  headUp: true,
  voiceOn: true,
  spoken: {},
  offRoute: createOffRouteTracker(),
  lastRerouteAt: 0,
  reroute: createRerouteController(),
  wakeLock: null,
  watchId: null,
  markers: { dest: null, rider: null },
};

const els = {
  distance: document.getElementById("distance-value"),
  duration: document.getElementById("duration-value"),
  metrics: document.getElementById("metrics"),
  message: document.getElementById("status-message"),
  directions: document.getElementById("directions-list"),
  directionsPanel: document.getElementById("directions-panel"),
  toggleDirections: document.getElementById("toggle-directions"),
  pinPanel: document.getElementById("pin-panel"),
  locate: document.getElementById("btn-locate"),
  route: document.getElementById("btn-route"),
  navStart: document.getElementById("btn-nav-start"),
  navStop: document.getElementById("btn-nav-stop"),
  orient: document.getElementById("btn-orient"),
  recenter: document.getElementById("btn-recenter"),
  voice: document.getElementById("btn-voice"),
  basemap: document.getElementById("btn-basemap"),
  settings: document.getElementById("btn-settings"),
  basemapLabel: document.getElementById("basemap-label"),
  settingsPanel: document.getElementById("settings-panel"),
  urlInput: document.getElementById("valhalla-url"),
  saveSettings: document.getElementById("btn-save-settings"),
  resetSettings: document.getElementById("btn-reset-settings"),
  closeSettings: document.getElementById("btn-close-settings"),
  clearPins: document.getElementById("clear-pins"),
  roadLocal: document.getElementById("btn-road-local"),
  roadExpress: document.getElementById("btn-road-express"),
  roadModeLabel: document.getElementById("road-mode-label"),
  statusBar: document.getElementById("status-bar"),
  controls: document.getElementById("controls"),
  planControls: document.getElementById("plan-controls"),
  navControls: document.getElementById("nav-controls"),
  destSearch: document.getElementById("dest-search"),
  destQuery: document.getElementById("dest-query"),
  clearQuery: document.getElementById("btn-clear-query"),
  paste: document.getElementById("btn-paste"),
  geocode: document.getElementById("btn-geocode"),
  candidates: document.getElementById("geocode-candidates"),
  candidateList: document.getElementById("candidate-list"),
  navBanner: document.getElementById("nav-banner"),
  navArrow: document.getElementById("nav-arrow"),
  navCountdown: document.getElementById("nav-countdown"),
  navInstruction: document.getElementById("nav-instruction"),
  navRemaining: document.getElementById("nav-remaining"),
  navEta: document.getElementById("nav-eta"),
  rerouteBanner: document.getElementById("reroute-banner"),
  reroute: document.getElementById("btn-reroute"),
  voiceTest: document.getElementById("btn-voice-test"),
  compassDial: document.getElementById("compass-dial"),
  headingReadout: document.getElementById("heading-readout"),
  compassBtn: document.getElementById("btn-compass"),
};

function setMessage(text, isError = false) {
  els.message.hidden = false;
  els.message.textContent = String(text || "").trim();
  els.message.classList.toggle("error", isError);
}

function readCustomValhallaUrl() {
  try {
    return (localStorage.getItem(STORAGE_KEY) || "").trim();
  } catch {
    return "";
  }
}

function writeCustomValhallaUrl(value) {
  try {
    if (value) localStorage.setItem(STORAGE_KEY, value);
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    setMessage("設定を保存できませんでした。", true);
  }
}

function readRoadMode() {
  try {
    return localStorage.getItem(ROAD_MODE_KEY) === "express" ? "express" : "local";
  } catch {
    return "local";
  }
}

function writeRoadMode(mode) {
  try {
    localStorage.setItem(ROAD_MODE_KEY, mode);
  } catch {
    setMessage("高速・有料道路の設定を保存できませんでした。", true);
  }
}

function readVoiceOn() {
  try {
    return localStorage.getItem(VOICE_KEY) !== "off";
  } catch {
    return true;
  }
}

function writeVoiceOn(on) {
  try {
    localStorage.setItem(VOICE_KEY, on ? "on" : "off");
  } catch {
    /* ignore */
  }
}

function applyRoadMode(mode) {
  state.roadMode = mode === "express" ? "express" : "local";
  const express = state.roadMode === "express";
  els.roadLocal.setAttribute("aria-pressed", String(!express));
  els.roadExpress.setAttribute("aria-pressed", String(express));
  els.roadModeLabel.textContent = express
    ? "高速・有料OK（軽二輪）"
    : "高速・有料回避（下道優先）";
}

const speech = createSpeechController({
  synth: window.speechSynthesis,
  Utterance: window.SpeechSynthesisUtterance,
  AudioContext: window.AudioContext || window.webkitAudioContext,
  onStatus(text, isError) {
    if (/not-allowed|interrupted|canceled/i.test(text)) return;
    if (state.navigating) return;
    setMessage(text, isError);
  },
});

function applyVoice(on) {
  state.voiceOn = Boolean(on);
  els.voice.setAttribute("aria-pressed", String(state.voiceOn));
  els.voice.textContent = state.voiceOn ? "音声 ON" : "音声 OFF";
  writeVoiceOn(state.voiceOn);
  if (!state.voiceOn) speech.cancel();
}

function showNavNotice(text, isError = false) {
  if (state.navigating && els.rerouteBanner) {
    els.rerouteBanner.hidden = false;
    els.rerouteBanner.textContent = text;
    els.rerouteBanner.classList.toggle("error", Boolean(isError));
    return;
  }
  setMessage(text, isError);
}

function hideRerouteBanner() {
  if (!els.rerouteBanner) return;
  els.rerouteBanner.hidden = true;
  els.rerouteBanner.classList.remove("error");
}

function firstManeuverInstruction() {
  const maneuvers = state.trip?.legs?.[0]?.maneuvers || [];
  return maneuvers[1]?.instruction || maneuvers[0]?.instruction || "案内を開始します";
}

function normalizeBaseUrl(raw) {
  const value = raw.trim().replace(/\/+$/, "");
  if (!value) return "";
  if (value.startsWith("/")) return value;
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error("Valhalla URL の形式が正しくありません。");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Valhalla URL は http または https で指定してください。");
  }
  return parsed.toString().replace(/\/+$/, "");
}

function motorcycleBody(start, dest) {
  return {
    locations: [
      { lat: start.lat, lon: start.lon },
      { lat: dest.lat, lon: dest.lon },
    ],
    costing: "motorcycle",
    costing_options: {
      motorcycle: { ...ROAD_MODES[state.roadMode] },
    },
    units: "kilometers",
    language: "ja-JP",
  };
}

async function postJson(url, body, headers) {
  let response;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    response = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (err) {
    if (err && err.name === "AbortError") {
      throw new Error("ルートサーバーへの接続がタイムアウトしました。");
    }
    throw new Error("ネットワークエラー: ルートサーバーに接続できません。");
  } finally {
    clearTimeout(timer);
  }
  let payload = null;
  let rawText = "";
  try {
    rawText = await response.text();
    payload = rawText ? JSON.parse(rawText) : null;
  } catch {
    payload = null;
  }
  if (isAuthFailure(response.status, payload, rawText)) {
    throw new Error(apiErrorMessage(response.status, payload, rawText, "ルート検索に失敗しました。"));
  }
  if (!response.ok || !payload || !payload.trip) {
    const fallback =
      response.status === 404 ? "ルートが見つかりません。" : "ルート検索に失敗しました。";
    throw new Error(apiErrorMessage(response.status, payload, rawText, fallback));
  }
  return payload;
}

async function requestRoute(start, dest) {
  const custom = readCustomValhallaUrl();
  if (custom) {
    const base = custom.replace(/\/+$/, "");
    const url = base.endsWith("/route") ? base : `${base}/route`;
    return postJson(url, motorcycleBody(start, dest), {
      "Content-Type": "text/plain",
    });
  }

  try {
    return await postJson(
      "./api/route",
      {
        locations: [
          { lat: start.lat, lon: start.lon },
          { lat: dest.lat, lon: dest.lon },
        ],
        roadMode: state.roadMode,
      },
      { "Content-Type": "application/json" },
    );
  } catch (proxyError) {
    try {
      return await postJson("/valhalla/route", motorcycleBody(start, dest), {
        "Content-Type": "application/json",
      });
    } catch {
      throw proxyError;
    }
  }
}

function makeDestPin() {
  const el = document.createElement("div");
  el.className = "pin dest";
  return el;
}

function makeRiderMarker() {
  const el = document.createElement("div");
  el.className = "rider-marker";
  el.innerHTML = '<div class="rider-cone"></div><div class="rider-dot"></div>';
  return el;
}

function upsertDestMarker(lngLat) {
  if (state.markers.dest) {
    state.markers.dest.setLngLat(lngLat);
    return;
  }
  state.markers.dest = new maplibregl.Marker({ element: makeDestPin(), anchor: "bottom" })
    .setLngLat(lngLat)
    .addTo(map);
}

function upsertRiderMarker(lngLat) {
  if (!state.markers.rider) {
    state.markers.rider = new maplibregl.Marker({
      element: makeRiderMarker(),
      rotationAlignment: "map",
      pitchAlignment: "map",
    })
      .setLngLat(lngLat)
      .addTo(map);
  } else {
    state.markers.rider.setLngLat(lngLat);
  }
  if (Number.isFinite(state.heading)) {
    state.markers.rider.setRotation(state.heading);
  }
}

function clearMarker(kind) {
  if (state.markers[kind]) {
    state.markers[kind].remove();
    state.markers[kind] = null;
  }
}

function updatePinPanel() {
  if (!state.dest || state.navigating) {
    els.pinPanel.hidden = true;
    syncOverlayLayout();
    return;
  }
  els.pinPanel.hidden = !els.directionsPanel.hidden || !els.candidates.hidden;
  syncOverlayLayout();
}

function overlayPadding() {
  const height = window.innerHeight;
  const width = window.innerWidth;
  const topEl = state.navigating ? els.navBanner : els.statusBar;
  const topInset = Math.ceil(topEl.getBoundingClientRect().bottom) + 18;
  let top = topInset;
  const controlsTop = els.controls.getBoundingClientRect().top;
  const pinTop = els.pinPanel.hidden
    ? controlsTop
    : els.pinPanel.getBoundingClientRect().top;
  const directionsTop = els.directionsPanel.hidden
    ? controlsTop
    : els.directionsPanel.getBoundingClientRect().top;
  const candidateTop = els.candidates.hidden
    ? controlsTop
    : els.candidates.getBoundingClientRect().top;
  let bottom =
    Math.ceil(height - Math.min(controlsTop, pinTop, directionsTop, candidateTop)) + 28;
  const maxVertical = Math.max(120, height - 120);
  if (top + bottom > maxVertical) {
    bottom = Math.max(80, maxVertical - top);
  }
  top = Math.max(top, topInset);
  const side = Math.min(40, Math.floor(width * 0.08));
  return { top, bottom, left: side, right: side };
}

function syncOverlayLayout() {
  const controlsHeight = Math.ceil(els.controls.getBoundingClientRect().height);
  const statusHeight = Math.ceil(
    (state.navigating ? els.navBanner : els.statusBar).getBoundingClientRect().height,
  );
  document.documentElement.style.setProperty("--controls-height", `${controlsHeight}px`);
  document.documentElement.style.setProperty("--status-height", `${statusHeight}px`);
  map.resize();
}

function clearRouteGraphics({ keepState = false } = {}) {
  if (map.getLayer("route-line")) map.removeLayer("route-line");
  if (map.getLayer("route-casing")) map.removeLayer("route-casing");
  if (map.getSource("route")) map.removeSource("route");
  if (!keepState) {
    state.route = null;
    state.trip = null;
    state.coordinates = null;
    els.metrics.hidden = true;
    els.distance.textContent = "--";
    els.duration.textContent = "--";
    els.directionsPanel.hidden = true;
    els.directions.replaceChildren();
    els.toggleDirections.hidden = true;
    els.navStart.hidden = true;
    els.message.hidden = false;
  }
  syncOverlayLayout();
}

function drawRoute(geojson) {
  clearRouteGraphics({ keepState: true });
  state.route = geojson;
  map.addSource("route", { type: "geojson", data: geojson });
  map.addLayer({
    id: "route-casing",
    type: "line",
    source: "route",
    layout: { "line-cap": "round", "line-join": "round" },
    paint: { "line-color": "#1a1400", "line-width": 12 },
  });
  map.addLayer({
    id: "route-line",
    type: "line",
    source: "route",
    layout: { "line-cap": "round", "line-join": "round" },
    paint: { "line-color": "#ffe14a", "line-width": 8 },
  });
}

function fitRoute(geojson) {
  const bounds = new maplibregl.LngLatBounds();
  for (const coord of geojson.geometry.coordinates) bounds.extend(coord);
  map.fitBounds(bounds, {
    padding: overlayPadding(),
    maxZoom: 16,
    duration: 600,
  });
}

function renderDirections(trip) {
  const maneuvers = trip.legs?.[0]?.maneuvers || [];
  els.directions.replaceChildren();
  for (const step of maneuvers) {
    const li = document.createElement("li");
    const km = typeof step.length === "number" ? `（${step.length.toFixed(2)} km）` : "";
    li.textContent = `${step.instruction || "進む"}${km}`;
    els.directions.appendChild(li);
  }
  els.toggleDirections.hidden = maneuvers.length === 0;
  els.toggleDirections.textContent = "案内を表示";
  els.directionsPanel.hidden = true;
  els.message.hidden = false;
  syncOverlayLayout();
}

function applyBasemap(name) {
  state.basemap = name;
  const style = name === "gsi" ? GSI_STYLE : OSM_STYLE;
  const route = state.route;
  map.setStyle(style);
  map.once("styledata", () => {
    if (route) drawRoute(route);
    syncOverlayLayout();
  });
  els.basemapLabel.textContent = name === "gsi" ? "地理院" : "OSM";
}

function setDestination(point, label) {
  state.dest = point;
  upsertDestMarker([point.lon, point.lat]);
  els.candidates.hidden = true;
  updatePinPanel();
  map.easeTo({ center: [point.lon, point.lat], zoom: Math.max(map.getZoom(), 15), duration: 500 });
  setMessage(
    label
      ? `目的地: ${label}。ルート検索を押してください。`
      : "目的地を置きました。ルート検索を押してください。",
  );
}

function showCandidates(results) {
  els.candidateList.replaceChildren();
  for (const hit of results) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "candidate-btn";
    btn.textContent = hit.label;
    btn.addEventListener("click", () => {
      setDestination({ lat: hit.lat, lon: hit.lon }, hit.label);
    });
    els.candidateList.appendChild(btn);
  }
  els.candidates.hidden = false;
  els.pinPanel.hidden = true;
  syncOverlayLayout();
}

async function geocodeViaApi(query) {
  const response = await fetch(`./api/geocode?q=${encodeURIComponent(query)}`);
  let payload = null;
  let rawText = "";
  try {
    rawText = await response.text();
    payload = rawText ? JSON.parse(rawText) : null;
  } catch {
    payload = null;
  }
  if (isAuthFailure(response.status, payload, rawText)) {
    const err = new Error(apiErrorMessage(response.status, payload, rawText, "住所検索に失敗しました。"));
    err.status = response.status;
    throw err;
  }
  if (response.status === 404 && payload?.error) {
    throw new Error(payload.error);
  }
  if (!response.ok) {
    const err = new Error(apiErrorMessage(response.status, payload, rawText, "住所検索に失敗しました。"));
    err.status = response.status;
    throw err;
  }
  return payload;
}

async function geocodeViaGsiFallback(query) {
  const normalized = normalizeJapaneseAddress(query);
  for (const candidate of buildGeocodeQueries(normalized)) {
    const response = await fetch(
      `https://msearch.gsi.go.jp/address-search/AddressSearch?q=${encodeURIComponent(candidate)}`,
    );
    if (!response.ok) continue;
    const results = parseGsiResults(await response.json());
    if (results.length) {
      return { results, normalized, matchedQuery: candidate };
    }
  }
  throw new Error("住所が見つかりませんでした。番地まで入れて再度お試しください。");
}

async function searchDestinationAddress() {
  const query = els.destQuery.value.trim();
  if (!query) {
    setMessage("目的地の住所を入力してください。", true);
    return;
  }
  els.geocode.disabled = true;
  setMessage("住所を検索しています…");
  try {
    let payload;
    try {
      payload = await geocodeViaApi(query);
    } catch (err) {
      if (err.status && err.status !== 404) throw err;
      payload = await geocodeViaGsiFallback(query);
    }
    const results = payload.results || [];
    if (!results.length) {
      throw new Error("住所が見つかりませんでした。");
    }
    if (results.length === 1) {
      setDestination({ lat: results[0].lat, lon: results[0].lon }, results[0].label);
      return;
    }
    showCandidates(results);
    setMessage("候補が複数あります。目的地を選んでください。");
  } catch (err) {
    setMessage(err.message || "住所検索に失敗しました。", true);
  } finally {
    els.geocode.disabled = false;
  }
}

function applyGpsFix(fix) {
  if (!isUsableGpsFix(fix.accuracy)) return;
  const point = { lat: fix.lat, lon: fix.lon };
  state.gps = point;
  state.start = point;
  state.gpsAccuracy = Number.isFinite(fix.accuracy) ? fix.accuracy : state.gpsAccuracy;
  state.gpsSpeed = Number.isFinite(fix.speed) ? fix.speed : state.gpsSpeed;
  state.gpsHeading = Number.isFinite(fix.heading) ? fix.heading : state.gpsHeading;
  if (Number.isFinite(fix.compass)) state.compassHeading = fix.compass;
  upsertRiderMarker([point.lon, point.lat]);
  updateHeading();
  if (state.navigating) updateNavigation();
  else updatePinPanel();
}

function updateHeading() {
  const chosen = chooseHeading({
    gpsHeading: state.gpsHeading,
    gpsSpeed: state.gpsSpeed,
    compassHeading: state.compassHeading,
  });
  if (Number.isFinite(state.gpsSpeed) && state.gpsSpeed >= 1.5 && Number.isFinite(state.gpsHeading)) {
    state.heading = normalizeHeading(state.gpsHeading);
  } else {
    state.heading = smoothHeading(state.heading, chosen, 0.4);
  }
  els.headingReadout.textContent = formatHeading(state.heading);
  if (Number.isFinite(state.heading)) {
    els.compassDial.style.transform = `rotate(${-state.heading}deg)`;
    if (state.markers.rider) state.markers.rider.setRotation(state.heading);
  }
}

function speak(text, { immediate = false, chime = false } = {}) {
  if (!state.voiceOn || !text) {
    if (chime) speech.playChime();
    return;
  }
  if (chime) speech.playChime();
  if (immediate) speech.speakImmediate(text);
  else speech.speak(text);
}

function followRider() {
  if (!state.navigating || !state.follow || !state.gps) return;
  const bearing = state.headUp && Number.isFinite(state.heading) ? state.heading : 0;
  map.easeTo({
    center: [state.gps.lon, state.gps.lat],
    bearing,
    zoom: Math.max(map.getZoom(), 16.2),
    duration: 350,
    essential: true,
  });
}

async function requestWakeLock() {
  if (!navigator.wakeLock || !state.navigating) return;
  try {
    state.wakeLock = await navigator.wakeLock.request("screen");
  } catch {
    state.wakeLock = null;
  }
}

function releaseWakeLock() {
  if (state.wakeLock) {
    state.wakeLock.release().catch(() => {});
    state.wakeLock = null;
  }
}

function remainingSeconds(remainingM) {
  if (!state.coordinates?.length) return 0;
  const cum = cumulativeDistances(state.coordinates);
  const totalM = cum[cum.length - 1] || 0;
  const totalSec = Number(state.trip?.summary?.time) || 0;
  if (!totalM || !totalSec) return 0;
  return totalSec * (remainingM / totalM);
}

function updateNavBanner(progress, nextManeuver) {
  const arrow = maneuverArrow(nextManeuver?.type);
  els.navArrow.dataset.dir = arrow;
  els.navArrow.textContent = ARROW_GLYPH[arrow] || "↑";
  els.navCountdown.textContent = formatCountdown(progress.distanceToNextM);
  els.navInstruction.textContent = nextManeuver?.instruction || "進んでください";
  const km = (progress.remainingM / 1000).toFixed(1);
  const minutes = Math.max(1, Math.round(remainingSeconds(progress.remainingM) / 60));
  els.navRemaining.textContent = `残り ${km} km ・ ${minutes} 分`;
  els.navEta.textContent = formatEta(remainingSeconds(progress.remainingM));
  els.distance.textContent = km;
  els.duration.textContent = String(minutes);
}

async function rerouteFromCurrent({ manual = false } = {}) {
  if (!state.navigating) return;
  if (!state.gps || !state.dest) {
    showNavNotice("現在地または目的地が無いため再検索できません。", true);
    return;
  }
  const begun = beginReroute(state.reroute, Date.now(), { manual });
  state.reroute = begun.controller;
  if (!begun.started) return;
  showNavNotice("ルート再検索中…");
  speak("ルートを再検索します", { chime: true });
  try {
    await searchRoute({ silent: true });
    state.spoken = {};
    hideRerouteBanner();
    showNavNotice("リルートしました");
    speak(`リルートしました。${firstManeuverInstruction()}`, { chime: true });
    updateNavigation();
    setTimeout(() => {
      if (els.rerouteBanner && els.rerouteBanner.textContent === "リルートしました") {
        hideRerouteBanner();
      }
    }, 4000);
  } catch (err) {
    showNavNotice(err.message || "リルートに失敗しました。", true);
  } finally {
    state.reroute = finishReroute(state.reroute);
    state.offRoute = createOffRouteTracker();
  }
}

function updateNavigation() {
  if (!state.navigating || !state.gps || !state.coordinates || !state.trip) return;
  const projected = projectToPolyline(state.gps, state.coordinates);
  const maneuvers = state.trip.legs?.[0]?.maneuvers || [];
  const progress = maneuverProgress(maneuvers, state.coordinates, projected.distanceAlongM);
  const nextManeuver = maneuvers[progress.nextIndex] || maneuvers[progress.index];
  updateNavBanner(progress, nextManeuver);

  const cueKey = String(progress.nextIndex);
  state.spoken[cueKey] ||= { far: false, near: false };
  if (shouldSpeakCue(progress.distanceToNextM, state.spoken[cueKey].far, 250) && progress.distanceToNextM > 50) {
    state.spoken[cueKey].far = true;
    speak(`${formatCountdown(progress.distanceToNextM)}、${nextManeuver?.instruction || "進んでください"}`, { chime: true });
  }
  if (shouldSpeakCue(progress.distanceToNextM, state.spoken[cueKey].near, 50)) {
    state.spoken[cueKey].near = true;
    speak(nextManeuver?.instruction || "まもなく曲がります", { chime: true });
  }

  const destDistanceM = state.dest ? haversineMeters(state.gps, state.dest) : Infinity;
  const onRoute = projected.distanceM <= OFF_ROUTE_THRESHOLD_M;
  if (onRoute && destDistanceM <= 35 && (progress.arrived || projected.remainingM <= 25)) {
    els.navInstruction.textContent = "目的地に到着しました";
    speak("目的地に到着しました");
    stopNavigation("目的地に到着しました。");
    return;
  }

  const off = updateOffRouteTracker(state.offRoute, projected.distanceM, Date.now());
  state.offRoute = off.tracker;
  if (off.shouldReroute) rerouteFromCurrent();
  followRider();
}

function announceNavigationStart() {
  speech.unlock();
  speech.playChime();
  if (!state.voiceOn) return;
  speak(`ナビを開始します。${firstManeuverInstruction()}`, { immediate: true });
}

function setNavUi(active) {
  state.navigating = active;
  document.body.classList.toggle("navigating", active);
  els.navBanner.hidden = !active;
  els.navControls.hidden = !active;
  els.planControls.hidden = active;
  els.destSearch.hidden = active;
  els.metrics.hidden = active || !state.route;
  els.directionsPanel.hidden = true;
  els.candidates.hidden = true;
  els.pinPanel.hidden = true;
  els.toggleDirections.hidden = active || !state.trip;
  if (active) els.message.hidden = true;
  syncOverlayLayout();
}

async function startNavigation() {
  if (!state.route || !state.trip || !state.dest) {
    setMessage("先にルート検索をしてください。", true);
    return;
  }
  const start = await ensureGpsStart();
  if (!start) return;
  startGpsWatch();
  await enableCompass();
  state.follow = true;
  state.headUp = true;
  state.spoken = {};
  state.offRoute = createOffRouteTracker();
  state.reroute = createRerouteController();
  els.orient.textContent = "ヘッドアップ";
  hideRerouteBanner();
  setNavUi(true);
  requestWakeLock();
  updateNavigation();
}

function stopNavigation(message) {
  setNavUi(false);
  releaseWakeLock();
  map.easeTo({ bearing: 0, duration: 400 });
  updatePinPanel();
  if (state.route) {
    els.metrics.hidden = false;
    requestAnimationFrame(() => fitRoute(state.route));
  }
  if (message) setMessage(message);
  else setMessage("ナビを終了しました。");
}

function acquireGpsOnce() {
  return new Promise((resolve) => {
    if (SIM_MODE && state.gps) {
      resolve(state.gps);
      return;
    }
    if (!navigator.geolocation) {
      setMessage("この端末では現在地を取得できません。", true);
      resolve(null);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        applyGpsFix({
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
          speed: pos.coords.speed,
          heading: pos.coords.heading,
          accuracy: pos.coords.accuracy,
        });
        resolve(state.gps);
      },
      () => {
        setMessage("現在地を取得できませんでした。位置情報を許可してください。", true);
        resolve(null);
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 3000 },
    );
  });
}

async function ensureGpsStart() {
  if (state.gps) {
    state.start = { ...state.gps };
    return state.start;
  }
  setMessage("現在地を取得しています…");
  return acquireGpsOnce();
}

function startGpsWatch() {
  if (SIM_MODE) return;
  if (!navigator.geolocation) return;
  if (state.watchId != null) return;
  state.watchId = navigator.geolocation.watchPosition(
    (pos) => {
      applyGpsFix({
        lat: pos.coords.latitude,
        lon: pos.coords.longitude,
        speed: pos.coords.speed,
        heading: pos.coords.heading,
        accuracy: pos.coords.accuracy,
      });
    },
    () => {
      state.watchId = null;
    },
    { enableHighAccuracy: true, maximumAge: 1000, timeout: 15000 },
  );
}

function screenAngle() {
  if (screen.orientation && Number.isFinite(screen.orientation.angle)) {
    return screen.orientation.angle;
  }
  return Number(window.orientation) || 0;
}

function onOrientation(event) {
  const heading = compassHeadingFromOrientation(event, screenAngle());
  if (heading == null) return;
  state.compassHeading = heading;
  updateHeading();
  if (state.navigating) followRider();
}

async function enableCompass() {
  try {
    if (typeof DeviceOrientationEvent !== "undefined" && DeviceOrientationEvent.requestPermission) {
      const result = await DeviceOrientationEvent.requestPermission();
      if (result !== "granted") {
        setMessage("方位センサーの許可がありません。GPSの進行方向を使います。", true);
        return false;
      }
    }
  } catch {
    setMessage("方位センサーを開始できませんでした。", true);
    return false;
  }
  window.addEventListener("deviceorientationabsolute", onOrientation, true);
  window.addEventListener("deviceorientation", onOrientation, true);
  els.compassBtn.textContent = "方位OK";
  return true;
}

async function searchRoute({ silent = false } = {}) {
  const start = await ensureGpsStart();
  if (!start) {
    throw new Error("現在地を取得できませんでした。");
  }
  if (!state.dest) {
    throw new Error("目的地を指定してください。地図タップか住所検索が使えます。");
  }
  if (!silent) {
    els.route.disabled = true;
    setMessage(
      state.roadMode === "express"
        ? "155cc向けルートを検索しています（高速・有料OK）…"
        : "155cc向けルートを検索しています（下道優先）…",
    );
  }
  try {
    const payload = await requestRoute(start, state.dest);
    const trip = payload.trip;
    const shape = trip.legs?.[0]?.shape;
    const geometry = decodePolyline6(shape);
    const geojson = { type: "Feature", properties: {}, geometry };
    state.trip = trip;
    state.coordinates = geometry.coordinates;
    state.route = geojson;
    drawRoute(geojson);
    const km = Number(trip.summary?.length);
    const minutes = Math.max(1, Math.round(Number(trip.summary?.time || 0) / 60));
    els.metrics.hidden = state.navigating;
    els.distance.textContent = Number.isFinite(km) ? km.toFixed(1) : "--";
    els.duration.textContent = Number.isFinite(minutes) ? String(minutes) : "--";
    renderDirections(trip);
    els.navStart.hidden = false;
    if (!state.navigating) {
    requestAnimationFrame(() => {
      syncOverlayLayout();
      requestAnimationFrame(() => fitRoute(geojson));
    });
    }
    if (!silent) {
      const highway =
        state.roadMode === "local" && trip.summary?.has_highway
          ? " 高速道路区間が含まれる可能性があります。"
          : "";
      setMessage(`ルートを表示しました。ナビ開始を押せます。${highway}`.trim());
    }
    return payload;
  } catch (err) {
    if (!silent) clearRouteGraphics();
    throw err;
  } finally {
    els.route.disabled = false;
  }
}

const map = new maplibregl.Map({
  container: "map",
  style: OSM_STYLE,
  center: NISHI_FUNABASHI,
  zoom: 13,
  attributionControl: true,
});

map.on("load", () => {
  syncOverlayLayout();
});

map.on("click", (event) => {
  if (state.navigating) return;
  const point = { lat: event.lngLat.lat, lon: event.lngLat.lng };
  setDestination(point);
});

map.on("dragstart", () => {
  if (!state.navigating) return;
  state.follow = false;
});

els.locate.addEventListener("click", async () => {
  setMessage("現在地を取得しています…");
  const point = await acquireGpsOnce();
  if (!point) return;
  startGpsWatch();
  state.follow = true;
  map.flyTo({ center: [point.lon, point.lat], zoom: 15, duration: 700 });
  updatePinPanel();
  setMessage("現在地を更新しました。出発地は常に現在地です。");
});

els.roadLocal.addEventListener("click", () => {
  applyRoadMode("local");
  writeRoadMode("local");
  setMessage("下道優先です。高速・有料道路を避けて検索します。");
});

els.roadExpress.addEventListener("click", () => {
  applyRoadMode("express");
  writeRoadMode("express");
  setMessage("高速・有料OKです。軽二輪として高速道路も使えます。");
});

els.route.addEventListener("click", async () => {
  try {
    await searchRoute();
  } catch (err) {
    setMessage(err.message || "ルート検索に失敗しました。", true);
  }
});

els.navStart.addEventListener("click", () => {
  announceNavigationStart();
  startNavigation();
});

els.navStop.addEventListener("click", () => {
  stopNavigation();
});

els.orient.addEventListener("click", () => {
  state.headUp = !state.headUp;
  els.orient.textContent = state.headUp ? "ヘッドアップ" : "ノースアップ";
  followRider();
});

els.recenter.addEventListener("click", () => {
  state.follow = true;
  followRider();
});

els.voice.addEventListener("click", () => {
  const next = !state.voiceOn;
  if (next) {
    speech.unlock();
    speech.playChime();
  }
  applyVoice(next);
  if (next) speak("音声案内をオンにしました", { immediate: true });
});

els.reroute.addEventListener("click", () => {
  speech.unlock();
  rerouteFromCurrent({ manual: true });
});

els.voiceTest.addEventListener("click", () => {
  speech.unlock();
  speech.playChime();
  const previous = state.voiceOn;
  if (!previous) applyVoice(true);
  speak("音声案内のテストです", { immediate: true });
  setMessage("音声テストを再生しました。聞こえない場合は端末の音量を確認してください。");
});

els.compassBtn.addEventListener("click", () => {
  enableCompass();
});

els.toggleDirections.addEventListener("click", () => {
  const open = els.directionsPanel.hidden;
  els.directionsPanel.hidden = !open;
  els.toggleDirections.textContent = open ? "案内を閉じる" : "案内を表示";
  updatePinPanel();
  requestAnimationFrame(() => {
    syncOverlayLayout();
    if (state.route && !open) fitRoute(state.route);
  });
});

els.basemap.addEventListener("click", () => {
  applyBasemap(state.basemap === "osm" ? "gsi" : "osm");
});

els.clearPins.addEventListener("click", () => {
  state.dest = null;
  clearMarker("dest");
  clearRouteGraphics();
  updatePinPanel();
  setMessage("目的地を消しました。地図タップか住所検索で指定してください。");
});

els.destSearch.addEventListener("submit", (event) => {
  event.preventDefault();
  searchDestinationAddress();
});

els.clearQuery.addEventListener("click", () => {
  els.destQuery.value = "";
  els.destQuery.focus();
});

els.paste.addEventListener("click", async () => {
  try {
    if (!navigator.clipboard || !navigator.clipboard.readText) {
      throw new Error("clipboard unavailable");
    }
    const text = await navigator.clipboard.readText();
    if (!text) {
      setMessage("クリップボードが空です。入力欄を長押しして貼り付けできます。", true);
      return;
    }
    els.destQuery.value = text.trim();
    setMessage("住所を貼り付けました。検索を押してください。");
  } catch {
    setMessage("貼り付けできませんでした。入力欄を長押しして貼り付けてください。", true);
    els.destQuery.focus();
  }
});

els.settings.addEventListener("click", () => {
  els.urlInput.value = readCustomValhallaUrl();
  els.settingsPanel.hidden = false;
});

els.closeSettings.addEventListener("click", () => {
  els.settingsPanel.hidden = true;
});

els.saveSettings.addEventListener("click", () => {
  try {
    const normalized = normalizeBaseUrl(els.urlInput.value);
    writeCustomValhallaUrl(normalized);
    els.settingsPanel.hidden = true;
    setMessage(
      normalized
        ? `Valhalla URL を保存しました: ${normalized}`
        : "既定のルート検索（サーバー経由）に戻しました。",
    );
  } catch (err) {
    setMessage(err.message, true);
  }
});

els.resetSettings.addEventListener("click", () => {
  writeCustomValhallaUrl("");
  els.urlInput.value = "";
  els.settingsPanel.hidden = true;
  setMessage(`既定に戻しました（${DEFAULT_PUBLIC_VALHALLA}）。`);
});

window.BikeNaviSim = {
  setFix(fix) {
    applyGpsFix(fix);
  },
  setCompass(heading) {
    state.compassHeading = heading;
    updateHeading();
  },
  getState() {
    return {
      navigating: state.navigating,
      heading: state.heading,
      dest: state.dest,
      start: state.start,
      follow: state.follow,
      headUp: state.headUp,
      bearing: map.getBearing(),
      zoom: map.getZoom(),
    };
  },
};

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") requestWakeLock();
});

applyRoadMode(readRoadMode());
applyVoice(readVoiceOn());
window.addEventListener("resize", () => syncOverlayLayout());
startGpsWatch();
if (!SIM_MODE) acquireGpsOnce();

if ("serviceWorker" in navigator) {
  const hadController = Boolean(navigator.serviceWorker.controller);
  let refreshing = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadController || refreshing) return;
    refreshing = true;
    window.location.reload();
  });
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").then((registration) => {
      registration.update().catch(() => {});
    }).catch(() => {});
  });
}
