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

// three >= 0.187's CommonJS entry calls process.emitWarning (Node-only) and crashes Hermes on load. @react-three/fiber
// require()s "three", so resolve every import of the bare package to the ES module build instead.
const threeModule = path.join(path.dirname(require.resolve("three")), "three.module.js");
const upstreamResolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName === "three") return { type: "sourceFile", filePath: threeModule };
  return (upstreamResolveRequest ?? context.resolveRequest)(context, moduleName, platform);
};

module.exports = config;
