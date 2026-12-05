// Every team page: the undo bar stays in place while you move between pages.

import { UndoProvider } from "./undo.tsx";

export default function TeamLayout({ children }: { children: React.ReactNode }) {
  return <UndoProvider>{children}</UndoProvider>;
}
