"use client";

import { useActionState, useState } from "react";

import { addAccount } from "../actions.ts";

const field = "rounded border border-pinnacle-gray-blue/50 bg-black px-3 py-2";

export function NewLoginForm({ clients, minPassword }: { clients: { id: string; name: string }[]; minPassword: number }) {
  const [result, action, pending] = useActionState(addAccount, null);
  const [role, setRole] = useState("client");
  const [method, setMethod] = useState("invite");
  return (
    <form action={action} className="flex flex-col gap-4">
      <label className="flex flex-col gap-2">
        <span className="text-sm text-pinnacle-gray-blue">Access level</span>
        <select name="role" value={role} onChange={(e) => setRole(e.target.value)} className={field}>
          <option value="client">Client</option>
          <option value="coach">Coach / therapist</option>
          <option value="admin">Admin</option>
        </select>
      </label>
      {role === "client" && (
        <label className="flex flex-col gap-2">
          <span className="text-sm text-pinnacle-gray-blue">Which client</span>
          <select name="client" defaultValue="new" className={field}>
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
        <span className="text-sm text-pinnacle-gray-blue">Name</span>
        <input name="name" required className={field} />
      </label>
      <label className="flex flex-col gap-2">
        <span className="text-sm text-pinnacle-gray-blue">Email address</span>
        <input type="email" name="email" required autoComplete="off" className={field} />
      </label>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm text-pinnacle-gray-blue">Password</legend>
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
          <span className="text-sm text-pinnacle-gray-blue">Password (at least {minPassword} characters)</span>
          <input type="password" name="password" required minLength={minPassword} autoComplete="new-password" className={field} />
        </label>
      )}
      {result?.error && (
        <p role="alert" className="text-sm">
          {result.error}
        </p>
      )}
      {result?.done && (
        <p role="status" className="border-l-2 border-pinnacle-violet pl-3 text-sm">
          {result.done}
        </p>
      )}
      <button type="submit" disabled={pending} className="self-start rounded bg-pinnacle-violet px-5 py-2 text-white disabled:opacity-60">
        {pending ? "Creating…" : method === "invite" ? "Create login and send invitation" : "Create login"}
      </button>
    </form>
  );
}
