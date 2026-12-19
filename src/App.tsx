import { lazy, Suspense, useEffect, useState } from "react"
import { topics } from "./topics"
import { RotateHint } from "./engine/RotateHint" // direct import keeps Mafs/KaTeX out of the main chunk

// Dev-only tools, left out of the build.
const ShoreEditor = import.meta.env.DEV ? lazy(() => import("./topics/tides/shore/ShoreEditor")) : null

// Hash routing (#/tides) works on GitHub Pages without any server config.
function useHashRoute() {
  const get = () => window.location.hash.replace(/^#\/?/, "")
  const [route, setRoute] = useState(get)
  useEffect(() => {
    const onChange = () => {
      setRoute(get())
      window.scrollTo(0, 0)
    }
    window.addEventListener("hashchange", onChange)
    return () => window.removeEventListener("hashchange", onChange)
  }, [])
  return route
}

export default function App() {
  const route = useHashRoute()
  const editor = route.match(/^shore-editor(?:\/([\w-]+))?$/) // #/shore-editor or #/shore-editor/<mesh name>
  if (ShoreEditor && editor) {
    return (
      <Suspense fallback={<div className="loading">Loading…</div>}>
        <ShoreEditor name={editor[1]} />
      </Suspense>
    )
  }

  const topic = topics.find((t) => t.slug === route) ?? (topics.length === 1 ? topics[0] : undefined)

  if (topic) {
    return (
      <>
        <RotateHint />
        <Suspense fallback={<div className="loading">Loading…</div>}>
          <topic.Component />
        </Suspense>
      </>
    )
  }

  return (
    <main className="home">
      <h1>Explainers</h1>
      <ul>
        {topics.map((t) => (
          <li key={t.slug}>
            <a href={`#/${t.slug}`}>{t.title}</a>
            <p>{t.summary}</p>
          </li>
        ))}
      </ul>
    </main>
  )
}
