import Constants from "expo-constants";
import * as Device from "expo-device";
import { Platform } from "react-native";
import { arcoreAvailability, captureWithArcore, requestArcoreInstall } from "../../modules/arcore-room";
import { captureWithRoomPlan, isRoomPlanSupported } from "../../modules/roomplan";
import type { PlannerApi } from "../api/plannerApi";
import type { Room } from "../api/types";
import { guidedGeometry } from "../geometry/arcore";
import { roomPlanToGeometry } from "../geometry/roomplan";
import type { PlanGeometry } from "../geometry/types";
import { fileSize, putFile, writeTemp } from "../native/io";
import { captureOptions, type CaptureOption } from "./methods";
import { CONTENT_TYPES, submitCapture, type CaptureFile } from "./submitCapture";

/** Device glue: native capture → PlanGeometry (pure converters) → upload + complete (submitCapture). */
export function deviceCaptureOptions(): CaptureOption[] {
  return captureOptions({ platform: Platform.OS, roomPlanSupported: isRoomPlanSupported(), arcoreAvailability: arcoreAvailability() });
}

export function deviceInfo(extra?: { model?: string; os?: string }): PlanGeometry["device"] {
  return {
    model: extra?.model || Device.modelName || Device.modelId || "unknown",
    os: extra?.os || `${Device.osName ?? Platform.OS} ${Device.osVersion ?? ""}`.trim(),
    appVersion: Constants.expoConfig?.version ?? "1.0.0",
  };
}

export { requestArcoreInstall };

const deps = (api: PlannerApi) => ({ captureUploadUrl: api.captureUploadUrl, completeCapture: api.completeCapture, put: putFile, writeTemp });

/** RoomPlan (LiDAR). Resolves the updated Room, or null when the customer cancelled. */
export async function captureRoomPlan(api: PlannerApi, room: { id: string; name: string }, options: { multiRoom: boolean; locale: string; roomNames?: string[] }): Promise<Room | null> {
  const result = await captureWithRoomPlan({ multiRoom: options.multiRoom, locale: options.locale });
  if (!result) return null;
  const names = options.multiRoom ? [room.name, ...(options.roomNames ?? [])] : [room.name];
  const geometry = roomPlanToGeometry(result, { names, device: deviceInfo(result.device) });
  const extra: CaptureFile[] = [
    { name: "capturedRoom.json", uri: result.rawJsonUri, contentType: CONTENT_TYPES["capturedRoom.json"], bytes: await fileSize(result.rawJsonUri) },
    { name: "room.usdz", uri: result.usdzUri, contentType: CONTENT_TYPES["room.usdz"], bytes: await fileSize(result.usdzUri) },
  ];
  return submitCapture(deps(api), room.id, geometry, extra);
}

/** ARCore guided capture. Resolves the updated Room, or null when the customer cancelled. */
export async function captureArcore(api: PlannerApi, room: { id: string; name: string }, locale: string): Promise<Room | null> {
  const capture = await captureWithArcore({ roomName: room.name, locale });
  if (!capture) return null;
  const geometry = guidedGeometry({ ...capture, roomName: room.name }, room.id, deviceInfo());
  return submitCapture(deps(api), room.id, geometry);
}

/** A room drawn by hand (src/design/drawRoom.ts): MANUAL geometry through the same upload as a scan. */
export async function submitDrawnRoom(api: PlannerApi, roomId: string, geometry: PlanGeometry): Promise<Room> {
  return submitCapture(deps(api), roomId, geometry);
}
