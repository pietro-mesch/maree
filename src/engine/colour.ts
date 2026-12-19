/** Colours as [r, g, b] in 0–255, for blending in code (palettes that change with time of day…). */
export type RGB = [number, number, number]

export function hexToRgb(hex: string): RGB {
  const h = hex.replace("#", "")
  const n = parseInt(h.length === 3 ? h.replace(/./g, "$&$&") : h, 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

export const mixRgb = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]

export const rgbCss = ([r, g, b]: RGB) => `rgb(${Math.round(r)} ${Math.round(g)} ${Math.round(b)})`

/** Mix two CSS hex colours. */
export const mixHex = (a: string, b: string, t: number) => rgbCss(mixRgb(hexToRgb(a), hexToRgb(b), t))

/** Piecewise-linear colour ramp: `stops` sorted by key. */
export function ramp(stops: readonly (readonly [number, RGB])[], x: number): RGB {
  if (x <= stops[0][0]) return stops[0][1]
  for (let i = 1; i < stops.length; i++) {
    const [k1, c1] = stops[i]
    if (x <= k1) {
      const [k0, c0] = stops[i - 1]
      return mixRgb(c0, c1, (x - k0) / (k1 - k0))
    }
  }
  return stops[stops.length - 1][1]
}

/** Piecewise-linear ramp of plain numbers. */
export function rampNumber(stops: readonly (readonly [number, number])[], x: number): number {
  if (x <= stops[0][0]) return stops[0][1]
  for (let i = 1; i < stops.length; i++) {
    const [k1, v1] = stops[i]
    if (x <= k1) {
      const [k0, v0] = stops[i - 1]
      return v0 + ((v1 - v0) * (x - k0)) / (k1 - k0)
    }
  }
  return stops[stops.length - 1][1]
}
