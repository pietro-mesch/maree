import { ReactNode } from "react"

/** A full-screen title block. */
export function Hero({ title, subtitle, children }: { title: ReactNode; subtitle?: ReactNode; children?: ReactNode }) {
  return (
    <header className="hero">
      <h1>{title}</h1>
      {subtitle && <p className="hero__subtitle">{subtitle}</p>}
      {children}
      <div className="hero__hint">scroll ↓</div>
    </header>
  )
}

/** A plain, centred column of text between scrolly sections. */
export function Prose({ children }: { children: ReactNode }) {
  return <section className="prose">{children}</section>
}
