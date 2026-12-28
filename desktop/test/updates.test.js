import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { beforeEach, test } from "node:test";
import { createUpdates } from "../src/updates.js";

let up, asked, notes, answer, restarting, u;
beforeEach(() => {
  [asked, notes, answer, restarting] = [[], [], 0, false];
  up = Object.assign(new EventEmitter(), {
    checkForUpdates: async () => {},
    quitAndInstall: (...a) => (up.installed = a),
  });
  u = createUpdates({
    autoUpdater: up,
    ask: async (o) => (asked.push(o), answer),
    notify: (title, body, onClick) => notes.push({ title, onClick }),
    beforeRestart: () => (restarting = true),
    onChange: () => {},
    log: { error: () => {} },
  });
});

test("background update: notifies, downloads, installs only after a yes", async () => {
  await u.check();
  up.emit("update-available", { version: "1.1.0" });
  up.emit("download-progress", { percent: 41.7 });
  assert.deepEqual(u.state, { step: "downloading", version: "1.1.0", percent: 41 });
  up.emit("update-downloaded", { version: "1.1.0" });
  assert.deepEqual(
    notes.map((n) => n.title),
    ["Update available", "Update ready"],
  );
  assert.equal(asked.length, 0); // no window pops up while someone works

  answer = 1; // Later
  await notes[1].onClick();
  assert.equal(up.installed, undefined);
  assert.equal(up.autoInstallOnAppQuit, true);

  answer = 0; // Restart now
  await notes[1].onClick();
  assert.ok(restarting); // set first, or closing would only hide the window in the tray
  assert.deepEqual(up.installed, [true, true]);
});

test("checking by hand always gives an answer", async () => {
  await u.check({ byUser: true });
  up.emit("update-not-available", { version: "1.0.0" });
  assert.match(asked[0].message, /latest version/);
  await u.check({ byUser: true });
  up.emit("error", new Error("net::ERR"));
  assert.match(asked[1].message, /Could not update/);
  assert.equal(u.state.step, "idle");
});

test("a failed background check stays silent and can be repeated", async () => {
  let calls = 0;
  up.checkForUpdates = async () => {
    calls++;
    up.emit("error", new Error("offline"));
    throw new Error("offline");
  };
  await u.check();
  await u.check();
  assert.equal(calls, 2);
  assert.equal(asked.length + notes.length, 0);
});

test("a later error does not lose an update that is ready", () => {
  up.emit("update-downloaded", { version: "1.1.0" });
  up.emit("error", new Error("x"));
  assert.equal(u.state.step, "ready");
});

test("never goes back to an older version", () => assert.equal(up.allowDowngrade, false));
