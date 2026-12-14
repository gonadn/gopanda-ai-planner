// Makes every USB device / emulator reach Metro before `expo start` / `expo run:android`.
//
// Why: a debug build has no JS inside; it downloads it from Metro through `adb reverse`. When the ADB
// server on this PC hangs (it does, with the Samsung tablet), the reverse is never set, the device cannot
// reach Metro and Android silently runs the LAST bundle it cached: old code on the tablet, new code on
// the emulator. This restarts ADB with timeouts so a hung server can never block the next step.
//
// Usage: node scripts/adb-ready.mjs [port]   (default 8082)
import { spawnSync } from "node:child_process";
import path from "node:path";

const port = process.argv[2] || "8082";
const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || "";
const adb = sdk ? path.join(sdk, "platform-tools", process.platform === "win32" ? "adb.exe" : "adb") : "adb";

const run = (args, timeout = 15000) => {
  const r = spawnSync(adb, args, { encoding: "utf8", timeout, windowsHide: true });
  return { ok: r.status === 0 && !r.error, out: `${r.stdout || ""}${r.stderr || ""}`.trim(), hung: r.error?.code === "ETIMEDOUT" };
};

// A stuck server ignores kill-server, so force-kill it on Windows.
run(["kill-server"], 8000);
if (process.platform === "win32") spawnSync("taskkill", ["/F", "/IM", "adb.exe"], { stdio: "ignore", windowsHide: true });
if (!run(["start-server"], 20000).ok) console.warn("[adb-ready] ADB server did not start cleanly.");

const listDevices = () =>
  run(["devices"]).out.split(/\r?\n/).slice(1).map((l) => l.trim().split(/\s+/)).filter((p) => p.length >= 2);

let devices = listDevices();
// A device may be "unauthorized"/"authorizing" for a moment after the restart; give it a few seconds.
for (let i = 0; i < 5 && devices.some(([, state]) => state !== "device"); i++) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 2000);
  devices = listDevices();
}

if (!devices.length) console.warn("[adb-ready] No Android device or emulator connected.");
for (const [serial, state] of devices) {
  if (state !== "device") {
    console.warn(`[adb-ready] ${serial}: ${state}. Unlock it and accept "Allow USB debugging" (tick "Always allow").`);
    continue;
  }
  const r = run(["-s", serial, "reverse", `tcp:${port}`, `tcp:${port}`]);
  console.log(`[adb-ready] ${serial}: ${r.ok ? `Metro port ${port} forwarded` : `reverse FAILED${r.hung ? " (timed out)" : ""}: ${r.out}`}`);
}
