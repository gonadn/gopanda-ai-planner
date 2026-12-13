// Metro for GoPanda Vision. Generated native output (CNG) and native module build folders are never crawled.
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

module.exports = config;
