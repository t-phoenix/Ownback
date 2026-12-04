// The app reuses the web's platform-neutral code in ../frontend/lib (docs/17 §2).
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const shared = path.resolve(__dirname, '../frontend/lib');
const config = getDefaultConfig(__dirname);
config.watchFolders = [shared];
// One copy of react etc.: packages imported from frontend/lib resolve from mobile/node_modules, never frontend/node_modules.
config.resolver.resolveRequest = (ctx, name, platform) => {
  if (!name.startsWith('.') && ctx.originModulePath.startsWith(shared)) ctx = { ...ctx, originModulePath: path.join(__dirname, 'index.ts') };
  // Privy's documented Metro settings: jose's browser build, and no package exports for isows / zustand.
  if (name === 'jose') ctx = { ...ctx, unstable_conditionNames: ['browser'] };
  if (name === 'isows' || name.startsWith('zustand')) ctx = { ...ctx, unstable_enablePackageExports: false };
  return ctx.resolveRequest(ctx, name, platform);
};
module.exports = config;
