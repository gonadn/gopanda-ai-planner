// Metro for GoPanda Vision. Generated native output (CNG) and native module build folders are never crawled.
const path = require("path");
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);
const existing = config.resolver.blockList;
config.resolver.blockList = [
  ...(Array.isArray(existing) ? existing : existing ? [existing] : []),
  /[/\\]android[/\\](app[/\\])?(build|\.cxx)[/\\].*/,
  /[/\\]android[/\\]\.gradle[/\\].*/,
  /[/\\]ios[/\\](Pods|build)[/\\].*/,
  /[/\\]modules[/\\][^/\\]+[/\\]android[/\\](build|\.gradle)[/\\].*/,
];

// three 0.187+: the CommonJS entry (build/three.cjs, picked for every require("three"), including Babel's
// compiled imports and @react-three/fiber) starts with process.emitWarning(), which does not exist in React
// Native: "TypeError: undefined is not a function" at app start (red screen in debug, instant crash in release).
// Resolve "three" to the ES module build instead, for all importers, so there is still one three instance.
const THREE_ESM = path.join(__dirname, "node_modules", "three", "build", "three.module.js");
const upstreamResolve = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName === "three") return { type: "sourceFile", filePath: THREE_ESM };
  return (upstreamResolve ?? context.resolveRequest)(context, moduleName, platform);
};

module.exports = config;
