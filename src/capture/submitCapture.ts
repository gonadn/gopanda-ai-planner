import type { CaptureFileName, Room } from "../api/types";
import { validatePlanGeometry } from "../geometry/validate";
import type { PlanGeometry } from "../geometry/types";

/**
 * Sends a finished capture to the server (contract "Room capture and 3D"):
 *   1. validate the geometry with the server's rules (never upload something the server would reject),
 *   2. POST /rooms/:id/captures/upload-url with the files (geometry.json always; capturedRoom.json + room.usdz for
 *      RoomPlan),
 *   3. PUT each file to its SAS URL,
 *   4. POST /captures/:id/complete { geometry } → Room with derived, UNCONFIRMED measurements.
 * File I/O is injected (expo-file-system in the app, fakes in tests).
 */
export interface CaptureFile {
  name: CaptureFileName;
  uri: string;
  contentType: string;
  bytes: number;
}

export interface SubmitCaptureDeps {
  captureUploadUrl(roomId: string, body: { method: PlanGeometry["source"]; files: { name: CaptureFileName; contentType: string; bytes: number }[] }): Promise<{ captureId: string; uploads: { name: CaptureFileName; uploadUrl: string; headers: Record<string, string> }[] }>;
  completeCapture(captureId: string, geometry: PlanGeometry): Promise<Room>;
  /** PUT a local file; resolves the HTTP status. */
  put(url: string, fileUri: string, headers: Record<string, string>): Promise<number>;
  /** Writes text to a temp file; resolves its URI and byte size. */
  writeTemp(name: string, text: string): Promise<{ uri: string; bytes: number }>;
}

export const CONTENT_TYPES: Record<CaptureFileName, string> = {
  "geometry.json": "application/json",
  "capturedRoom.json": "application/json",
  "room.usdz": "model/vnd.usdz+zip",
};

export async function submitCapture(deps: SubmitCaptureDeps, roomId: string, geometry: PlanGeometry, extraFiles: CaptureFile[] = []): Promise<Room> {
  const checked = validatePlanGeometry(geometry);
  if (!checked.ok || !checked.geometry) throw Object.assign(new Error("geometry_invalid"), { code: "geometry_invalid", details: checked.errors });
  const normalised = checked.geometry;
  const geo = await deps.writeTemp("geometry.json", JSON.stringify(normalised));
  const files: CaptureFile[] = [{ name: "geometry.json", uri: geo.uri, bytes: geo.bytes, contentType: CONTENT_TYPES["geometry.json"] }, ...extraFiles.filter((f) => f.bytes > 0)];
  const ticket = await deps.captureUploadUrl(roomId, { method: normalised.source, files: files.map(({ name, contentType, bytes }) => ({ name, contentType, bytes })) });
  for (const file of files) {
    const target = ticket.uploads.find((u) => u.name === file.name);
    if (!target) throw Object.assign(new Error("capture_upload_missing"), { code: "capture_upload_missing" });
    const status = await deps.put(target.uploadUrl, file.uri, target.headers);
    if (status < 200 || status >= 300) throw Object.assign(new Error(`storage_${status}`), { code: `storage_${status}`, status });
  }
  return deps.completeCapture(ticket.captureId, normalised);
}
