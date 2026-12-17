import { useState } from "react"
import { Circle, MovablePoint, Polygon, Text } from "mafs"
import { Arrow, Diagram, lerpVec, trans } from "../../engine"
import { P2, V, add, angle, clampRadius, gravity, polar, ring, scale, sub } from "./model"
import { colors } from "./theme"

const D0 = 4 // starting Moon distance (squashed: really ~60 Earth radii)
const K = 0.6 * D0 * D0 // pull at the Earth's centre is 0.6 units long at D0
const TIDAL_ZOOM = 2
const SAMPLES: V[] = Array.from({ length: 16 }, (_, i) => polar(1, (2 * Math.PI * i) / 16))

/** Scroll-driven: p = 0..4 matches the five cards of the "Where tides come from" section. */
export function ForceField({ p }: { p: number }) {
  const [moon, setMoon] = useState<V>([D0, 0])

  const showPull = trans(p, 0)
  const showCentre = trans(p, 1)
  const toTidal = trans(p, 2)
  const showBulge = trans(p, 3)

  const aCentre = gravity([0, 0], moon, K)
  const phi = angle(moon)
  const ocean = ring((th) => 1.12 + showBulge * 0.2 * P2(Math.cos(th - phi)))

  return (
    <Diagram viewBox={{ x: [-1.8, 5.2], y: [-2.2, 2.2] }}>
      <Polygon points={ocean} color={colors.earth} fillOpacity={0.45} weight={1} />
      <Circle center={[0, 0]} radius={1} color={colors.land} fillOpacity={1} weight={0} />
      <Text x={0} y={-1.55} size={16}>Earth</Text>

      {/* uniform "whole Earth" pull, copied to every sample point */}
      {SAMPLES.map((P, i) => (
        <Arrow key={"c" + i} tail={P} tip={add(P, aCentre)} color={colors.centre}
          opacity={showCentre * (1 - toTidal) * 0.8} style="dashed" weight={2} />
      ))}

      {/* actual pull, morphing into actual − centre (the tidal force) */}
      {SAMPLES.map((P, i) => {
        const a = gravity(P, moon, K)
        const tidal = scale(sub(a, aCentre), TIDAL_ZOOM)
        return (
          <Arrow key={"a" + i} tail={P} tip={add(P, lerpVec(a, tidal, toTidal))}
            color={toTidal > 0.5 ? colors.tidal : colors.pull} opacity={showPull * (1 - 0.65 * showBulge)} weight={2.5} />
        )
      })}
      <Arrow tail={[0, 0]} tip={aCentre} color={colors.centre}
        opacity={showCentre * (1 - toTidal)} weight={3} />

      <Circle center={moon} radius={0.27} color={colors.moon} fillOpacity={1} weight={0} />
      <MovablePoint point={moon} onMove={(m) => setMoon(clampRadius(m as V, 3.2, 4.8))} color={colors.handle} />
      <Text x={moon[0]} y={moon[1] - 0.45} size={16}>Moon</Text>
    </Diagram>
  )
}
