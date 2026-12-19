import { Cite, Hero, MathSteps, Prose, References, Scrolly, useTopicTheme } from "../../engine"
import { derivation } from "./derivation"
import { ForceField } from "./ForceField"
import { refs } from "./references"
import { ScaleOfTheSystem } from "./ScaleOfTheSystem"
import { ShoreTide } from "./ShoreTide"
import { TideBasics } from "./TideBasics"
import { TideSim } from "./TideSim"
import { theme } from "./theme"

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
            <p>Dice cose sostanzialmente giuste anche se non poteva oggettivamente avere idea di cosa stesse parlando. <Cite r={refs.plutarch} /></p>
          </>,
          <>
            <h2>Galileo</h2>
            <p>Prende una cantonata incredibile. <Cite r={refs.galileo} /></p>
          </>
        ]}
      >
        {({ p }) => <TideBasics p={p} />}
      </Scrolly>

      <Scrolly
        steps={[
          <>
            <h2>Quanto è grande?</h2>
            <p>Immaginiamo il sistema così.</p>
          </>,
          // Card i shows camera shot i in SHOTS (ScaleOfTheSystem.tsx).
          <p>Queste sono le proporzioni reali… ma non certo le distanze!</p>,
          <p>Cominciamo dal sistema Terra-Luna,</p>,
          <p>che in scala è fatto così.</p>,
          <p>E tutto intorno NIENTE.</p>,
          <p>Dal punto di vista del Sole quasi non ci siamo nemmeno.</p>,
          <p>Ma per i disegni ci va bene così, vicini vicini.</p>,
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

      <Scrolly
        stageLeft
        steps={[
          <>
            <h2>Una marea vera</h2>
            <p>
              Il Fort National, davanti a Saint-Malo. Le altezze del terreno sono stimate a occhio da una foto;
              il livello del mare no.
            </p>
          </>,
          <>
            <h2>Il mareografo</h2>
            <p>
              L'acqua sale e scende come ha fatto davvero, ora per ora, nel 2025. <Cite r={refs.shom} /> Qui un'ora
              dura un secondo; trascina la curva per andare avanti o indietro.
            </p>
          </>,
          <>
            <h2>Più di dieci metri</h2>
            <p>
              Con le maree di sizigia il mare sale di oltre 12 metri. Con la bassa marea al forte si arriva a piedi;
              con l'alta restano fuori solo le rocce più alte.
            </p>
          </>,
        ]}
      >
        {() => <ShoreTide />}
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

      <References refs={refs} title="Fonti" />
    </main>
  )
}
