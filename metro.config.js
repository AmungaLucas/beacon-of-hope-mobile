const { getDefaultConfig } = require('expo/metro-config');
const { prepareBible } = require('./config/prepare-bible.cjs');
const config = getDefaultConfig(__dirname);
// The journey also uses SQLite on web. Keep its bundled WASM resolvable and
// enable the browser isolation required by SharedArrayBuffer.
if (!config.resolver.assetExts.includes('wasm')) config.resolver.assetExts.push('wasm');
const enhanceMiddleware = config.server.enhanceMiddleware;
config.server.enhanceMiddleware = (middleware, server) => {
  const handler = enhanceMiddleware ? enhanceMiddleware(middleware, server) : middleware;
  return (req, res, next) => {
    res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    handler(req, res, next);
  };
};
// Validate the bundled offline file inside projectRoot before Metro builds its file map.
// Keep Expo's default watch folders and exclusions intact.
const bibleFile = prepareBible(__dirname);
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName === '@bhope/bible-data') {
    return context.resolveRequest(context, bibleFile, platform);
  }
  return context.resolveRequest(context, moduleName, platform);
};
module.exports = config;
