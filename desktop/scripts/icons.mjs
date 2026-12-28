// Makes the app and tray icon from the brand icon. Run after changing public/icons/app-icon.svg.
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const sharp = createRequire(new URL("../../package.json", import.meta.url))("sharp"); // comes with the web app
const at = (p) => fileURLToPath(new URL(p, import.meta.url));
const svg = at("../../public/icons/app-icon.svg");
await sharp(svg, { density: 300 }).resize(512, 512).png().toFile(at("../build/icon.png")); // installer, exe
await sharp(svg, { density: 300 }).resize(256, 256).png().toFile(at("../src/icon.png")); // window, tray
