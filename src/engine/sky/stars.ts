/**
 * Star catalogue as compiled by scripts/build-starfield.mjs, and how a star looks.
 * The data is pure astronomy; appearance (size, opacity, colour) is decided here so it can
 * be tuned without recompiling.
 *
 * One catalogue serves every scene: the whole sky, unpacked once per page (`loadStars` caches
 * by file), and each scene projects it with its own camera.
 */
import { eclipticToEquatorial } from "./horizon"

export interface StarfieldFile {
  source: string
  frame: string
  limit: number
  count: number
  fields: string[]
  /** Flat: [lon (0.01°), lat (0.01°), V (0.01 mag), B−V (0.01 mag) or null, ...], brightest first. */
  stars: (number | null)[]
}

export interface Stars {
  /** Faintest magnitude in the data. */
  limit: number
  count: number
  /** J2000 ecliptic longitude and latitude, radians. */
  lon: Float32Array
  lat: Float32Array
  /** Visual magnitude. */
  mag: Float32Array
  /** B−V colour index (0.65, the Sun's, where the catalogue has none). */
  bv: Float32Array
  /** CSS colour per star. */
  colour: string[]
  /** J2000 equatorial unit vectors: x to the equinox, z to the north celestial pole. */
  x: Float32Array
  y: Float32Array
  z: Float32Array
}

const DEG = Math.PI / 180

const cache = new WeakMap<StarfieldFile, Stars>()

/** Unpack the compiled file. Cached: every scene importing the same file shares one copy. */
export function loadStars(file: StarfieldFile): Stars {
  const hit = cache.get(file)
  if (hit) return hit
  const n = file.count
  const lon = new Float32Array(n)
  const lat = new Float32Array(n)
  const mag = new Float32Array(n)
  const bvs = new Float32Array(n)
  const x = new Float32Array(n)
  const y = new Float32Array(n)
  const z = new Float32Array(n)
  const colour: string[] = []
  for (let i = 0; i < n; i++) {
    const [l, b, v, bv] = file.stars.slice(i * 4, i * 4 + 4)
    lon[i] = ((l ?? 0) / 100) * DEG
    lat[i] = ((b ?? 0) / 100) * DEG
    mag[i] = (v ?? 0) / 100
    bvs[i] = bv === null || bv === undefined ? 0.65 : bv / 100
    colour.push(bvToColour(bvs[i]))
    ;[x[i], y[i], z[i]] = eclipticToEquatorial(lon[i], lat[i])
  }
  const stars = { limit: file.limit, count: n, lon, lat, mag, bv: bvs, colour, x, y, z }
  cache.set(file, stars)
  return stars
}

/**
 * B−V colour index → approximate RGB of a blackbody at the star's temperature.
 * Temperature: Ballesteros (2012). Blackbody → RGB: Tanner Helland's fit.
 */
export function bvToColour(bv: number): string {
  const b = Math.max(-0.4, Math.min(2.0, bv))
  const T = 4600 * (1 / (0.92 * b + 1.7) + 1 / (0.92 * b + 0.62))
  const t = T / 100
  const clamp = (x: number) => Math.round(Math.max(0, Math.min(255, x)))
  const r = t <= 66 ? 255 : 329.698727446 * Math.pow(t - 60, -0.1332047592)
  const g = t <= 66 ? 99.4708025861 * Math.log(t) - 161.1195681661 : 288.1221695283 * Math.pow(t - 60, -0.0755148492)
  const bl = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307
  return `rgb(${clamp(r)} ${clamp(g)} ${clamp(bl)})`
}

/**
 * Dot radius (CSS px) and opacity for a magnitude. Flux relative to the faintest star kept,
 * f = 10^(−0.4 (m − limit)), compressed with small powers: the eye sees brightness roughly
 * logarithmically, and a few-pixel dot should already read as "very bright".
 */
export function starLook(mag: number, limit: number, size = 1, brightness = 1) {
  const f = Math.pow(10, -0.4 * (mag - limit))
  return {
    r: 0.5 * size * Math.pow(f, 0.18),
    alpha: Math.min(1, 0.25 * brightness * Math.pow(f, 0.25)),
  }
}
