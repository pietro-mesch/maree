/** Small controls shared by interactive diagrams (for their overlay bar). */

/** Play/pause toggle. */
export function PlayButton({ playing, onToggle, play = "▶ Play", pause = "❚❚ Pause" }: {
  playing: boolean
  onToggle: () => void
  /** Labels while paused and while playing. */
  play?: string
  pause?: string
}) {
  return <button onClick={onToggle}>{playing ? pause : play}</button>
}

/** A choice of rates, e.g. hours per second. */
export function RateSelect({ label, value, options, unit, onChange }: {
  label: string
  value: number
  options: readonly number[]
  /** Shown after each number, e.g. "h/s". */
  unit: string
  onChange: (rate: number) => void
}) {
  return (
    <label>
      {label}
      <select value={value} onChange={(e) => onChange(+e.target.value)}>
        {options.map((s) => (
          <option key={s} value={s}>{s} {unit}</option>
        ))}
      </select>
    </label>
  )
}
