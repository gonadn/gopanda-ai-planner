/**
 * Local Windows builds only: pins the app's CMake to 3.31.6. The default CMake 3.22.1 ships a ninja that ignores
 * LongPathsEnabled, and the codegen object paths (react-native-safe-area-context, react-native-svg) pass 260 characters.
 * EAS and CI build on Linux and keep the default, so this does nothing there.
 */
const { withAppBuildGradle } = require("expo/config-plugins");

const CMAKE_VERSION = "3.31.6";

module.exports = function withWindowsCmake(config) {
  if (process.platform !== "win32") return config;
  return withAppBuildGradle(config, (cfg) => {
    if (!cfg.modResults.contents.includes(`version "${CMAKE_VERSION}"`)) {
      cfg.modResults.contents = cfg.modResults.contents.replace(
        /\n\s*ndkVersion rootProject\.ext\.ndkVersion\n/,
        (match) => `${match}    externalNativeBuild { cmake { version "${CMAKE_VERSION}" } }\n`,
      );
    }
    return cfg;
  });
};
