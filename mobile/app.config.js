const { withAndroidManifest } = require('expo/config-plugins');

/**
 * Android release builds block plain http://, which is right for a hosted server.
 * ALLOW_HTTP=1 lifts that for builds that talk to a server on your own Wi-Fi.
 */
const allowHttp = (config) => withAndroidManifest(config, (c) => {
  c.modResults.manifest.application[0].$['android:usesCleartextTraffic'] = 'true';
  return c;
});

module.exports = ({ config }) => {
  // Phones and stores accept an update only when this number goes up, so each build on GitHub uses its run number.
  const build = Number(process.env.BUILD_NUMBER) || 1;
  const app = { ...config, android: { ...config.android, versionCode: build }, ios: { ...config.ios, buildNumber: String(build) } };
  return process.env.ALLOW_HTTP === '1' ? allowHttp(app) : app;
};
