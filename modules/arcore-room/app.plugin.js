/**
 * Config plugin for the local arcore-room module (Android, ARCore guided room capture).
 * The library manifest already declares CAMERA, the optional camera.ar feature, the com.google.ar.core=optional
 * meta-data and GuidedCaptureActivity; they merge into the app manifest at build time. This plugin only makes sure
 * CAMERA is in the app's permission list too (expo prebuild output is readable) and does nothing on iOS.
 */
const { AndroidConfig } = require("expo/config-plugins");

module.exports = function withArcoreRoom(config) {
  return AndroidConfig.Permissions.withPermissions(config, ["android.permission.CAMERA"]);
};
