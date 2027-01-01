const { withAndroidManifest } = require("@expo/config-plugins");

const ADMOB_APP_ID = "ca-app-pub-8039413639676614~1158220603";

module.exports = function withMasAdMob(config) {
  return withAndroidManifest(config, (mod) => {
    const manifest = mod.modResults.manifest;
    const application = manifest.application?.[0];
    if (!application) {
      throw new Error("MAS AdMob: Android application manifest entry is missing.");
    }

    manifest.$ = manifest.$ || {};
    manifest.$["xmlns:tools"] = "http://schemas.android.com/tools";

    application["meta-data"] = application["meta-data"] || [];
    const entries = application["meta-data"];

    const setMeta = (name, value) => {
      const existing = entries.find((item) => item.$?.["android:name"] === name);
      if (existing) {
        existing.$["android:value"] = value;
        existing.$["tools:replace"] = "android:value";
      } else {
        entries.push({
          $: {
            "android:name": name,
            "android:value": value,
            "tools:replace": "android:value",
          },
        });
      }
    };

    setMeta("com.google.android.gms.ads.APPLICATION_ID", ADMOB_APP_ID);
    setMeta("com.google.android.gms.ads.flag.OPTIMIZE_INITIALIZATION", "true");
    setMeta("com.google.android.gms.ads.flag.OPTIMIZE_AD_LOADING", "true");
    setMeta("com.google.android.gms.ads.DELAY_APP_MEASUREMENT_INIT", "true");

    return mod;
  });
};
