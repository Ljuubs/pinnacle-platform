"use client";

// A password box with "Show" beside it (review item 17), so a mistyped
// password can be checked before it is sent.

import { useState } from "react";

export function PasswordField({
  className = "field",
  ...props
}: Omit<React.InputHTMLAttributes<HTMLInputElement>, "type">) {
  const [shown, setShown] = useState(false);
  return (
    <span className="relative flex">
      <input {...props} type={shown ? "text" : "password"} className={`${className} w-full pr-16`} />
      <button
        type="button"
        onClick={() => setShown((s) => !s)}
        aria-pressed={shown}
        aria-label={shown ? "Hide the password" : "Show the password"}
        className="absolute inset-y-0 right-0 flex min-w-11 items-center justify-center px-3 text-xs text-muted hover:text-ink"
      >
        {shown ? "Hide" : "Show"}
      </button>
    </span>
  );
}
