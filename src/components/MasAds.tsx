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
  nativeCard: { width: "100%", alignSelf: "stretch", marginVertical: 7, paddingTop: 8, paddingBottom: 12, backgroundColor: "#FFFFFF", borderBottomWidth: 1, borderBottomColor: "#E4E6EB", overflow: "hidden" },
  nativeCompact: { marginHorizontal: 0, marginVertical: 0, paddingTop: 8, paddingBottom: 8 },
  nativeOverlay: { position: "absolute", left: 10, right: 10, bottom: 88, zIndex: 8, elevation: 8, backgroundColor: "rgba(255,255,255,0.97)", borderRadius: 12, borderWidth: 1, borderColor: "#E4E6EB" },
  nativeHeader: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14 },
  nativeIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: "#F0F2F5" },
  nativeTitleBlock: { flex: 1, minWidth: 0 },
  nativeHeadline: { color: "#1F1F1F", fontSize: 14, fontWeight: "700" },
  nativeAdvertiser: { color: "#65676B", fontSize: 12, marginTop: 2 },
  sponsored: { color: "#5F6368", fontSize: 10, fontWeight: "700", backgroundColor: "#F0F2F5", overflow: "hidden", borderRadius: 5, paddingHorizontal: 6, paddingVertical: 3 },
  nativeMedia: { width: "100%", minHeight: 170, marginTop: 8, backgroundColor: "#F0F2F5" },
  nativeBody: { color: "#1C1E21", fontSize: 13, lineHeight: 19, marginTop: 9, paddingHorizontal: 14 },
  nativeCta: { alignSelf: "flex-start", color: "#FFFFFF", backgroundColor: "#0B57D0", overflow: "hidden", borderRadius: 8, paddingHorizontal: 15, paddingVertical: 9, marginHorizontal: 14, marginTop: 10, fontSize: 12, fontWeight: "700" },
});
