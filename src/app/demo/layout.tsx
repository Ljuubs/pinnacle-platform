// Shared frame for the demo pages: plain, and clearly marked as a preview
// with fake clients only.

export default function DemoLayout({ children }: LayoutProps<"/demo">) {
  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-5 py-10 sm:px-8">
      <p className="mb-8 border-l-2 border-pinnacle-violet pl-3 text-sm text-pinnacle-gray-blue">
        Preview with fake clients only. Plain pages to prove the survey, scoring and report work end to end; the
        designed report comes in a later step.
      </p>
      {children}
    </div>
  );
}
