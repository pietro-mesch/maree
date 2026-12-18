# Marée: scroll-driven explainers

Interactive, scroll-driven explainer pages built with React, [Mafs](https://mafs.dev) and KaTeX.
The first topic is the tides of the Sun–Earth–Moon system.

```powershell
npm install
npm run dev      # http://localhost:5173
npm run build    # static site in dist/
```

## How it's organised

```
src/
  engine/              reusable, topic-agnostic
    Scrolly.tsx        section with scrolling text cards + a pinned stage
    anim.ts            clamp / lerp / smoothstep / trans(p, i)
    MorphMath.tsx      KaTeX formulas whose tagged terms travel between steps
    Diagram.tsx        a Mafs canvas that fills the stage, with an HTML overlay
    physics.ts         useSpring (damped spring), useAnimationFrame
    Prose.tsx          Hero title block, plain text sections
    References.tsx     citation markers with hover cards, reference list
  topics/
    index.ts           list of topics (hash routes: #/tides)
    tides/             one folder per topic
```

## Writing slides

A `Scrolly` section takes one card per step and a stage function:

```tsx
<Scrolly steps={[<p>First</p>, <p>Second</p>, <p>Third</p>]}>
  {({ p }) => <MyDiagram p={p} />}
</Scrolly>
```

`p` is the continuous scroll position: 0 when card 0 is centred, 1 when card 1 is centred, and so on.
**Draw the stage purely from `p`.** Use `trans(p, i)` for "how far the transition from card i to i+1 has got" (0 → 1, eased,
holding still near each card). Then scrolling backwards, scrubbing and deep links all just work.

```tsx
const showArrows = trans(p, 0)   // fades in between card 0 and card 1
<Vector tip={...} opacity={showArrows} />
```

### Formulas that move

Tag terms with `\tm{id}{...}`. Terms with the same id slide to their new place, and the rest cross-fades:

```tsx
const steps = [
  String.raw`\tm{a}{x} + \tm{b}{y} = 1`,
  String.raw`\tm{b}{y} = 1 - \tm{a}{x}`,
]
<MathSteps steps={steps} p={p} />
```

### Interactive diagrams

Keep user input (dragged points, sliders) in `useState`. For motion with inertia, feed a target into `useSpring`:

```tsx
const value = useSpring(target, { stiffness: 30, damping: 3 })  // x'' = k(target − x) − c·x'
```

See `src/topics/tides/TideSim.tsx`.

### References

List a topic's sources once in `references.ts`; they are numbered in that order:

```tsx
export const refs = defineReferences({
  galileo: { author: "Galileo Galilei", title: "Dialogo…", year: 1632, source: "Giornata quarta", url: "https://…" },
})
```

Cite one anywhere in a card with `<Cite r={refs.galileo} />`: it shows `[1]`, and hovering (or tapping) it opens a
card with the full reference. Put `<References refs={refs} title="Fonti" />` at the end of the page for the full list.

## Adding a topic

1. Create `src/topics/<slug>/index.tsx` with a default-exported component.
2. Add it to `src/topics/index.ts`.

With more than one topic, the root URL shows a list of them.

## Deploying to GitHub Pages

Push to `main` on GitHub, then in the repo under **Settings → Pages**, set **Source** to **GitHub Actions**.
`.github/workflows/deploy.yml` builds and publishes on every push.
