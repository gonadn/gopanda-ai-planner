// Metro for GoPanda AI Planner. Generated native output (CNG) and native module build folders are never crawled.
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);
const existing = config.resolver.blockList;
config.resolver.blockList = [
  ...(Array.isArray(existing) ? existing : existing ? [existing] : []),
  /[/\]android[/\](app[/\])?(build|\.cxx)[/\].*/,
  /[/\]android[/\]\.gradle[/\].*/,
  /[/\]ios[/\](Pods|build)[/\].*/,
];

module.exports = config;
