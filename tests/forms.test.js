import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";

// A form sent before the page's scripts have loaded is sent by the browser itself. Without method="post" it would
// put every field, passwords included, into the address bar, the history and the server log.
test("forms handled by script use method=post", () => {
  const bad = readdirSync("src", { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile() && f.name.endsWith(".js"))
    .map((f) => join(f.parentPath, f.name))
    .flatMap((f) => {
      const forms = readFileSync(f, "utf8").match(/<form\b[\s\S]*?onSubmit=[\s\S]*?>/g) ?? [];
      return forms.filter((x) => !x.includes('method="post"')).map(() => f);
    });
  expect(bad).toEqual([]);
});
