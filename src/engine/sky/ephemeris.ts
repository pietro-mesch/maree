import { DEG } from "../math"

/**
 * Where the Sun and Moon are, for a real date. Low-precision formulas from the Astronomical
 * Almanac (Sun ~0.01°, Moon ~0.3° in longitude), good for drawings, not for navigation.
 *
 * Results are ecliptic longitudes referred to the J2000 equinox, the same frame as the
 * compiled starfield, so bodies line up with the real stars. Latitudes (the Moon's orbit is
 * tilted ~5°) are dropped: everything is projected onto the plane of the ecliptic.
 */

const J2000_MS = Date.UTC(2000, 0, 1, 12) // JD 2451545.0
const DAY_MS = 86_400_000

export const AU_KM = 149_597_870.7
export const EARTH_RADIUS_KM = 6371

/** Days since J2000.0 (2000-01-01 12:00 TT, ignoring the ~1 min TT−UTC difference). */
export const daysSinceJ2000 = (date: Date | string | number) => (new Date(date).getTime() - J2000_MS) / DAY_MS

/** The date `days` after `epoch`. */
export const dateAfter = (epoch: Date | string | number, days: number) => new Date(new Date(epoch).getTime() + days * DAY_MS)

const sinD = (x: number) => Math.sin(x * DEG)
const cosD = (x: number) => Math.cos(x * DEG)

/** Mean longitudes are of the equinox of date; precession moves it 1.397° per century. */
const toJ2000 = (lonDeg: number, n: number) => lonDeg - 1.3970 * (n / 36525)

export interface EclipticPosition {
  /** Ecliptic longitude, J2000, radians (not wrapped: it grows steadily with time). */
  lon: number
  /** Distance in km. */
  dist: number
  /** Ecliptic latitude, radians (the Moon only; the Sun's is zero). */
  lat?: number
}

/** The Sun as seen from the Earth, `n` days after J2000. */
export function sunGeocentric(n: number): EclipticPosition {
  const L = 280.46 + 0.9856474 * n // mean longitude
  const g = 357.528 + 0.9856003 * n // mean anomaly
  const lon = L + 1.915 * sinD(g) + 0.02 * sinD(2 * g)
  const R = 1.00014 - 0.01671 * cosD(g) - 0.00014 * cosD(2 * g) // AU
  return { lon: toJ2000(lon, n) * DEG, dist: R * AU_KM }
}

/** The Earth (strictly, the Earth–Moon barycentre) as seen from the Sun, `n` days after J2000. */
export function earthHeliocentric(n: number): EclipticPosition {
  const s = sunGeocentric(n)
  return { lon: s.lon + Math.PI, dist: s.dist }
}

/** The Moon as seen from the Earth's centre, `n` days after J2000. */
export function moonGeocentric(n: number): EclipticPosition {
  const T = n / 36525 // Julian centuries
  const lon =
    218.32 + 481267.881 * T +
    6.29 * sinD(135.0 + 477198.87 * T) -
    1.27 * sinD(259.3 - 413335.36 * T) +
    0.66 * sinD(235.7 + 890534.22 * T) +
    0.21 * sinD(269.9 + 954397.74 * T) -
    0.19 * sinD(357.5 + 35999.05 * T) -
    0.11 * sinD(186.5 + 966404.03 * T)
  const parallax =
    0.9508 +
    0.0518 * cosD(135.0 + 477198.87 * T) +
    0.0095 * cosD(259.3 - 413335.36 * T) +
    0.0078 * cosD(235.7 + 890534.22 * T) +
    0.0028 * cosD(269.9 + 954397.74 * T)
  const lat =
    5.13 * sinD(93.3 + 483202.02 * T) +
    0.28 * sinD(228.2 + 960400.89 * T) -
    0.28 * sinD(318.3 + 6003.15 * T) -
    0.17 * sinD(217.6 - 407332.21 * T)
  const dist = (EARTH_RADIUS_KM / sinD(parallax)) * cosD(lat) // projected onto the ecliptic
  return { lon: toJ2000(lon, n) * DEG, dist, lat: lat * DEG }
}
