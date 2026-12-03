// The loading screen: the Pinnacle symbol (Pinnacle's own file,
// public/brand/pinnacle-symbol-white.png) filling up from the bottom in the
// brand violet, again and again, while a page loads (Mike, 3 Dec 2026).
//
// The symbol file is used as a mask, so the shape is exactly the supplied
// artwork: a faint copy shows the whole symbol, and a violet layer cut to the
// same shape rises through it.

export function Loader({ label = "Loading", fullScreen = true }: { label?: string; fullScreen?: boolean }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex items-center justify-center ${fullScreen ? "min-h-screen flex-1" : "py-10"}`}
    >
      <div className="loader-symbol" aria-hidden>
        <span className="loader-fill" />
      </div>
      <span className="sr-only">{label}…</span>
    </div>
  );
}
