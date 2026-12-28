const { existsSync } = require('node:fs');
const { join } = require('node:path');

const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// The browser preview runs SQLite as WebAssembly, which needs this file type and these two headers.
config.resolver.assetExts.push('wasm');
config.server.enhanceMiddleware = (middleware) => (req, res, next) => {
  res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  return middleware(req, res, next);
};

// Your own songs come with the app. Without the file, the app is built without them.
const ownSongs = join(__dirname, 'library', 'chordflow-my-library.json');
config.resolver.resolveRequest = (context, name, platform) => {
  if (name !== 'own-songs') return context.resolveRequest(context, name, platform);
  return existsSync(ownSongs) ? { type: 'sourceFile', filePath: ownSongs } : { type: 'empty' };
};

module.exports = config;
