// Temporary holding page. Replaced by the login screen in build step 3.
export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 px-8 text-center">
      <p className="text-sm uppercase tracking-[0.3em] text-pinnacle-gray-blue">
        Pinnacle
      </p>
      <h1 className="text-4xl font-light sm:text-5xl">Assessment Platform</h1>
      <div className="h-px w-16 bg-pinnacle-violet" aria-hidden="true" />
      <p className="max-w-md text-pinnacle-gray-blue">
        In development. This page confirms the platform is online.
      </p>
    </main>
  );
}
