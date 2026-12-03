// app.json holds the app config. This file adds two things:
// 1. The Play developer-verification file (every build, see plugins/withAdiRegistration.js).
// 2. For side-loaded APKs (the eas.json preview profiles set ANDROID_APK_ABIS), only those
//    CPU types, with native libraries and the JS bundle compressed. Store builds (AAB) keep
//    all CPU types, since Google Play already sends each phone only its own CPU type.
module.exports = ({ config }) => {
  const abis = process.env.ANDROID_APK_ABIS;

  const plugins = abis
    ? config.plugins.map((plugin) => {
        const [name, options = {}] = Array.isArray(plugin) ? plugin : [plugin];
        if (name !== 'expo-build-properties') return plugin;
        return [
          name,
          {
            ...options,
            android: {
              ...options.android,
              buildArchs: abis.split(',').map((abi) => abi.trim()),
              useLegacyPackaging: true,
              enableBundleCompression: true,
            },
          },
        ];
      })
    : config.plugins;

  return {
    ...config,
    plugins: [...plugins, './plugins/withAdiRegistration'],
  };
};
