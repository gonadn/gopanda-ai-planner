/**
 * Which capture methods a device offers, best first (contract "Room capture and 3D"): ROOMPLAN on LiDAR iOS 17+,
 * ARCORE_GUIDED on ARCore-capable Android, MANUAL everywhere. Pure, so it is unit-tested.
 */
export type CaptureOption =
  | { method: "ROOMPLAN"; ready: true }
  | { method: "ARCORE_GUIDED"; ready: boolean; needsInstall: boolean }
  | { method: "MANUAL"; ready: true };

export function captureOptions(input: { platform: string; roomPlanSupported: boolean; arcoreAvailability: string }): CaptureOption[] {
  const out: CaptureOption[] = [];
  if (input.platform === "ios" && input.roomPlanSupported) out.push({ method: "ROOMPLAN", ready: true });
  if (input.platform === "android") {
    const a = input.arcoreAvailability;
    if (a === "SUPPORTED_INSTALLED") out.push({ method: "ARCORE_GUIDED", ready: true, needsInstall: false });
    else if (a === "SUPPORTED_NOT_INSTALLED" || a === "SUPPORTED_APK_TOO_OLD") out.push({ method: "ARCORE_GUIDED", ready: false, needsInstall: true });
  }
  out.push({ method: "MANUAL", ready: true });
  return out;
}
