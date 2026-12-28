import assert from "node:assert/strict";
import { test } from "node:test";
import {
  allowPermission,
  canFrame,
  canDownloadFrom,
  canOpenOutside,
  canSave,
  isAppUrl,
  parseAppUrl,
  usableBounds,
} from "../src/rules.js";

const APP = "https://app.example.com";

test("the server address must be HTTPS and nothing but a host", () => {
  assert.equal(parseAppUrl("https://app.example.com/"), APP);
  assert.equal(parseAppUrl("http://localhost:3000"), "http://localhost:3000");
  for (const bad of [
    undefined,
    "",
    "app.example.com",
    "http://app.example.com",
    "http://localhost.evil.com",
    "file:///c:/x.html",
    "https://user:pw@app.example.com",
    "https://app.example.com/pro",
  ])
    assert.throws(() => parseAppUrl(bad), undefined, String(bad));
});

test("look-alike addresses are not our site", () => {
  assert.ok(isAppUrl("https://app.example.com/pro?x=1", APP));
  for (const bad of [
    "https://app.example.com.evil.com/",
    "https://app.example.com@evil.com/",
    "https://app.example.com:8443/",
    "http://app.example.com/",
    "file:///pro",
    "nonsense",
    null,
  ])
    assert.equal(isAppUrl(bad, APP), false, String(bad));
});

test("only web, mail and phone links reach Windows", () => {
  for (const ok of ["https://meet.example.com/x", "mailto:a@example.com", "tel:+911234567890"])
    assert.ok(canOpenOutside(ok));
  for (const bad of ["file:///c:/windows/x.exe", "ms-settings:", "javascript:1", "http://x.com", ""])
    assert.equal(canOpenOutside(bad), false, bad);
});

test("downloads: source and file type", () => {
  assert.ok(canDownloadFrom("https://files.s3.amazonaws.com/x", APP));
  assert.equal(canDownloadFrom("file:///c:/secret.txt", APP), false);
  assert.ok(canSave("GST return.PDF") && canSave("appointment.ics"));
  for (const bad of ["a.exe", "a.pdf.lnk", "a.html", "pdf", "a.json"]) assert.equal(canSave(bad), false, bad);
});

test("frames: our server, the file storage and the built-in PDF viewer", () => {
  for (const ok of [`${APP}/x`, "https://files.s3.amazonaws.com/x", "about:blank"])
    assert.ok(canFrame(ok, APP));
  assert.ok(canFrame("chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai/1234", APP));
  for (const bad of [
    "chrome-extension://other/x",
    "http://evil.com",
    "file:///c:/x",
    "data:text/html,x",
    undefined,
  ])
    assert.equal(canFrame(bad, APP), false, String(bad));
});

test("permissions: only for our site, never camera or location", () => {
  assert.ok(allowPermission("notifications", `${APP}/pro`, APP));
  assert.equal(allowPermission("notifications", "https://evil.com", APP), false);
  for (const p of ["media", "geolocation", "openExternal", "hid", "midi", "clipboard-read"])
    assert.equal(allowPermission(p, APP, APP), false, p);
});

test("a saved window position is ignored when that screen is gone", () => {
  const screen = [{ workArea: { x: 0, y: 0, width: 1920, height: 1040 } }];
  const b = { x: 100, y: 50, width: 1200, height: 800 };
  assert.deepEqual(usableBounds(b, screen), b);
  assert.equal(usableBounds({ ...b, x: 2500 }, screen), null);
  assert.equal(usableBounds({ ...b, y: -500 }, screen), null);
  assert.equal(usableBounds({ ...b, width: 10 }, screen), null);
  assert.equal(usableBounds({ x: "1" }, screen), null);
  assert.equal(usableBounds(undefined, screen), null);
});
