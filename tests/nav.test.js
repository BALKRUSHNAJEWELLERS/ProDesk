import { readFileSync } from "node:fs";
import * as lucide from "lucide-react";
import { expect, it } from "vitest";
import { adminNav, clientNav, proNav } from "@/config/nav";

it("every menu entry has an icon that exists, and phones get at most four tabs", () => {
  const source = readFileSync("src/components/layout/SidebarNav.js", "utf8");
  const icons = /export const icons = \{([^}]+)\}/.exec(source)[1].match(/\w+/g);
  for (const name of icons) expect(lucide[name], name).toBeTruthy();
  for (const nav of [clientNav, proNav, adminNav]) {
    for (const entry of nav) expect(icons).toContain(entry.icon);
    expect(nav.filter((e) => e.tab).length).toBeLessThanOrEqual(4);
  }
});
