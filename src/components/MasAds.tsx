import React, { useEffect, useState } from "react";
import { Image, StyleSheet, Text, View } from "react-native";
import mobileAds, {
  AdsConsent,
  BannerAd,
  BannerAdSize,
  NativeAd,
  NativeAdView,
  NativeAsset,
  NativeAssetType,
  NativeMediaView,
  InterstitialAd,
  AdEventType,
  TestIds,
} from "react-native-google-mobile-ads";

const BANNER_UNIT_ID = __DEV__ ? TestIds.BANNER : "ca-app-pub-8039413639676614/2495353002";
const NATIVE_UNIT_ID = __DEV__ ? TestIds.NATIVE : "ca-app-pub-8039413639676614/9587374962";
const INTERSTITIAL_UNIT_ID = __DEV__ ? TestIds.INTERSTITIAL : "ca-app-pub-8039413639676614/2599294783";
let lastInterstitialAt = 0;
let interstitialInFlight = false;

let adsInitialization: Promise<boolean> | null = null;

export function initializeMasAds(): Promise<boolean> {
  if (!adsInitialization) {
    adsInitialization = (async () => {
      try {
        let consent;
        try {
          consent = await AdsConsent.gatherConsent();
        } catch (consentError) {
          console.warn("MAS AdMob consent update failed; checking existing consent.", consentError);
          consent = await AdsConsent.getConsentInfo();
        }
        if (!consent?.canRequestAds) return false;
        await mobileAds().initialize();
        return true;
      } catch (error) {
        console.warn("MAS AdMob initialization failed.", error);
        adsInitialization = null;
        return false;
      }
    })();
  }
  return adsInitialization;
}

export function maybeShowMasInterstitial(): void {
  const now = Date.now();
  if (interstitialInFlight || now - lastInterstitialAt < 5 * 60 * 1000) return;
  interstitialInFlight = true;
  void initializeMasAds().then((allowed) => {
    if (!allowed) { interstitialInFlight = false; return; }
    const ad = InterstitialAd.createForAdRequest(INTERSTITIAL_UNIT_ID);
    const subscriptions = [
      ad.addAdEventListener(AdEventType.LOADED, () => {
        lastInterstitialAt = Date.now();
        void ad.show().catch((error) => {
          console.warn("MAS interstitial could not be shown.", error);
          subscriptions.forEach((subscription) => subscription.remove());
          interstitialInFlight = false;
        });
      }),
      ad.addAdEventListener(AdEventType.CLOSED, () => {
        subscriptions.forEach((subscription) => subscription.remove());
        interstitialInFlight = false;
      }),
      ad.addAdEventListener(AdEventType.ERROR, (error) => {
        console.warn("MAS interstitial failed to load.", error);
        subscriptions.forEach((subscription) => subscription.remove());
        interstitialInFlight = false;
      }),
    ];
    ad.load();
  }).catch((error) => {
    console.warn("MAS interstitial initialization failed.", error);
    interstitialInFlight = false;
  });
}

export function MasBannerAd() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let active = true;
    void initializeMasAds().then((allowed) => { if (active) setReady(allowed); });
    return () => { active = false; };
  }, []);
  if (!ready) return null;
  return (
    <View style={styles.bannerWrap} accessibilityLabel="Advertisement">
      <Text style={styles.adLabel}>Ad</Text>
      <BannerAd
        unitId={BANNER_UNIT_ID}
        size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER}
        onAdFailedToLoad={(error) => console.warn("MAS banner failed to load.", error)}
      />
    </View>
  );
}

export function MasNativeAd({ compact = false, overlay = false }: { compact?: boolean; overlay?: boolean }) {
  const [nativeAd, setNativeAd] = useState<NativeAd | null>(null);
  useEffect(() => {
    let active = true;
    let loadedAd: NativeAd | null = null;
    void initializeMasAds().then(async (allowed) => {
      if (!allowed || !active) return;
      try {
        loadedAd = await NativeAd.createForAdRequest(NATIVE_UNIT_ID);
        if (active) setNativeAd(loadedAd);
        else loadedAd.destroy();
      } catch (error) {
        console.warn("MAS native sponsored ad failed to load.", error);
      }
    });
    return () => {
      active = false;
      loadedAd?.destroy();
    };
  }, []);
  if (!nativeAd) return null;
  return (
    <NativeAdView nativeAd={nativeAd} style={[styles.nativeCard, compact && styles.nativeCompact, overlay && styles.nativeOverlay]}>
      <View style={styles.nativeHeader}>
        {nativeAd.icon?.url ? (
          <NativeAsset assetType={NativeAssetType.ICON}>
            <Image source={{ uri: nativeAd.icon.url }} style={styles.nativeIcon} />
          </NativeAsset>
        ) : null}
        <View style={styles.nativeTitleBlock}>
          <NativeAsset assetType={NativeAssetType.HEADLINE}>
            <Text numberOfLines={2} style={styles.nativeHeadline}>{nativeAd.headline}</Text>
          </NativeAsset>
          {nativeAd.advertiser ? (
            <NativeAsset assetType={NativeAssetType.ADVERTISER}>
              <Text style={styles.nativeAdvertiser}>{nativeAd.advertiser}</Text>
            </NativeAsset>
          ) : null}
        </View>
        <Text style={styles.sponsored}>Sponsored</Text>
      </View>
      {nativeAd.mediaContent && !compact ? <NativeMediaView style={styles.nativeMedia} /> : null}
      {nativeAd.body ? (
        <NativeAsset assetType={NativeAssetType.BODY}>
          <Text numberOfLines={compact ? 2 : 3} style={styles.nativeBody}>{nativeAd.body}</Text>
        </NativeAsset>
      ) : null}
      {nativeAd.callToAction ? (
        <NativeAsset assetType={NativeAssetType.CALL_TO_ACTION}>
          <Text style={styles.nativeCta}>{nativeAd.callToAction}</Text>
        </NativeAsset>
      ) : null}
    </NativeAdView>
  );
}

const styles = StyleSheet.create({
  bannerWrap: { alignItems: "center", justifyContent: "center", paddingTop: 8, paddingBottom: 6, backgroundColor: "#FFFFFF", borderTopWidth: 1, borderTopColor: "#E8EAED" },
  adLabel: { color: "#5F6368", fontSize: 9, fontWeight: "700", alignSelf: "flex-start", paddingHorizontal: 12, paddingBottom: 2 },
  nativeCard: { marginVertical: 12, marginHorizontal: 12, padding: 12, borderWidth: 1, borderColor: "#DADCE0", borderRadius: 14, backgroundColor: "#FFFFFF", overflow: "hidden" },
  nativeCompact: { marginHorizontal: 0, marginVertical: 0, padding: 8 },
  nativeOverlay: { position: "absolute", left: 10, right: 10, bottom: 88, zIndex: 8, elevation: 8, backgroundColor: "rgba(255,255,255,0.97)" },
  nativeHeader: { flexDirection: "row", alignItems: "center", gap: 10 },
  nativeIcon: { width: 44, height: 44, borderRadius: 10, backgroundColor: "#F1F3F4" },
  nativeTitleBlock: { flex: 1, minWidth: 0 },
  nativeHeadline: { color: "#202124", fontSize: 14, fontWeight: "700" },
  nativeAdvertiser: { color: "#5F6368", fontSize: 11, marginTop: 3 },
  sponsored: { color: "#5F6368", fontSize: 10, fontWeight: "700" },
  nativeMedia: { width: "100%", minHeight: 150, marginTop: 10, borderRadius: 10, backgroundColor: "#F1F3F4" },
  nativeBody: { color: "#444746", fontSize: 12, lineHeight: 18, marginTop: 9 },
  nativeCta: { alignSelf: "flex-start", color: "#FFFFFF", backgroundColor: "#0B57D0", overflow: "hidden", borderRadius: 999, paddingHorizontal: 16, paddingVertical: 9, marginTop: 10, fontSize: 12, fontWeight: "700" },
});
