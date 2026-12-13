import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";
import type { GuidedCapture } from "../../src/geometry/arcore";
import { parseGuidedCapture } from "../../src/capture/parseGuided";

export { parseGuidedCapture };

/**
 * JS side of the local ARCore module (android/…/ArcoreRoomModule.kt). Without the native module (Expo Go, iOS, old
 * builds) availability is "UNAVAILABLE" and the app offers manual measurement.
 */
export type ArcoreAvailability =
  | "SUPPORTED_INSTALLED" | "SUPPORTED_APK_TOO_OLD" | "SUPPORTED_NOT_INSTALLED" | "UNSUPPORTED_DEVICE_NOT_CAPABLE"
  | "UNKNOWN_CHECKING" | "UNKNOWN_ERROR" | "UNKNOWN_TIMED_OUT" | "UNAVAILABLE";

interface ArcoreNative {
  getAvailability(): ArcoreAvailability;
  requestInstall(): Promise<string>;
  startCapture(options: { roomName: string; locale: string }): Promise<string | null>;
}

let native: ArcoreNative | null | undefined;
function load(): ArcoreNative | null {
  if (native !== undefined) return native;
  try {
    native = Platform.OS === "android" ? requireOptionalNativeModule<ArcoreNative>("ArcoreRoom") : null;
  } catch {
    native = null;
  }
  return native;
}

export function arcoreAvailability(): ArcoreAvailability {
  try {
    return load()?.getAvailability() ?? "UNAVAILABLE";
  } catch {
    return "UNAVAILABLE";
  }
}

export async function requestArcoreInstall(): Promise<string> {
  const mod = load();
  if (!mod) throw new Error("arcore_unavailable");
  return mod.requestInstall();
}

/** Opens the guided capture. Resolves the raw capture, or null when the customer cancels. */
export async function captureWithArcore(options: { roomName: string; locale: string }): Promise<GuidedCapture | null> {
  const mod = load();
  if (!mod) throw new Error("arcore_unavailable");
  const json = await mod.startCapture(options);
  return json ? parseGuidedCapture(json) : null;
}
