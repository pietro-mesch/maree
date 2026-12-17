import { useLayoutEffect } from "react"

/**
 * Topic themes. Each topic keeps one palette file (e.g. topics/tides/theme.ts) with
 *   ui      page colours and font: background, text, cards, buttons, diagram grid…
 *   colors  named colours for the topic's own things (bodies, arrows…)
 *
 * Diagrams import the values directly (`color={colors.earth}`). `useTopicTheme(theme)`, called
 * once in the topic's root component, also publishes everything as CSS variables on <html>:
 *   ui.bg → --bg, ui.buttonBorder → --button-border, …
 *   colors.earth → --c-earth, so card text can use style={{ color: "var(--c-earth)" }}
 * styles.css reads only these variables, and its :root holds the same defaults as `defaultUi`.
 */

export interface UiTheme {
  /** Page background. */
  bg: string
  /** Main text, formulas and diagram foreground (labels, orbits). */
  fg: string
  /** Secondary text: subtitles, the controls bar. */
  muted: string
  /** Card and controls-bar background (keep some transparency: the stage shows through). */
  card: string
  /** Card and controls-bar border. */
  border: string
  /** Button background and border. */
  button: string
  buttonBorder: string
  /** Links. */
  accent: string
  /** Diagram grid lines. */
  grid: string
  /** Formula colour; defaults to `fg`. */
  math?: string
  /** CSS font-family for all text except formulas. */
  font: string
}

export const defaultUi: UiTheme = {
  bg: "#0b1020",
  fg: "#e6ebf5",
  muted: "#93a0b8",
  card: "rgb(20 28 50 / 0.92)",
  border: "#263150",
  button: "#263150",
  buttonBorder: "#34426a",
  accent: "#58a6ff",
  grid: "#222c44",
  font: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
}

export interface TopicTheme<C extends Record<string, string> = Record<string, string>> {
  ui: UiTheme
  colors: C
}

/** Build a topic theme: `ui` lists only what differs from the engine defaults. */
export function defineTheme<C extends Record<string, string>>(t: { ui?: Partial<UiTheme>; colors: C }): TopicTheme<C> {
  return { ui: { ...defaultUi, ...t.ui }, colors: t.colors }
}

const kebab = (s: string) => s.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase())

/** The CSS variables a theme sets. */
export function themeVars(theme: TopicTheme): Record<string, string> {
  const { math, ...ui } = theme.ui
  const vars: Record<string, string> = { "--math-fg": math ?? ui.fg }
  for (const [k, v] of Object.entries(ui)) vars["--" + kebab(k)] = v
  for (const [k, v] of Object.entries(theme.colors)) vars["--c-" + kebab(k)] = v
  return vars
}

/** Apply a topic theme to the whole page while the calling component is mounted. */
export function useTopicTheme(theme: TopicTheme) {
  useLayoutEffect(() => {
    const style = document.documentElement.style
    const vars = themeVars(theme)
    const previous = Object.keys(vars).map((k) => [k, style.getPropertyValue(k)] as const)
    for (const [k, v] of Object.entries(vars)) style.setProperty(k, v)
    return () => {
      for (const [k, v] of previous) {
        if (v) style.setProperty(k, v)
        else style.removeProperty(k)
      }
    }
  }, [theme])
}
