import { clamp } from "../anim"
import { DEG, type Vec3 } from "../math"
import { daysSinceJ2000, sunGeocentric } from "./ephemeris"

/**
 * The sky as seen from a place on the Earth: sidereal time, local directions (east, north, up)
 * of the stars and the Sun, and a projection for drawings that look out at the horizon.
 *
 * Positions stay in the J2000 frame of the star catalogue and the ephemeris; the ~0.35°
 * of precession since then is far below what a drawing shows.
 */

/** Obliquity of the ecliptic at J2000. */
export const OBLIQUITY = 23.4392911 * DEG

/** Latitude and longitude in degrees (east positive). */
export interface Site {
  lat: number
  lon: number
}

/** A direction as [east, north, up], a unit vector. */
export type ENU = [number, number, number]

/** Greenwich mean sidereal time in radians. */
export const gmst = (date: Date | number) => ((280.46061837 + 360.98564736629 * daysSinceJ2000(date)) % 360) * DEG

/** Ecliptic longitude and latitude (radians) → equatorial unit vector (x to the equinox, z to the pole). */
export function eclipticToEquatorial(lon: number, lat: number): Vec3 {
  const x = Math.cos(lat) * Math.cos(lon)
  const y = Math.cos(lat) * Math.sin(lon)
  const z = Math.sin(lat)
  const c = Math.cos(OBLIQUITY)
  const s = Math.sin(OBLIQUITY)
  return [x, y * c - z * s, y * s + z * c]
}

/**
 * An equatorial unit vector as seen from latitude `lat` (radians) at local sidereal time `lst`
 * (radians). No trigonometry per star: precompute sin/cos of lat and lst once per frame with
 * `localFrame` and call this in the loop.
 */
export function toENU(x: number, y: number, z: number, f: LocalFrame): ENU {
  return toENUInto(x, y, z, f, [0, 0, 0])
}

/** `toENU` writing into `out` (returned): no allocation, for loops over many stars. */
export function toENUInto(x: number, y: number, z: number, f: LocalFrame, out: ENU): ENU {
  const cH = x * f.cosT + y * f.sinT // cos δ cos H
  const sH = x * f.sinT - y * f.cosT // cos δ sin H
  out[0] = -sH
  out[1] = f.cosP * z - f.sinP * cH
  out[2] = f.sinP * z + f.cosP * cH
  return out
}

export interface LocalFrame {
  sinT: number
  cosT: number
  sinP: number
  cosP: number
}

/** Rotation from equatorial coordinates to the local horizon at a place and time. */
export function localFrame(date: Date | number, site: Site): LocalFrame {
  const lst = gmst(date) + site.lon * DEG
  const phi = site.lat * DEG
  return { sinT: Math.sin(lst), cosT: Math.cos(lst), sinP: Math.sin(phi), cosP: Math.cos(phi) }
}

/** Where the Sun is in the local sky. Altitude and azimuth in radians (azimuth from north, towards east). */
export function sunLocal(date: Date | number, site: Site) {
  const [x, y, z] = eclipticToEquatorial(sunGeocentric(daysSinceJ2000(date)).lon, 0)
  const enu = toENU(x, y, z, localFrame(date, site))
  return { enu, ...altAz(enu) }
}

export const altAz = ([e, n, u]: ENU) => ({ alt: Math.asin(clamp(u, -1, 1)), az: Math.atan2(e, n) })

export const fromAltAz = (alt: number, az: number): ENU => [Math.cos(alt) * Math.sin(az), Math.cos(alt) * Math.cos(az), Math.sin(alt)]

/** A drawing of the sky above a level horizon: screen position ↔ direction. */
export interface HorizonProjection {
  /** Screen y of the horizon. */
  horizon: number
  /** Changes exactly when the mapping does: for caches of anything computed from it. */
  key: string
  /** Screen px per radian of azimuth, where x is proportional to azimuth (as in `horizonMercator`). */
  pxPerRad?: number
  toScreen(d: ENU): [number, number]
  /** `toScreen` for a direction given as components, writing into `out` (returned): no allocation. */
  toScreenInto(e: number, n: number, u: number, out: [number, number]): [number, number]
  fromScreen(x: number, y: number): ENU
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

/**
 * Mercator about the horizon: azimuth maps linearly to x, and altitude to y through
 * ln tan(45° + alt/2). The horizon is a straight line, shapes are kept locally (it is
 * conformal), and high stars like the pole crowd in instead of flying off as they would
 * through a pinhole. `vScale` < 1 squeezes the sky vertically, to bring the pole down.
 * Azimuth `azimuth` is at screen x `x0`. The full turn of azimuth is laid out across 360° of
 * width centred on `centreX` (default `x0`): give the middle of the screen, so that on a very
 * wide one the seam, where directions jump to the other end, stays off both edges.
 * Altitudes are clamped to ±89.5° (the poles of the projection are at infinity).
 */
export function horizonMercator(o: { azimuth: number; pxPerRad: number; x0: number; horizon: number; vScale?: number; centreX?: number }): HorizonProjection {
  const ky = o.pxPerRad * (o.vScale ?? 1)
  const c = ((o.centreX ?? o.x0) - o.x0) / o.pxPerRad // the centre's azimuth, from `azimuth`
  const toScreenInto = (e: number, n: number, u: number, out: [number, number]): [number, number] => {
    // ln tan(45° + alt/2) = atanh(sin alt): straight from the up component, no trigonometry.
    const s = clamp(u, -U_MAX, U_MAX)
    out[0] = o.x0 + (c + wrap(Math.atan2(e, n) - o.azimuth - c)) * o.pxPerRad
    out[1] = o.horizon - ky * 0.5 * Math.log((1 + s) / (1 - s))
    return out
  }
  return {
    horizon: o.horizon,
    key: `mercator ${o.azimuth} ${o.pxPerRad} ${o.x0} ${o.horizon} ${ky} ${c}`,
    pxPerRad: o.pxPerRad,
    toScreen: (d) => toScreenInto(d[0], d[1], d[2], [0, 0]),
    toScreenInto,
    fromScreen: (x, y) => fromAltAz(2 * Math.atan(Math.exp((o.horizon - y) / ky)) - Math.PI / 2, o.azimuth + (x - o.x0) / o.pxPerRad),
  }
}

const U_MAX = Math.sin(89.5 * DEG)

/** Mercator height of an altitude, in units of the scale: y = horizon − scale · mercatorY(alt). */
export const mercatorY = (alt: number) => Math.log(Math.tan(Math.PI / 4 + alt / 2))
