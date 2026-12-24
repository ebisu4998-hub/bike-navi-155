/**
 * Valhalla polyline codec (precision 6, factor 1e6).
 * GeoJSON coordinates are [longitude, latitude].
 */

export const POLYLINE6_FACTOR = 1e6;

function decodeSigned(encoded, state) {
  let result = 0;
  let shift = 0;
  let byte;
  do {
    if (state.index >= encoded.length) {
      throw new Error("polyline truncated");
    }
    byte = encoded.charCodeAt(state.index++) - 63;
    result |= (byte & 0x1f) << shift;
    shift += 5;
  } while (byte >= 0x20);
  return result & 1 ? ~(result >> 1) : result >> 1;
}

function encodeSigned(value) {
  let n = value < 0 ? ~(value << 1) : value << 1;
  let out = "";
  while (n >= 0x20) {
    out += String.fromCharCode((0x20 | (n & 0x1f)) + 63);
    n >>= 5;
  }
  out += String.fromCharCode(n + 63);
  return out;
}

/**
 * Decode a Valhalla precision-6 encoded polyline into a GeoJSON LineString.
 * @param {string} encoded
 * @returns {{ type: "LineString", coordinates: [number, number][] }}
 */
export function decodePolyline6(encoded) {
  if (typeof encoded !== "string" || encoded.length === 0) {
    throw new Error("polyline empty");
  }
  const coordinates = [];
  const state = { index: 0 };
  let lat = 0;
  let lon = 0;
  while (state.index < encoded.length) {
    lat += decodeSigned(encoded, state);
    lon += decodeSigned(encoded, state);
    coordinates.push([lon / POLYLINE6_FACTOR, lat / POLYLINE6_FACTOR]);
  }
  if (coordinates.length < 2) {
    throw new Error("polyline too short");
  }
  return { type: "LineString", coordinates };
}

/**
 * Encode GeoJSON [lon, lat] pairs as a precision-6 polyline.
 * Used by tests to round-trip Kanto coordinates.
 * @param {[number, number][]} coordinates
 * @returns {string}
 */
export function encodePolyline6(coordinates) {
  let lastLat = 0;
  let lastLon = 0;
  let out = "";
  for (const [lon, lat] of coordinates) {
    const latE = Math.round(lat * POLYLINE6_FACTOR);
    const lonE = Math.round(lon * POLYLINE6_FACTOR);
    out += encodeSigned(latE - lastLat);
    out += encodeSigned(lonE - lastLon);
    lastLat = latE;
    lastLon = lonE;
  }
  return out;
}
