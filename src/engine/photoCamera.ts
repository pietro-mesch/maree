import { DEG } from "./math"
import { type HorizonProjection, type Site, horizonMercator, mercatorY } from "./sky/horizon"
import type { Rising } from "./sky/bodies"

/**
 * A photo of a real horizon, hung under a real sky. A new shore needs only where the photo was
 * taken, two landmarks it shows, and the mesh traced over it.
 */

/** A place the photo shows, and where it appears in the photo (x in photo px). */
export interface Landmark {
  lat: number
  lon: number
  x: number
}

/** Which way a photo looks, as a horizon drawing: azimuth grows linearly across it. */
export interface PhotoCamera {
  site: Site
  /** Azimuth (radians, from north through east) at photo x = 0. */
  azimuth0: number
  /** Photo px per radian of azimuth. */
  pxPerRad: number
}

/** Initial great-circle bearing from `a` to `b`, radians from north through east. */
export function bearing(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const p1 = a.lat * DEG
  const p2 = b.lat * DEG
  const dl = (b.lon - a.lon) * DEG
  return Math.atan2(Math.sin(dl) * Math.cos(p2), Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl))
}

/** The camera from two landmarks: their bearings and their spacing in the photo fix the scale and direction. */
export function calibrate(site: Site, a: Landmark, b: Landmark): PhotoCamera {
  const ba = bearing(site, a)
  const bb = bearing(site, b)
  const pxPerRad = (b.x - a.x) / Math.atan2(Math.sin(bb - ba), Math.cos(bb - ba))
  return { site, azimuth0: ba - a.x / pxPerRad, pxPerRad }
}

export interface SkyLayoutOptions {
  /** Stage size, CSS px. */
  width: number
  height: number
  /** Where the photo's left edge goes (e.g. the stage's left inset). */
  left?: number
  camera: PhotoCamera
  /** Photo y of the horizon, photo px. */
  photoHorizon: number
  /** The horizon's height on the stage, as a fraction from the top. */
  horizon: number
  /** The celestial pole this far below the top, as a fraction of the height: sets the scale. */
  poleTop: number
  /**
   * Photo x where the drawing ends (the traced land may run past the photo's own edge). On a
   * stage too wide for it at the scale `poleTop` gives, the layout zooms in until it reaches
   * the right edge: the pole stays put and the horizon comes down, so the foreground goes off
   * the bottom. Omit to keep the scale whatever the width.
   */
  photoRight?: number
  /** The lowest the horizon may come down when zooming, as a fraction from the top; default 0.9. */
  maxHorizon?: number
  /** Rising discs no further right than `max` of the width, eased over `ease` radians of sky (see `Rising`). */
  rising?: { max: number; ease: number }
}

export interface SkyLayout {
  /** Screen y of the horizon. */
  horizon: number
  /** Screen px per radian of sky, for sky and photo alike. */
  pxPerRad: number
  /** Screen px per photo px, and where the photo's origin goes: translate(ox oy) scale(S). */
  S: number
  ox: number
  oy: number
  projection: HorizonProjection
  rising?: Rising
}

/**
 * Hang a photo from the horizon at a fixed height of the stage, with one scale for land and
 * sky, chosen so the celestial pole (altitude = latitude) lands `poleTop` below the top. The
 * photo starts at `left`; the sky goes on past its edges. On a stage too wide for the drawing
 * (see `photoRight`) it zooms in instead, lowering the horizon. The projection's seam (where
 * directions wrap round) is kept opposite the middle of the stage.
 */
export function layoutUnderSky(o: SkyLayoutOptions): SkyLayout {
  const poleY = mercatorY(Math.abs(o.camera.site.lat) * DEG)
  const ox = o.left ?? 0
  let horizon = o.horizon * o.height
  let pxPerRad = Math.max(1, (horizon - o.poleTop * o.height) / poleY)
  const zoom = o.photoRight ? (o.width - ox) / ((o.photoRight * pxPerRad) / o.camera.pxPerRad) : 0
  if (zoom > 1) {
    pxPerRad *= zoom
    horizon = Math.min(o.poleTop * o.height + pxPerRad * poleY, (o.maxHorizon ?? 0.9) * o.height)
  }
  const S = pxPerRad / o.camera.pxPerRad
  const oy = horizon - o.photoHorizon * S
  const projection = horizonMercator({ azimuth: o.camera.azimuth0, pxPerRad, x0: ox, horizon, centreX: o.width / 2 })
  const rising = o.rising && { maxX: o.rising.max * o.width, ease: o.rising.ease * pxPerRad }
  return { horizon, pxPerRad, S, ox, oy, projection, rising }
}
