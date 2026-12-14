const { withAppBuildGradle } = require('expo/config-plugins');

// Local Windows builds only (npx expo prebuild + gradlew on a Windows PC). React Native's C++ build creates object
// files whose paths pass Windows' 260-character limit, and the ninja that ships with CMake 3.22 cannot handle them
// ("Filename longer than 260 characters"). CMake 3.31's ninja can, once Windows long paths are on
// (HKLM\SYSTEM\CurrentControlSet\Control\FileSystem LongPathsEnabled = 1). EAS builds on Linux/macOS: no change there.
const MARKER = '// gopanda: windows cmake 3.31';
const CMAKE_VERSION = '3.31.6';

module.exports = function androidWindowsCmake(config) {
  if (process.platform !== 'win32') return config;
  return withAppBuildGradle(config, value => {
    const contents = value.modResults.contents;
    if (contents.includes(MARKER)) return value;
    const anchor = /(^|\n)android\s*\{[ \t]*\r?\n/;
    if (!anchor.test(contents)) return value;
    value.modResults.contents = contents.replace(
      anchor,
      match => `${match}    ${MARKER}\n    externalNativeBuild {\n        cmake {\n            version "${CMAKE_VERSION}"\n        }\n    }\n`
    );
    return value;
  });
};
