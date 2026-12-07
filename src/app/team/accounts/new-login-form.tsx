"use client";

import { useActionState, useState } from "react";

import { addAccount } from "../actions.ts";
import { PasswordField } from "../../password-field.tsx";

const field = "field";

export function NewLoginForm({
  clients,
  chosen,
  minPassword,
}: {
  clients: { id: string; name: string }[];
  /** A client chosen beforehand (from "Create one" on their page): their name and saved email are filled in. */
  chosen?: { id: string; name: string; email: string | null };
  minPassword: number;
}) {
  const [result, action, pending] = useActionState(addAccount, null);
  const [role, setRole] = useState("client");
  const [method, setMethod] = useState("invite");
  return (
    <form action={action} className="flex flex-col gap-4">
      <label className="flex flex-col gap-2">
        <span className="text-sm text-muted">Access level</span>
        <select name="role" value={role} onChange={(e) => setRole(e.target.value)} className={field}>
          <option value="client">Client</option>
          <option value="coach">Coach / therapist</option>
          <option value="admin">Admin</option>
        </select>
      </label>
      {role === "client" && (
        <label className="flex flex-col gap-2">
          <span className="text-sm text-muted">Which client</span>
          <select name="client" defaultValue={chosen?.id ?? "new"} className={field}>
            <option value="new">A new invented client, with the name below</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="flex flex-col gap-2">
        <span className="text-sm text-muted">Name</span>
        <input name="name" required defaultValue={chosen?.name} className={field} />
      </label>
      <label className="flex flex-col gap-2">
        <span className="text-sm text-muted">Email address</span>
        <input type="email" name="email" required defaultValue={chosen?.email ?? undefined} autoComplete="off" className={field} />
      </label>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm text-muted">Password</legend>
        <label className="flex items-center gap-2 text-sm">
          <input type="radio" name="method" value="invite" checked={method === "invite"} onChange={() => setMethod("invite")} />
          Email them an invitation to choose their own
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="radio" name="method" value="password" checked={method === "password"} onChange={() => setMethod("password")} />
          Set a password now (invented test logins)
        </label>
      </fieldset>
      {method === "password" && (
        <label className="flex flex-col gap-2">
          <span className="text-sm text-muted">Password (at least {minPassword} characters)</span>
          <PasswordField name="password" required minLength={minPassword} autoComplete="new-password" className={field} />
        </label>
      )}
      {result?.error && (
        <p role="alert" className="text-sm">
          {result.error}
        </p>
      )}
      {result?.done && (
        <p role="status" className="notice text-sm">
          {result.done}
        </p>
      )}
      <button type="submit" disabled={pending} className="self-start button">
        {pending ? "Creating…" : method === "invite" ? "Create login and send invitation" : "Create login"}
      </button>
    </form>
  );
}
