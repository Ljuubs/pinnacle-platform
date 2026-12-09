"use client";

import { useActionState, useState } from "react";

import { addAccount } from "../actions.ts";
import { PasswordField } from "../../password-field.tsx";

const field = "field";

type ClientChoice = { id: string; name: string; hasLogin: boolean; email: string | null };

export function NewLoginForm({
  clients,
  chosen,
  minPassword,
}: {
  /** Every client, with whether they already have a login. */
  clients: ClientChoice[];
  /** A client chosen beforehand (from a client's page). */
  chosen?: string;
  minPassword: number;
}) {
  const [result, action, pending] = useActionState(addAccount, null);
  const [role, setRole] = useState("client");
  const [method, setMethod] = useState("invite");
  const [clientId, setClientId] = useState(clients.find((c) => c.id === chosen && !c.hasLogin)?.id ?? "new");
  const client = role === "client" ? clients.find((c) => c.id === clientId) : undefined;
  const needing = clients.filter((c) => !c.hasLogin);
  const having = clients.filter((c) => c.hasLogin);
  return (
    <form action={action} className="flex flex-col gap-4">
      <label className="flex flex-col gap-2">
        <span className="text-sm text-muted">Access level</span>
        <select name="role" value={role} onChange={(e) => setRole(e.target.value)} className={field}>
          <option value="client">Client</option>
          <option value="coach">Coach</option>
          <option value="therapist">Therapist</option>
          <option value="admin">Admin</option>
        </select>
      </label>
      {role === "client" && (
        <label className="flex flex-col gap-2">
          <span className="text-sm text-muted">Which client</span>
          <select name="client" value={clientId} onChange={(e) => setClientId(e.target.value)} className={field}>
            <option value="new">+ A new client</option>
            {needing.length > 0 && (
              <optgroup label="Clients without a login">
                {needing.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </optgroup>
            )}
            {having.length > 0 && (
              <optgroup label="Already have a login">
                {having.map((c) => (
                  <option key={c.id} value={c.id} disabled>
                    {c.name} (has a login)
                  </option>
                ))}
              </optgroup>
            )}
          </select>
          {client && (
            <span className="text-sm text-muted">
              The login is added to {client.name}&rsquo;s client record and uses their name.
            </span>
          )}
        </label>
      )}
      {client ? (
        <input type="hidden" name="name" value={client.name} />
      ) : (
        <label className="flex flex-col gap-2">
          <span className="text-sm text-muted">{role === "client" ? "New client's name" : "Name"}</span>
          <input name="name" required className={field} />
        </label>
      )}
      <label className="flex flex-col gap-2">
        <span className="text-sm text-muted">Email address</span>
        <input
          key={client?.id ?? "typed"}
          type="email"
          name="email"
          required
          defaultValue={client?.email ?? undefined}
          autoComplete="off"
          className={field}
        />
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
