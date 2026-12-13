/**
 * Config plugin for the local roomplan module (iOS, Apple RoomPlan).
 * - NSCameraUsageDescription (Norwegian) when the app config has none: RoomPlan uses the camera + LiDAR.
 * - Deployment target 17.0 comes from expo-build-properties in app.json (RoomPlan multi-room APIs).
 * - No UIRequiredDeviceCapabilities: the app installs on every iPhone and falls back to manual measurement
 *   (RoomCaptureSession.isSupported is false without LiDAR).
 * Android: nothing.
 */
const { withInfoPlist } = require("expo/config-plugins");

const CAMERA_TEXT =
  "GoPanda AI Planner bruker kameraet og LiDAR-sensoren til å skanne rom og måle opp vegger, dører og vinduer.";

module.exports = function withRoomPlan(config) {
  return withInfoPlist(config, (c) => {
    if (!c.modResults.NSCameraUsageDescription) c.modResults.NSCameraUsageDescription = CAMERA_TEXT;
    return c;
  });
};
