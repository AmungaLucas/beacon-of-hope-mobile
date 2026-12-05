const { getDefaultConfig } = require('expo/metro-config');
const { prepareBible } = require('./config/prepare-bible.cjs');
const config = getDefaultConfig(__dirname);
// The journey also uses SQLite on web. Keep its bundled WASM resolvable and
// enable the browser isolation required by SharedArrayBuffer.
if (!config.resolver.assetExts.includes('wasm')) config.resolver.assetExts.push('wasm');
// The offline Bible payloads ship as plain assets: the prebuilt SQLite
// database (native) and the chunked JSON pack (web) are fetched/copied at
// runtime so Metro never compiles their contents into an object literal —
// Hermes cannot handle very large literals and silently drops verses.
if (!config.resolver.assetExts.includes('pack')) config.resolver.assetExts.push('pack');
if (!config.resolver.assetExts.includes('db')) config.resolver.assetExts.push('db');
const enhanceMiddleware = config.server.enhanceMiddleware;
config.server.enhanceMiddleware = (middleware, server) => {
  const handler = enhanceMiddleware ? enhanceMiddleware(middleware, server) : middleware;
  return (req, res, next) => {
    res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    handler(req, res, next);
  };
};
// Validate the bundled offline payloads inside projectRoot before Metro builds
// its file map. Keep Expo's default watch folders and exclusions intact.
const biblePaths = prepareBible(__dirname);
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName === '@bhope/bible-data') {
    // Native reads the prebuilt SQLite database; web fetches the chunked JSON
    // pack (or the development sample under BHOPE_BIBLE_MODE=sample).
    const target = platform === 'web' ? biblePaths.pack : biblePaths.database;
    return context.resolveRequest(context, target, platform);
  }
  if (moduleName === '@bhope/bible-meta') {
    return context.resolveRequest(context, biblePaths.meta, platform);
  }
  return context.resolveRequest(context, moduleName, platform);
};
module.exports = config;
