// Google Play's developer verification checks that the APK carries
// assets/adi-registration.properties (the ID shown in Play Console). The file lives in
// mobile/assets/ and this plugin copies it into the Android project's assets folder so
// it ends up at the root of the APK's assets/. Remove this plugin only after Google
// has finished verifying the app.
const fs = require('fs');
const path = require('path');
const { withDangerousMod } = require('expo/config-plugins');

const FILE = 'adi-registration.properties';

module.exports = (config) =>
  withDangerousMod(config, [
    'android',
    async (cfg) => {
      const src = path.join(cfg.modRequest.projectRoot, 'assets', FILE);
      const dest = path.join(cfg.modRequest.platformProjectRoot, 'app', 'src', 'main', 'assets', FILE);
      if (!fs.existsSync(src)) {
        throw new Error(`${FILE} is missing from mobile/assets; Play developer verification needs it`);
      }
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(src, dest);
      return cfg;
    },
  ]);
