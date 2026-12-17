import { Hero, MathSteps, Prose, Scrolly, useTopicTheme } from "../../engine"
import { ForceField } from "./ForceField"
import { ScaleOfTheSystem } from "./ScaleOfTheSystem"
import { TideBasics } from "./TideBasics"
import { TideSim } from "./TideSim"
import { theme } from "./theme"

// Formula steps. \tm{id}{...} marks a term that should travel to the term with the same id
// in the next formula; everything else cross-fades.
const derivation = [
  String.raw`\tm{an}{a_{\text{near}}} = \tm{f1}{\frac{GM}{(d-R)^2}}`,
  String.raw`\tm{an}{a_{\text{near}}} - \tm{ac}{a_{\text{centre}}} = \tm{f1}{\frac{GM}{(d-R)^2}} - \tm{pre}{\frac{GM}{d^2}}`,
  String.raw`\tm{an}{a_{\text{near}}} - \tm{ac}{a_{\text{centre}}} = \tm{pre}{\frac{GM}{d^2}} \Big[ \tm{br}{\left(1-\frac{R}{d}\right)^{-2}} - \tm{one}{1} \Big]`,
  String.raw`\tm{an}{a_{\text{near}}} - \tm{ac}{a_{\text{centre}}} \approx \tm{pre}{\frac{GM}{d^2}} \Big[ \tm{br}{1+\frac{2R}{d}} - \tm{one}{1} \Big]`,
  String.raw`\tm{tid}{a_{\text{tidal}}} \approx \tm{res}{\frac{2\,GM R}{d^3}}`,
  String.raw`\tm{h}{h(\theta)} = \tm{amp}{\frac{M}{M_E}\,\frac{R^4}{d^3}} \; \tm{p2}{\frac{3\cos^2\theta - 1}{2}}`,
  String.raw`\tm{amp}{\frac{M}{M_E}\,\frac{R^4}{d^3}} \approx \begin{cases} 36\ \text{cm} & \text{Moon} \\ 16\ \text{cm} & \text{Sun} \end{cases}`,
]

export default function Tides() {
  useTopicTheme(theme)
  return (
    <main>
      <Hero
        title="Il Ciclo delle Maree"
        subtitle="Una storia"
      />

      <Prose>
        <h2>Da quanto tempo ci chiediamo come funzionino?</h2>
        <p>Una serie di fonti testimoniano il percorso di questa domanda attraverso le epoche.</p>
      </Prose>

      <Scrolly
        steps={[
          <>
            <h2>Fin dall'antichità...</h2>
            <p>...e intendiamo proprio un sacco di tempo fa, ci erano note le variazioni del livello del mare.</p>
          </>,
          <>
            <h2>Plutarco</h2>
            <p>Dice cose sostanzialmente giuste anche se non poteva oggettivamente avere idea di cosa stesse parlando.</p>
          </>,
          <>
            <h2>Galileo</h2>
            <p>Prende una cantonata incredibile.</p>
          </>
        ]}
      >
        {({ p }) => <TideBasics p={p} />}
      </Scrolly>

      <Scrolly
        steps={[
          <>
            <h2>Quanto è grande?</h2>
            <p>...e intendiamo proprio un sacco di tempo fa, ci erano note le variazioni del livello del mare.</p>
          </>,
          // Placeholder cards: card i shows camera shot i in SHOTS (ScaleOfTheSystem.tsx).
          // The card above is shot 0 (cartoon). Rewrite freely.
          <>
            <h2>[shot 1] Sistema intero, schematico</h2>
            <p>Segnaposto. Sole, Terra e Luna insieme, con le distanze compresse e i corpi in proporzione.</p>
          </>,
          <>
            <h2>[shot 2] Terra e Luna</h2>
            <p>Segnaposto. La camera si avvicina a Terra e Luna, con le distanze ancora compresse.</p>
          </>,
          <>
            <h2>[shot 3] Terra e Luna in scala reale</h2>
            <p>Segnaposto. Le distanze diventano reali: la Luna è a 60 raggi terrestri.</p>
          </>,
          <>
            <h2>[shot 4] Tutto il sistema in scala reale</h2>
            <p>Segnaposto. La camera si allontana fino all'orbita della Terra: Sole, Terra e Luna diventano puntini.</p>
          </>,
          <>
            <h2>[shot 5] Stessa vista, corpi ingranditi</h2>
            <p>Segnaposto. Le distanze restano reali, ma Sole (20×) e Terra (1000×) sono disegnati più grandi per vederli.</p>
          </>,
        ]}
      >
        {({ p }) => <ScaleOfTheSystem p={p} />}
      </Scrolly>


      <Scrolly
        steps={[
          <>
            <h2>The Moon pulls on the Earth</h2>
            <p>Every bit of the Earth feels the Moon's gravity, which weakens with distance as 1/d².</p>
            <p>Drag the Moon to move it. (Distances are squashed: the real Moon is 60 Earth radii away.)</p>
          </>,
          <>
            <h2>…but not equally</h2>
            <p>The near side is pulled <b>harder</b> than the centre; the far side is pulled <b>less</b>.</p>
          </>,
          <>
            <h2>The Earth falls as a whole</h2>
            <p>
              The Earth as a whole accelerates with the pull at its <span style={{ color: "var(--c-centre)" }}>centre</span>.
              That's the free fall of its orbit, and nobody on Earth feels it.
            </p>
          </>,
          <>
            <h2>What's left over is the tide</h2>
            <p>
              Subtract the orange from the blue. The near side is pulled towards the Moon, the far side is
              flung <i>away</i>, and the sides are squeezed in. That's the <span style={{ color: "var(--c-tidal)" }}>tidal force</span> (drawn 2× larger).
            </p>
          </>,
          <>
            <h2>Two bulges</h2>
            <p>
              The oceans flow along this stretch, piling up in two bulges: one under the Moon and one opposite it.
              The Earth spins under both each day, giving two high tides.
            </p>
          </>,
        ]}
      >
        {({ p }) => <ForceField p={p} />}
      </Scrolly>

      <Prose>
        <h2>How strong is it?</h2>
        <p>Let's put numbers on the near-side arrow. Moon mass M, distance d, Earth radius R.</p>
      </Prose>

      <Scrolly
        stageLeft
        steps={[
          <p>The Moon's pull on the near side, a distance d − R away.</p>,
          <p>Subtract the pull at the centre, which every part of the Earth shares.</p>,
          <p>Factor out GM/d². What's left in the bracket depends only on the small ratio R/d ≈ 1/60.</p>,
          <p>
            Because R/d is small, use the binomial approximation (1 − x)<sup>−2</sup> ≈ 1 + 2x.
          </p>,
          <p>
            The ones cancel. The tidal pull falls off as <b>1/d³</b>, one power faster than gravity itself. That's
            why the nearby Moon beats the much heavier Sun.
          </p>,
          <p>
            Doing this for every point on the surface (via the potential) and asking where the water settles gives
            the <i>equilibrium tide</i>: a θ-dependent height with exactly the two-bulge shape.
          </p>,
          <p>
            Plugging in numbers: about 36 cm for the Moon and 16 cm for the Sun. The Sun's tide is 0.46 of the Moon's.
          </p>,
        ]}
      >
        {({ p }) => <MathSteps steps={derivation} p={p} />}
      </Scrolly>

      <Scrolly
        steps={[
          <>
            <h2>Push the ocean around</h2>
            <p>
              Drag the Moon. The dashed line is the equilibrium shape. The blue ocean chases it like a mass on
              a spring, so it overshoots and sloshes.
            </p>
          </>,
          <>
            <h2>Add the Sun</h2>
            <p>
              The Sun's tide adds to the Moon's. Drag the Sun: lined up with the Moon you get <b>spring tides</b> (1.46×);
              at right angles you get <b>neap tides</b> (0.54×).
            </p>
          </>,
          <>
            <h2>Let it run</h2>
            <p>
              Press play. The Moon circles the Earth (equivalently, the Earth spins underneath it). With low damping
              the bulge wobbles; with high damping it lags behind the Moon. That lag is tidal friction, which
              slowly lengthens our day.
            </p>
          </>,
        ]}
      >
        {({ p }) => <TideSim p={p} />}
      </Scrolly>

      <Prose>
        <h2>What this model leaves out</h2>
        <p>
          Real oceans can't keep up with the Earth's spin: a tidal bulge would need to race around the planet faster
          than ocean waves travel. Continents get in the way too. Real tides slosh around basins, rotating about
          points with no tide at all, and their range varies from almost nothing to 16 m in the Bay of Fundy.
        </p>
        <p>The equilibrium tide is still the forcing that drives all of it.</p>
      </Prose>
    </main>
  )
}
