import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";
import type { RoomPlanRoom } from "../../src/geometry/roomplan";

/**
 * JS side of the local RoomPlan module (ios/RoomPlanModule.swift). Expo Go, Android and builds made before the module
 * existed have no "RoomPlan" native module: every call then reports "unsupported" instead of throwing.
 */
export interface RoomPlanCaptureResult {
  rooms: RoomPlanRoom[];
  /** file:// URI of Apple's Codable CapturedRoom JSON ({ "rooms": [...] }). */
  rawJsonUri: string;
  /** file:// URI of the USDZ (merged CapturedStructure when several rooms were captured). */
  usdzUri: string;
  device: { model: string; os: string };
}

interface RoomPlanNative {
  isSupported(): boolean;
  startCapture(options: { multiRoom: boolean; locale: string }): Promise<RoomPlanCaptureResult | null>;
}

let native: RoomPlanNative | null | undefined;
function load(): RoomPlanNative | null {
  if (native !== undefined) return native;
  try {
    native = Platform.OS === "ios" ? requireOptionalNativeModule<RoomPlanNative>("RoomPlan") : null;
  } catch {
    native = null;
  }
  return native;
}

/** LiDAR device with iOS 17+ and the module present. */
export function isRoomPlanSupported(): boolean {
  try {
    return load()?.isSupported() ?? false;
  } catch {
    return false;
  }
}

/** Opens the RoomPlan capture. Resolves null when the customer cancels. */
export async function captureWithRoomPlan(options: { multiRoom: boolean; locale: string }): Promise<RoomPlanCaptureResult | null> {
  const mod = load();
  if (!mod) throw new Error("roomplan_unavailable");
  return mod.startCapture(options);
}
