import { daysSinceJ2000, sunGeocentric } from "./ephemeris"

/**
 * The sky as seen from a place on the Earth: sidereal time, local directions (east, north, up)
 * of the stars and the Sun, and a projection for drawings that look out at the horizon.
 *
 * Positions stay in the J2000 frame of the star catalogue and the ephemeris; the ~0.35°
 * of precession since then is far below what a drawing shows.
 */

const DEG = Math.PI / 180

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
export function eclipticToEquatorial(lon: number, lat: number): [number, number, number] {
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
  const cH = x * f.cosT + y * f.sinT // cos δ cos H
  const sH = x * f.sinT - y * f.cosT // cos δ sin H
  return [-sH, f.cosP * z - f.sinP * cH, f.sinP * z + f.cosP * cH]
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

export const altAz = ([e, n, u]: ENU) => ({ alt: Math.asin(Math.max(-1, Math.min(1, u))), az: Math.atan2(e, n) })

export const fromAltAz = (alt: number, az: number): ENU => [Math.cos(alt) * Math.sin(az), Math.cos(alt) * Math.cos(az), Math.sin(alt)]

/** A drawing of the sky above a level horizon: screen position ↔ direction. */
export interface HorizonProjection {
  /** Screen y of the horizon. */
  horizon: number
  toScreen(d: ENU): [number, number]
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
 */
export function horizonMercator(o: { azimuth: number; pxPerRad: number; x0: number; horizon: number; vScale?: number; centreX?: number }): HorizonProjection {
  const ky = o.pxPerRad * (o.vScale ?? 1)
  const c = ((o.centreX ?? o.x0) - o.x0) / o.pxPerRad // the centre's azimuth, from `azimuth`
  return {
    horizon: o.horizon,
    toScreen: (d) => {
      const { alt, az } = altAz(d)
      const a = Math.min(alt, 89.5 * DEG)
      return [o.x0 + (c + wrap(az - o.azimuth - c)) * o.pxPerRad, o.horizon - ky * Math.log(Math.tan(Math.PI / 4 + a / 2))]
    },
    fromScreen: (x, y) => fromAltAz(2 * Math.atan(Math.exp((o.horizon - y) / ky)) - Math.PI / 2, o.azimuth + (x - o.x0) / o.pxPerRad),
  }
}

/** Mercator height of an altitude, in units of the scale: y = horizon − scale · mercatorY(alt). */
export const mercatorY = (alt: number) => Math.log(Math.tan(Math.PI / 4 + alt / 2))
