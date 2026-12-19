import { hexToRgb, mixRgb, ramp, rampNumber, rgbCss, type RGB } from "../colour"
import { RAD } from "../math"
import type { ENU } from "./horizon"

/**
 * A stylised daylight model: the colour of the sky in any direction, from the Sun's altitude
 * and where it is. Not radiative transfer, just the features the eye expects:
 *   - zenith darker and bluer than the horizon;
 *   - the horizon under the Sun warm at sunrise and sunset, glowing on through twilight;
 *   - opposite the Sun in twilight, the Earth's shadow (a dark band on the horizon) with the
 *     pink Belt of Venus above it: darkness rises in the east at dusk;
 *   - a halo round the Sun itself.
 * Keys are the Sun's altitude in degrees: civil twilight ends at −6°, astronomical at −18°.
 */

const stops = (s: [number, string][]) => s.map(([k, c]) => [k, hexToRgb(c)] as const)

const ZENITH = stops([[-18, "#04071a"], [-12, "#0a1130"], [-6, "#1b2a5a"], [-2, "#2f4a85"], [2, "#4877b5"], [8, "#5a93cf"], [20, "#5d9ad8"]])
const HORIZON = stops([[-18, "#070c22"], [-12, "#121b3e"], [-6, "#2e3566"], [-2, "#5f6596"], [2, "#b0bcd6"], [8, "#b5d2ec"], [20, "#a7cdee"]])
const GLOW = stops([[-18, "#0a1130"], [-12, "#232858"], [-6, "#8f4864"], [-2, "#dc7246"], [2, "#f2ad62"], [8, "#f2d6aa"], [20, "#cfe2f3"]]) // horizon towards the Sun
const HALO = stops([[-8, "#7a4060"], [-2, "#e88a52"], [3, "#ffc27e"], [10, "#fff2d6"]])
const BELT = hexToRgb("#c597ad")
const SHADOW = hexToRgb("#39426a")

const bump = (x: number, a: number, peak: number, b: number) => (x <= a || x >= b ? 0 : x < peak ? (x - a) / (peak - a) : (b - x) / (b - peak))

export interface SkyState {
  sun: ENU
  zenith: RGB
  horizon: RGB
  glow: RGB
  halo: RGB
  haloStrength: number
  twilight: number
}

/** Everything that depends only on the Sun: compute once per frame. */
export function skyState(sun: ENU): SkyState {
  const h = Math.asin(sun[2]) * RAD
  return {
    sun,
    zenith: ramp(ZENITH, h),
    horizon: ramp(HORIZON, h),
    glow: ramp(GLOW, h),
    halo: ramp(HALO, h),
    haloStrength: rampNumber([[-10, 0], [-3, 0.45], [2, 0.75], [12, 0.5]], h),
    twilight: bump(h, -6.5, -1.5, 3),
  }
}

/** Colour of the sky in direction `v` (a unit vector, east–north–up). */
export function skyColour(v: ENU, st: SkyState): RGB {
  const s = st.sun
  const alt = Math.max(0, Math.asin(Math.min(1, v[2])))
  const altDeg = alt * RAD
  const z = Math.pow(altDeg / 90, 0.55)
  const hv = Math.hypot(v[0], v[1]) || 1
  const hs = Math.hypot(s[0], s[1]) || 1
  const cosD = (v[0] * s[0] + v[1] * s[1]) / (hv * hs) // horizontal angle to the Sun
  const toward = ((1 + cosD) / 2) ** 3
  const away = ((1 - cosD) / 2) ** 2

  let horizon = mixRgb(st.horizon, st.glow, toward * (1 - z) ** 0.5)
  if (st.twilight > 0) horizon = mixRgb(horizon, SHADOW, st.twilight * away * 0.5 * Math.max(0, 1 - altDeg / 6))
  let c = mixRgb(horizon, st.zenith, z)
  if (st.twilight > 0) c = mixRgb(c, BELT, st.twilight * away * 0.45 * Math.exp(-(((altDeg - 9) / 7) ** 2)))

  const cosG = v[0] * s[0] + v[1] * s[1] + v[2] * s[2]
  const halo = Math.exp((cosG - 1) / 0.03) * st.haloStrength // ~14° wide
  if (halo > 0.003) c = mixRgb(c, st.halo, Math.min(1, halo))
  return c
}

/** How lit the ground is, 0 (night) to 1 (day), from the Sun's altitude in degrees. */
export const daylight = (sunAltDeg: number) => rampNumber([[-12, 0], [-6, 0.15], [-2, 0.45], [2, 0.8], [8, 1]], sunAltDeg)

/** How warm the light is (sunrise, sunset), 0–1. */
export const goldenHour = (sunAltDeg: number) => bump(sunAltDeg, -4, 1.5, 9)

/** Faintest star magnitude visible for a Sun altitude in degrees: the brightest stars come out first. */
export const starLimit = (sunAltDeg: number) =>
  rampNumber([[-18, 6], [-12, 4.6], [-8, 3.3], [-5, 2], [-2, 0.2], [0, -1.5]], sunAltDeg)

const rgbCache = new Map<string, RGB>()
const rgbOf = (hex: string) => {
  let c = rgbCache.get(hex)
  if (!c) rgbCache.set(hex, (c = hexToRgb(hex)))
  return c
}

export interface DayNightOptions<K extends string> {
  /** Warm these towards `colour` at sunrise and sunset (`goldenHour`), by up to `amount`. */
  warm?: { colour: string; amount: number; keys: readonly NoInfer<K>[] }
  /** Mix `colour` into these by `amount`: e.g. the sky's colour into a far sea. */
  tint?: { colour: RGB; amount: number; keys: readonly NoInfer<K>[] }
}

/**
 * A palette for the time of day: each colour goes from its night version to its day one with
 * `daylight` (colours with no night version stay as they are by day), then the options warm or
 * tint some of them. Colours are CSS hex in, CSS rgb() out.
 */
export function dayNightPalette<K extends string>(
  day: Record<K, string>, night: Partial<Record<K, string>>, sunAltDeg: number, o: DayNightOptions<K> = {},
): Record<K, string> {
  const L = daylight(sunAltDeg)
  const warm = o.warm ? goldenHour(sunAltDeg) * o.warm.amount : 0
  const out = {} as Record<K, string>
  for (const k of Object.keys(day) as K[]) {
    const n = night[k]
    let c = n ? mixRgb(rgbOf(n), rgbOf(day[k]), L) : rgbOf(day[k])
    if (warm > 0 && o.warm!.keys.includes(k)) c = mixRgb(c, rgbOf(o.warm!.colour), warm)
    if (o.tint && o.tint.keys.includes(k)) c = mixRgb(c, o.tint.colour, o.tint.amount)
    out[k] = n || c !== rgbOf(day[k]) ? rgbCss(c) : day[k]
  }
  return out
}
