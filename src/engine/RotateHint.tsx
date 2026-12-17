/**
 * Full-screen "rotate your phone" notice, shown by CSS only on phones held upright
 * (see `.rotate-hint` in styles.css). Web pages cannot lock orientation on iPhone, so this
 * is the reliable way to get the landscape layout. Where the browser allows it (Android
 * Chrome), a button also goes full screen and locks the orientation to landscape.
 */
export function RotateHint() {
  const canLock = typeof document !== "undefined" && document.fullscreenEnabled

  const goLandscape = async () => {
    try {
      await document.documentElement.requestFullscreen()
      // Not in every TypeScript DOM lib yet, and it throws where unsupported.
      await (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.("landscape")
    } catch {
      // Fine: the notice stays until the phone is turned by hand.
    }
  }

  return (
    <div className="rotate-hint" role="alert">
      <div className="rotate-hint__phone" aria-hidden="true" />
      <p>Ruota il telefono in orizzontale</p>
      {canLock && <button onClick={goLandscape}>Schermo intero orizzontale</button>}
    </div>
  )
}
