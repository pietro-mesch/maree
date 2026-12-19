import { defineTheme } from "../../engine"
// Fonts are bundled with the site (from npm, not Google's servers), so every visitor gets them.
// Variable font: one file covers all weights. The browser fetches only the subsets it needs.
import "@fontsource-variable/jetbrains-mono/wght.css"
import "@fontsource-variable/jetbrains-mono/wght-italic.css"

/**
 * The tides topic's palette. Diagrams use `colors.x`; card text can use "var(--c-x)"
 * (camelCase names become kebab-case: colors.fooBar → var(--c-foo-bar)).
 * `ui` lists only what differs from the engine defaults (engine/theme.ts, `defaultUi`).
 */
export const theme = defineTheme({
  ui: {
    bg: "#0b1020",
    fg: "#e6ebf5",
    muted: "#93a0b8",
    card: "rgb(20 28 50 / 0.92)",
    border: "#263150",
    button: "#263150",
    buttonBorder: "#34426a",
    accent: "#58a6ff",
    grid: "#222c44",
    font: '"JetBrains Mono Variable", ui-monospace, Menlo, Consolas, monospace',
  },
  colors: {
    // bodies
    sun: "#ffdd40",
    earth: "#3f8fd8", // the Earth seen as a dot, and its oceans close up
    land: "#3f7d4f", //  the Earth's solid body in close-ups
    moon: "#c9ccd6",
    // forces
    pull: "#58a6ff", //   the Moon's actual pull
    centre: "#f14e0e", // the pull at the Earth's centre
    tidal: "#ee00ab", //  the difference: the tidal force
    // diagram furniture
    handle: "#ffffff", // draggable points
    equilibrium: "#ffffff", // the shape the ocean is chasing
    // the shore at Saint-Malo
    sky: "#8dbbe0",
    sea: "#2a6aa6",
    seaFar: "#3f86bf",
    sand: "#dcc79c",
    wetSand: "#ab9471",
    wall: "#9d9a93",
    edge: "#7a5634",
    foam: "#eef6ff",
    // …and at night: bluer and darker, but with water and land still easy to tell apart
    nightSea: "#0b1932",
    nightSeaFar: "#122447",
    nightSand: "#4c5372",
    nightWetSand: "#393f5a",
    nightWall: "#474c62",
    nightFoam: "#a3b7d8",
    sunset: "#eba070", // warm light on the land at sunrise and sunset
  },
})

export const { colors } = theme
