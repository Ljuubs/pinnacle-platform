"use client";

// Shown when a demo page fails (for example, the database settings are
// missing). The details go to the server log, not the screen.

export default function DemoError({ retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <main>
      <h1 className="mb-4 text-3xl font-light">Something went wrong</h1>
      <p className="mb-6 text-pinnacle-gray-blue">
        The page could not be shown. The details are in the server log.
      </p>
      <button type="button" onClick={() => retry()} className="underline underline-offset-4">
        Try again
      </button>
    </main>
  );
}
