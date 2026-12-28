import { describe, it, expect } from "vitest";
import { can, PERMISSIONS } from "@/server/policy";

describe("permission matrix", () => {
  const writes = ["clients:write", "documents:write", "tasks:write", "appointments:write", "messages:write"];
  it("viewers can read everything operational but write nothing", () => {
    for (const p of ["clients:read", "documents:read", "tasks:read", "appointments:read"])
      expect(can("VIEWER", p)).toBe(true);
    for (const p of writes) expect(can("VIEWER", p)).toBe(false);
  });
  it("staff can work on clients but cannot delete, assign, or manage the workspace", () => {
    for (const p of writes) expect(can("STAFF", p)).toBe(true);
    for (const p of [
      "clients:delete",
      "clients:assign",
      "members:manage",
      "members:read",
      "workspace:manage",
      "services:write",
      "documents:delete",
    ])
      expect(can("STAFF", p)).toBe(false);
  });
  it("managers add client deletion and assignment but not member or workspace management", () => {
    expect(can("MANAGER", "clients:assign")).toBe(true);
    expect(can("MANAGER", "members:manage")).toBe(false);
    expect(can("MANAGER", "workspace:manage")).toBe(false);
  });
  it("only owners manage members and the workspace", () => {
    expect(can("OWNER", "members:manage")).toBe(true);
    expect(can("OWNER", "workspace:manage")).toBe(true);
  });
  it("roles are strictly nested and unknown roles or permissions are denied", () => {
    expect([...PERMISSIONS.VIEWER].every((p) => PERMISSIONS.STAFF.has(p))).toBe(true);
    expect([...PERMISSIONS.STAFF].every((p) => PERMISSIONS.MANAGER.has(p))).toBe(true);
    expect([...PERMISSIONS.MANAGER].every((p) => PERMISSIONS.OWNER.has(p))).toBe(true);
    expect(can("CLIENT", "clients:read")).toBe(false);
    expect(can(undefined, "clients:read")).toBe(false);
    expect(can("OWNER", "made:up")).toBe(false);
  });
});
