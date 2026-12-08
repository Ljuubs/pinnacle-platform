"use client";

// A button at the top of a page that opens a short form in a dialog, such as
// "Add a client" (review item 16).

import { useRef } from "react";

export function DialogButton({
  label,
  title,
  look = "main",
  children,
}: {
  label: string;
  title: string;
  /** "risky": an outlined button, for deleting or removing. */
  look?: "main" | "risky";
  children: React.ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" className={look === "risky" ? "button-risky" : "button"} onClick={() => dialog.current?.showModal()}>
        {label}
      </button>
      <dialog
        ref={dialog}
        aria-label={title}
        className="confirm-dialog"
        onClick={(e) => e.target === dialog.current && dialog.current?.close()}
      >
        <div className="mb-6 flex items-start justify-between gap-6">
          <p className="heading-3">{title}</p>
          <button
            type="button"
            onClick={() => dialog.current?.close()}
            className="icon-button -mt-2 -mr-2"
            aria-label="Close"
            title="Close"
          >
            <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
              <path d="M5 5l10 10M15 5L5 15" />
            </svg>
          </button>
        </div>
        {children}
      </dialog>
    </>
  );
}
