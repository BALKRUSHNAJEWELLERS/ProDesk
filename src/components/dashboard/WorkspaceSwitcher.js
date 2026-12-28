"use client";
import { ApiSelect } from "./ApiSelect";

/** Shown only to people who belong to more than one practice. */
export function WorkspaceSwitcher({ workspaces, active }) {
  return (
    <ApiSelect
      endpoint="/api/workspaces/active"
      method="PUT"
      name="workspaceId"
      value={active}
      options={workspaces.map((w) => [w.id, w.name])}
      label="Practice"
      redirectTo="/pro" // the current page may show a record of the other practice
      className="md:max-w-56"
    />
  );
}
