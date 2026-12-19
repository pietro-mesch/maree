import { RAD, type Vec3 } from "../math"
import { daysSinceJ2000, moonGeocentric, sunGeocentric } from "./ephemeris"
import { type ENU, type LocalFrame, type Site, eclipticToEquatorial, localFrame, toENU } from "./horizon"

/** A body in the local sky. */
export interface SkyBody {
  /** J2000 equatorial unit vector. */
  eq: Vec3
  /** Local direction (east, north, up). */
  enu: ENU
  /** Altitude in degrees. */
  alt: number
  /** Azimuth in radians, from north through east. */
  az: number
}

/**
 * Everything about the sky at one place and moment that more than one thing needs: compute it
 * once per frame and hand it round (the sky, the palette, the discs…).
 */
export interface SkyAt {
  date: Date
  site: Site
  /** Equatorial → local rotation: pass to `toENU` for stars. */
  frame: LocalFrame
  sun: SkyBody
  /** Also `cosElongation`: cos of the Sun–Moon angle (1 new, −1 full), for the phase. */
  moon: SkyBody & { cosElongation: number }
}

export function skyAt(date: Date, site: Site): SkyAt {
  const n = daysSinceJ2000(date)
  const frame = localFrame(date, site)
  const sun = body(eclipticToEquatorial(sunGeocentric(n).lon, 0), frame)
  const m = moonGeocentric(n)
  const moon = body(eclipticToEquatorial(m.lon, m.lat ?? 0), frame)
  const cosElongation = moon.eq[0] * sun.eq[0] + moon.eq[1] * sun.eq[1] + moon.eq[2] * sun.eq[2]
  return { date, site, frame, sun, moon: { ...moon, cosElongation } }
}

function body(eq: Vec3, frame: LocalFrame): SkyBody {
  const enu = toENU(eq[0], eq[1], eq[2], frame)
  return { eq, enu, alt: Math.asin(Math.max(-1, Math.min(1, enu[2]))) * RAD, az: Math.atan2(enu[0], enu[1]) }
}
