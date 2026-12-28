/**
 * Automatic updates. The update file is checked against the hash in the release list, and in a signed build also
 * against our certificate, before it runs. Dependencies are passed in so the flow can be tested.
 */
const FIRST_MS = 15_000;
const EVERY_MS = 4 * 3600_000;

export function createUpdates({ autoUpdater, ask, notify, beforeRestart, onChange, log }) {
  let state = { step: "idle" };
  let manual = false; // someone is waiting for an answer
  const set = (next) => {
    state = next;
    onChange(state);
  };

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.allowDowngrade = false;
  autoUpdater.disableWebInstaller = true;
  autoUpdater.logger = log;

  const tell = (message, detail) => ask({ type: "info", message, detail, buttons: ["OK"] });

  autoUpdater.on("update-not-available", ({ version }) => {
    set({ step: "idle" });
    if (manual) tell("You have the latest version.", `Version ${version}`);
    manual = false;
  });
  autoUpdater.on("update-available", ({ version }) => {
    set({ step: "downloading", version, percent: 0 });
    notify("Update available", `Version ${version} is being downloaded. You can keep working.`);
  });
  autoUpdater.on("download-progress", ({ percent }) => set({ ...state, percent: Math.floor(percent) }));
  autoUpdater.on("update-downloaded", ({ version }) => {
    set({ step: "ready", version });
    if (manual) restart();
    else notify("Update ready", `Click to restart and install version ${version}.`, restart);
    manual = false;
  });
  autoUpdater.on("error", (err) => {
    log.error(err);
    const waiting = manual;
    manual = false;
    if (state.step !== "ready") set({ step: "idle" });
    if (waiting) tell("Could not update.", "Check your internet connection and try again later.");
  });

  async function restart() {
    if (state.step !== "ready") return;
    const choice = await ask({
      type: "question",
      message: `Restart to install version ${state.version}?`,
      detail:
        "Finish anything you are typing first. If you choose Later, it is installed when you exit the app.",
      buttons: ["Restart now", "Later"],
      cancelId: 1,
    });
    if (choice !== 0) return;
    beforeRestart();
    autoUpdater.quitAndInstall(true, true); // no questions, and start the app again
  }

  async function check({ byUser = false } = {}) {
    if (state.step === "ready") return byUser ? restart() : undefined;
    manual ||= byUser;
    if (state.step !== "idle") return;
    set({ step: "checking" });
    await autoUpdater.checkForUpdates().catch(() => {}); // reported through the "error" event
  }

  return {
    check,
    restart,
    get state() {
      return state;
    },
    start() {
      setTimeout(check, FIRST_MS);
      setInterval(check, EVERY_MS);
    },
  };
}
