import { lazy } from "react"

/** Add a topic: create src/topics/<slug>/index.tsx exporting a default component, then list it here. */
export const topics = [
  {
    slug: "tides",
    title: "Why are there two tides a day?",
    summary: "The Moon's tidal force, derived step by step, and an ocean you can push around.",
    Component: lazy(() => import("./tides")),
  },
]
