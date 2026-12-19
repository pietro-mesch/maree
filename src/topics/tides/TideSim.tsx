import { useState } from "react"
import { Circle, MovablePoint, Polygon, Text } from "mafs"
import { Diagram, PlayButton, trans, useAnimationFrame, useSpring } from "../../engine"
import { V, add, angle, clampRadius, mode, modeHeight, polar, ring, rotate } from "./model"
import { colors } from "./theme"

const MOON_R0 = 3
const SUN_R = 4.2
const MOON_AMP = 0.2 // visual exaggeration of the ~36 cm equilibrium tide
const SUN_RATIO = 0.46 // solar tide / lunar tide, from (M/d³) of each

/**
 * Interactive: drag the Moon (and the Sun once it has faded in). The bulge is a damped
 * spring chasing the equilibrium shape, so it overshoots and sloshes.
 * p = 0..2 matches the three cards of the "Push the ocean around" section.
 */
export function TideSim({ p }: { p: number }) {
  const [moon, setMoon] = useState<V>([MOON_R0, 0])
  const [sunDir, setSunDir] = useState(Math.PI / 2)
  const [playing, setPlaying] = useState(false)
  const [stiffness, setStiffness] = useState(25)
  const [damping, setDamping] = useState(1.5)

  const sunOn = trans(p, 0)
  useAnimationFrame((dt) => setMoon((m) => rotate(m, 0.6 * dt)), playing)

  const moonAmp = MOON_AMP * (MOON_R0 / Math.hypot(...moon)) ** 3
  const target = add(mode(moonAmp, angle(moon)), mode(MOON_AMP * SUN_RATIO * sunOn, sunDir))
  const bulge = useSpring(target, { stiffness, damping })

  const ocean = ring((th) => 1.15 + modeHeight(bulge, th))
  const equilibrium = ring((th) => 1.15 + modeHeight(target, th))
  const sun = polar(SUN_R, sunDir)
  const ratio = Math.hypot(...bulge) / MOON_AMP

  return (
    <Diagram
      viewBox={{ x: [-4.6, 4.6], y: [-4.2, 4.2] }}
      overlay={
        <>
          <PlayButton playing={playing} onToggle={() => setPlaying(!playing)} play="▶ Play orbit" pause="❚❚ Pause orbit" />
          <label>
            stiffness
            <input type="range" min={2} max={100} step={1} value={stiffness}
              onChange={(e) => setStiffness(+e.target.value)} />
          </label>
          <label>
            damping
            <input type="range" min={0.2} max={20} step={0.1} value={damping}
              onChange={(e) => setDamping(+e.target.value)} />
          </label>
          <span>bulge: {ratio.toFixed(2)}× Moon alone</span>
        </>
      }
    >
      <Polygon points={ocean} color={colors.earth} fillOpacity={0.5} weight={1.5} />
      <Polygon points={equilibrium} color={colors.equilibrium} fillOpacity={0} weight={1.5} strokeStyle="dashed" strokeOpacity={0.7} />
      <Circle center={[0, 0]} radius={1} color={colors.land} fillOpacity={1} weight={0} />

      <Circle center={moon} radius={0.22} color={colors.moon} fillOpacity={1} weight={0} />
      <MovablePoint point={moon} onMove={(m) => setMoon(clampRadius(m as V, 2.2, 3.8))} color={colors.handle} />
      <Text x={moon[0]} y={moon[1] - 0.4} size={14}>Moon</Text>

      {sunOn > 0.01 && (
        <>
          <Circle center={sun} radius={0.32} color={colors.sun} fillOpacity={sunOn} weight={0} />
          {sunOn > 0.5 && (
            <MovablePoint point={sun} onMove={(s) => setSunDir(angle(s as V))}
              constrain={(s) => polar(SUN_R, angle(s as V))} color={colors.sun} />
          )}
          <Text x={sun[0]} y={sun[1] - 0.5} size={14} color={colors.sun}>Sun (far away)</Text>
        </>
      )}
    </Diagram>
  )
}
