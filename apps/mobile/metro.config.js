const { getDefaultConfig } = require("expo/metro-config");
const config = getDefaultConfig(__dirname);
// Expo's renderer requires the exact mobile React patch even for hoisted dependencies.
config.resolver.resolveRequest = (context, name, platform) => {
  if (name === "react" || name.startsWith("react/")) {
    return { type: "sourceFile", filePath: require.resolve(name) };
  }
  return context.resolveRequest(context, name, platform);
};
module.exports = config;
