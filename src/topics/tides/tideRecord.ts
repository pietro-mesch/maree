import { DEG } from "../../engine/math"

/**
 * A tide-gauge record from scripts/build-tides.mjs (src/data/tides-<station>.json), turned into a
 * smooth water level you can read at any time, looping forever.
 *
 * level = astronomical tide (sum of the fitted constituents: smooth and exactly periodic over the
 * clip) + weather (observed − tide, interpolated between the hourly samples). The weather does
 * not loop by itself, so over its last two days it is ramped to meet its first value.
 */

export interface TideRecordFile {
  station: string
  start: string
  stepHours: number
  unit: string
  datum: string
  source: string
  constituents: { name: string; cycles: number; amp: number; phase: number }[]
  mean: number
  values: number[]
}

export interface TideClock {
  station: string
  /** Length of the loop in hours. */
  hours: number
  /** Water level in metres above chart datum, t in hours since the clip start (any t, it loops). */
  level: (t: number) => number
  /** Highest level over the `span` hours before t. */
  recentMax: (t: number, span: number) => number
  /** The real date and time of t: the record's own, so it jumps back at each loop. */
  date: (t: number) => Date
  /**
   * The date of t without the loop: carries on past the record's end. For the sky, which would
   * otherwise jump at the seam (the loop is 384 days, not a year: the stars turn 18°). The time
   * of day and the Moon's phase match `date` (384 days ≈ 13 lunar months); the season drifts by
   * 19 days a loop.
   */
  skyDate: (t: number) => Date
}

const SEAM_HOURS = 48

export function makeTideClock(file: TideRecordFile): TideClock {
  const n = file.values.length
  const hours = n * file.stepHours
  const toM = file.unit === "cm" ? 0.01 : 1
  const cs = file.constituents.map((c) => ({
    w: (2 * Math.PI * c.cycles) / hours, // rad per hour
    amp: c.amp,
    phase: c.phase * DEG,
  }))
  const tide = (t: number) => cs.reduce((y, c) => y + c.amp * Math.cos(c.w * t - c.phase), file.mean)

  const weather = file.values.map((v, i) => v - tide(i * file.stepHours))
  const jump = weather[0] - weather[n - 1]
  const seam = SEAM_HOURS / file.stepHours
  for (let i = n - seam; i < n; i++) weather[i] += (jump * (i - (n - 1 - seam))) / seam
  weather.push(weather[0]) // sample n is sample 0 again

  const mod = (t: number) => ((t % hours) + hours) % hours
  const level = (t: number) => {
    const tt = mod(t)
    const x = tt / file.stepHours
    const i = Math.floor(x)
    const w = weather[i] + (weather[i + 1] - weather[i]) * (x - i)
    return (tide(tt) + w) * toM
  }
  const recentMax = (t: number, span: number) => {
    let m = -Infinity
    for (let k = 0; k <= 8; k++) m = Math.max(m, level(t - (span * k) / 8))
    return m
  }
  const t0 = Date.parse(file.start)
  const date = (t: number) => new Date(t0 + mod(t) * 3600e3)
  const skyDate = (t: number) => new Date(t0 + t * 3600e3)

  return { station: file.station, hours, level, recentMax, date, skyDate }
}
