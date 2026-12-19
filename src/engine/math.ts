/** Small shared maths. */

/** Degrees → radians: `30 * DEG`. */
export const DEG = Math.PI / 180

/** Radians → degrees: `angle * RAD`. */
export const RAD = 180 / Math.PI

/** A 3-vector; equatorial unit vectors use x to the equinox and z to the north celestial pole. */
export type Vec3 = [number, number, number]
