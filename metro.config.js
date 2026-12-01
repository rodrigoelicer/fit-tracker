// Learn more https://docs.expo.io/guides/customizing-metro
const { getDefaultConfig } = require('expo/metro-config');

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname);

// La versión web solo se usa para revisar pantallas en el navegador durante el desarrollo.
// expo-sqlite en web necesita cargar archivos wasm y estas cabeceras (SharedArrayBuffer).
config.resolver.assetExts.push('wasm');
config.server.enhanceMiddleware = (middleware) => {
  return (req, res, next) => {
    res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    middleware(req, res, next);
  };
};

// El equipo de desarrollo tiene 8 GB: sin esto Metro abre un proceso por núcleo, y al compilar el
// APK corre al mismo tiempo que Gradle.
config.maxWorkers = 2;

module.exports = config;
