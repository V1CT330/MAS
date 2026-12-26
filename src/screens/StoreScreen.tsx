import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import {
  ActivityIndicator,
  BackHandler,
  ToastAndroid,
  Image,
  Linking,
  type ImageStyle,
  type StyleProp,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

import { CATEGORIES, matchesListingFilters, matchesSearch, rankListings, topByNumber, type Listing } from "../shared/mas-core";
import NativeStoreListingDetailScreen from "./NativeStoreListingDetailScreen";
import NativeDeveloperProfileScreen from "./NativeDeveloperProfileScreen";
import { isSupabaseConfigured, supabase } from "../lib/supabase";

const ACCENT = "#1A73E8";

async function resolveStoreImageUrl(value: string | null | undefined): Promise<string | null> {
  const raw = value?.trim();
  if (!raw) return null;
  if (/^https?:\/\//i.test(raw)) return raw;
  const objectPath = raw.replace(/^\/+/, "").replace(/^app-assets\//i, "");
  const { data, error } = await supabase.storage.from("app-assets").createSignedUrl(objectPath, 24 * 60 * 60);
  if (error || !data?.signedUrl) {
    console.warn("MAS listing image could not be resolved.", { value: raw, error });
    return null;
  }
  return data.signedUrl;
}

/** Resolve private screenshot objects in one request; public image URLs pass through unchanged. */
async function resolveStoreImageUrls(values: Array<string | null | undefined>): Promise<Array<string | null>> {
  const normalized = values.map((value) => value?.trim() ?? "");
  const storagePaths = Array.from(new Set(normalized
    .filter((value) => value && !/^https?:\/\//i.test(value))
    .map((value) => value.replace(/^\/+/, "").replace(/^app-assets\//i, ""))));
  const signedByPath = new Map<string, string>();
  // Supabase Storage accepts batches; chunking avoids oversized requests on large catalogues.
  for (let offset = 0; offset < storagePaths.length; offset += 100) {
    const batch = storagePaths.slice(offset, offset + 100);
    const { data, error } = await supabase.storage.from("app-assets").createSignedUrls(batch, 24 * 60 * 60);
    if (error) {
      console.warn("MAS listing screenshots could not be resolved.", error);
      continue;
    }
    for (const item of data ?? []) {
      if (item.path && item.signedUrl) signedByPath.set(item.path, item.signedUrl);
    }
  }
  return normalized.map((value) => {
    if (!value) return null;
    if (/^https?:\/\//i.test(value)) return value;
    const objectPath = value.replace(/^\/+/, "").replace(/^app-assets\//i, "");
    return signedByPath.get(objectPath) ?? null;
  });
}

export type StoreListing = Listing & {
  developer?: { developer_name?: string | null; display_name?: string | null } | null;
  iconDisplayUrl?: string | null;
  screenshotDisplayUrls?: Array<string | null>;
  video_url?: string | null;
  promo_images?: string[];
  tags?: string[];
  age_rating?: string | null;
  contains_ads?: boolean | null;
  has_in_app_purchases?: boolean | null;
  permissions?: string[] | null;
  data_safety_shared?: string[] | null;
  data_safety_collected?: string[] | null;
  data_safety_encrypted_in_transit?: boolean | null;
  data_safety_deletion_available?: boolean | null;
  data_safety_deletion_url?: string | null;
  data_safety_updated_at?: string | null;
  privacy_policy_url?: string | null;
  support_email?: string | null;
  support_address?: string | null;
};

function PreviewImage({ uri, style, resizeMode = "cover" }: { uri: string; style: StyleProp<ImageStyle>; resizeMode?: "cover" | "contain" }) {
  const [loaded, setLoaded] = useState(false);
  useEffect(() => { setLoaded(false); }, [uri]);
  return <Image source={{ uri }} resizeMode={resizeMode} onLoad={() => setLoaded(true)} style={[style, { opacity: loaded ? 1 : 0 }]} />;
}
type SponsoredCreative = {
  id: string;
  headline: string;
  body: string | null;
  image_url: string | null;
  destination_url: string;
  placements: string[];
  creative_type: "app_listing" | "website_banner" | "custom";
  listing_slug: string | null;
  listing_name: string | null;
  listing_icon_url: string | null;
  listing_banner_url: string | null;
  listing_kind: string | null;
  listing_status: string | null;
  imageDisplayUrl: string | null;
};
type StoreKind = "all" | "app" | "website";
type StoreShelf = { title: string; subtitle: string; items: StoreListing[] };
type StoreNavigationState = { selected: StoreListing | null; activeShelf: StoreShelf | null; developerProfileId: string | null };

export default function StoreScreen({ search, onSearchChange, onRequireAuth, initialListingSlug, onListingOpened, onListingClosed, onDetailPageChange }: { search: string; onSearchChange: (value: string) => void; onRequireAuth: () => void; initialListingSlug: string | null; onListingOpened: () => void; onListingClosed?: () => void; onDetailPageChange?: (active: boolean) => void; onOpenDeveloperProfile?: (developerId: string) => void }) {
  const [listings, setListings] = useState<StoreListing[]>([]);
  const [kind, setKind] = useState<StoreKind>("all");
  const [category, setCategory] = useState("All");
  const [selected, setSelected] = useState<StoreListing | null>(null);
  const [activeShelf, setActiveShelf] = useState<StoreShelf | null>(null);
  const [developerProfileId, setDeveloperProfileId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [sponsoredAds, setSponsoredAds] = useState<SponsoredCreative[]>([]);
  const [adsLoading, setAdsLoading] = useState(true);

  const loadGeneration = useRef(0);
  const trackedSponsoredImpressions = useRef(new Set<string>());
  const navigationHistory = useRef<StoreNavigationState[]>([]);
  const lastRootBackPress = useRef(0);

  const navigateTo = useCallback((next: StoreNavigationState) => {
    navigationHistory.current.push({ selected, activeShelf, developerProfileId });
    setSelected(next.selected);
    setActiveShelf(next.activeShelf);
    setDeveloperProfileId(next.developerProfileId);
  }, [selected, activeShelf, developerProfileId]);

  const openListing = useCallback((listing: StoreListing) => {
    navigateTo({ selected: listing, activeShelf: null, developerProfileId: null });
    onListingOpened();
  }, [navigateTo, onListingOpened]);

  const openDeveloperProfile = useCallback((developerId: string) => {
    navigateTo({ selected: null, activeShelf: null, developerProfileId: developerId });
  }, [navigateTo]);

  const openShelf = useCallback((shelf: StoreShelf) => {
    navigateTo({ selected: null, activeShelf: shelf, developerProfileId: null });
  }, [navigateTo]);

  const goBack = useCallback((): boolean => {
    const previous = navigationHistory.current.pop();
    if (previous) {
      lastRootBackPress.current = 0;
      setSelected(previous.selected);
      setActiveShelf(previous.activeShelf);
      setDeveloperProfileId(previous.developerProfileId);
      if (!previous.selected && !previous.developerProfileId) onListingClosed?.();
      return true;
    }
    if (developerProfileId) {
      lastRootBackPress.current = 0;
      setDeveloperProfileId(null);
      if (!selected) onListingClosed?.();
      return true;
    }
    if (selected) {
      lastRootBackPress.current = 0;
      setSelected(null);
      onListingClosed?.();
      return true;
    }
    if (activeShelf) {
      lastRootBackPress.current = 0;
      setActiveShelf(null);
      return true;
    }
    if (search.trim()) {
      lastRootBackPress.current = 0;
      onSearchChange("");
      return true;
    }
    if (category !== "All") {
      lastRootBackPress.current = 0;
      setCategory("All");
      return true;
    }
    if (kind !== "all") {
      lastRootBackPress.current = 0;
      setKind("all");
      return true;
    }
    const now = Date.now();
    if (now - lastRootBackPress.current < 2000) {
      BackHandler.exitApp();
    } else {
      lastRootBackPress.current = now;
      ToastAndroid.show("Press back again to exit", ToastAndroid.SHORT);
    }
    return true;
  }, [activeShelf, category, developerProfileId, kind, onListingClosed, onSearchChange, search, selected]);
  const loadListings = useCallback(async () => {
    const requestId = ++loadGeneration.current;
    setLoading(true);
    setNotice("");
    try {
      if (!isSupabaseConfigured) {
        setListings([]);
        setNotice("MAS catalogue is unavailable until the app is configured with the public Supabase client.");
        return;
      }
      const [listingResult, profileResult] = await Promise.all([
        supabase.from("listings").select("id,developer_id,slug,name,tagline,description,category,kind,icon_url,screenshots,website_url,price_mwk,status,downloads,rating_avg,rating_count,created_at,updated_at,video_url,promo_images,tags,age_rating,contains_ads,has_in_app_purchases,permissions,data_safety_shared,data_safety_collected,data_safety_encrypted_in_transit,data_safety_deletion_available,data_safety_deletion_url,data_safety_updated_at,privacy_policy_url,support_email,support_address").eq("status", "published").order("created_at", { ascending: false }),
        supabase.from("public_profiles").select("id,developer_name,display_name"),
      ]);
      if (requestId !== loadGeneration.current) return;
      if (listingResult.error || profileResult.error) {
        setNotice(listingResult.error?.message ?? profileResult.error?.message ?? "Could not load the MAS catalogue.");
        return;
      }
      const profiles = new Map((profileResult.data ?? []).map((profile) => [profile.id, profile]));
      const rows = await Promise.all((listingResult.data ?? []).map(async (row) => {
        const [iconDisplayUrl, screenshotDisplayUrls] = await Promise.all([
          resolveStoreImageUrl(row.icon_url),
          resolveStoreImageUrls((row.screenshots ?? []) as string[]),
        ]);
        return { ...(row as unknown as Listing), developer: profiles.get(row.developer_id) ?? null, iconDisplayUrl, screenshotDisplayUrls };
      }));
      if (requestId !== loadGeneration.current) return;
      setListings(rows);
    } catch (error) {
      if (requestId !== loadGeneration.current) return;
      setNotice(error instanceof Error ? error.message : "Could not load the MAS catalogue. Check your connection and try again.");
    } finally {
      if (requestId === loadGeneration.current) setLoading(false);
    }
  }, []);
  useEffect(() => { void loadListings(); return () => { loadGeneration.current += 1; }; }, [loadListings]);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    const channel = supabase.channel("mas-native-store-catalogue")
      .on("postgres_changes", { event: "*", schema: "public", table: "listings" }, () => { void loadListings(); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [loadListings]);

  useEffect(() => {
    onDetailPageChange?.(Boolean(selected || developerProfileId));
  }, [selected, developerProfileId, onDetailPageChange]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", goBack);
    return () => subscription.remove();
  }, [goBack]);

  useEffect(() => {
    if (!initialListingSlug || loading) return;
    const listing = listings.find((item) => item.slug === initialListingSlug);
    if (listing) openListing(listing);
    else setNotice("This listing is not currently available in the native catalogue.");
  }, [initialListingSlug, loading, listings, openListing]);

  useEffect(() => {
    let active = true;
    const loadSponsoredAds = async () => {
      try {
        if (!isSupabaseConfigured) return;
        const adsDb = supabase as any;
        const columns = "id,headline,body,image_url,destination_url,placements,creative_type,listing_slug,listing_name,listing_icon_url,listing_banner_url,listing_kind,listing_status";
        const [apps, websites] = await Promise.all([
          adsDb.from("active_ad_creatives").select(columns).eq("creative_type", "app_listing").contains("placements", ["store"]).limit(4),
          adsDb.from("active_ad_creatives").select(columns).eq("creative_type", "website_banner").contains("placements", ["store"]).limit(4),
        ]);
        if (!active) return;
        if (apps.error || websites.error) {
          console.warn("MAS sponsored store placements could not be loaded.", apps.error ?? websites.error);
          return;
        }
        const creatives = [...(apps.data ?? []), ...(websites.data ?? [])] as Array<Omit<SponsoredCreative, "imageDisplayUrl">>;
        const resolved = await Promise.all(creatives.map(async (ad) => {
          const rawImage = ad.creative_type === "app_listing"
            ? ad.listing_icon_url
            : ad.image_url || ad.listing_banner_url || ad.listing_icon_url;
          const imageDisplayUrl = await resolveStoreImageUrl(rawImage);
          return { ...ad, imageDisplayUrl };
        }));
        if (active) setSponsoredAds(resolved.filter((ad) => ad.creative_type === "app_listing" || ad.creative_type === "website_banner"));
      } catch (error) {
        console.warn("MAS sponsored store placements could not be loaded.", error);
      } finally {
        if (active) setAdsLoading(false);
      }
    };
    void loadSponsoredAds();
    return () => { active = false; };
  }, []);

  const filtered = useMemo(() => rankListings(
    listings.filter((item) =>
      matchesSearch([item.name, item.tagline, item.description, item.category, item.kind, item.developer?.developer_name, item.developer?.display_name], search)
      && matchesListingFilters(item, { kind, category }),
    ),
    { query: search, limit: 200 },
  ), [listings, search, kind, category]);

  const isBrowsing = !search.trim() && kind === "all" && category === "All";
  const sponsoredApps = useMemo(() => sponsoredAds.filter((ad) => ad.creative_type === "app_listing" && ad.listing_kind === "app"), [sponsoredAds]);
  const sponsoredWebsites = useMemo(() => sponsoredAds.filter((ad) => ad.creative_type === "website_banner" && (!ad.listing_kind || ad.listing_kind === "website")), [sponsoredAds]);
  const showSponsoredApps = !search.trim() && kind !== "website";
  const showSponsoredWebsites = !search.trim() && kind !== "app";
  const visibleSponsoredIds = sponsoredAds
    .filter((ad) => ad.creative_type === "app_listing" ? showSponsoredApps : showSponsoredWebsites)
    .map((ad) => ad.id)
    .join(",");
  const hasVisibleSponsored = (showSponsoredApps && sponsoredApps.length > 0) || (showSponsoredWebsites && sponsoredWebsites.length > 0);
  useEffect(() => {
    if (!visibleSponsoredIds) return;
    let active = true;
    void (async () => {
      try {
        const { data } = await supabase.auth.getUser();
        if (!active || !data.user) return;
        for (const campaignId of visibleSponsoredIds.split(",").filter(Boolean)) {
          if (trackedSponsoredImpressions.current.has(campaignId)) continue;
          trackedSponsoredImpressions.current.add(campaignId);
          try {
            const { error } = await (supabase as any).from("ad_events").insert({ campaign_id: campaignId, event_type: "impression", viewer_id: data.user.id });
            if (error && error.code !== "23505") trackedSponsoredImpressions.current.delete(campaignId);
          } catch {
            trackedSponsoredImpressions.current.delete(campaignId);
          }
        }
      } catch {
        // Ad telemetry must never block the catalogue.
      }
    })();
    return () => { active = false; };
  }, [visibleSponsoredIds]);
  const recommended = useMemo(() => rankListings(listings, { limit: 200, maxPerCategory: 2 }), [listings]);
  const topCharts = useMemo(() => topByNumber(listings, (item) => item.downloads, 200), [listings]);
  const topRated = useMemo(() => topByNumber(listings, (item) => Number(item.rating_avg ?? 0) * Number(item.rating_count ?? 0), 200), [listings]);

  const runInstall = async (item: StoreListing) => {
    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError || !userData.user) {
      setNotice("Sign in to your MAS account to continue.");
      onRequireAuth();
      return;
    }
    if (item.kind === "website") {
      if (!item.website_url || !/^https:\/\//.test(item.website_url)) throw new Error("This website does not have a valid secure address.");
      await Linking.openURL(item.website_url);
    } else {
      const { data: versions, error } = await supabase.from("listing_versions").select("id,version,file_url").eq("listing_id", item.id).in("status", ["released", "published"]).order("created_at", { ascending: false }).limit(1);
      if (error) throw error;
      const version = versions?.[0];
      if (!version?.file_url) throw new Error("There is no approved download package for this listing yet.");
      const { data: signed, error: signedError } = await supabase.storage.from("app-assets").createSignedUrl(version.file_url, 3600, { download: `${item.slug}-${version.version}.${item.kind === "app" ? "apk" : "zip"}` });
      if (signedError || !signed?.signedUrl) throw new Error("Could not prepare the secure download. Please try again.");
      await Linking.openURL(signed.signedUrl);
    }
    const { error: installError } = await supabase.rpc("register_install", { _listing_id: item.id, _device: "Android" });
    setNotice(installError
      ? item.kind === "website" ? "Website opened, but MAS could not record the visit." : "Download opened, but MAS could not record the download activity."
      : item.kind === "website" ? "Website opened and visit recorded." : `${item.kind === "ai_agent" ? "AI agent" : item.kind === "extension" ? "Browser extension" : "App"} package download opened.`);
  };

  const toggleSaved = async (item: StoreListing) => {
    const { data: auth, error: authError } = await supabase.auth.getUser();
    if (authError || !auth.user) throw new Error("Sign in to save products to your library.");
    const { data: existing, error: lookupError } = await supabase.from("wishlist").select("id").eq("user_id", auth.user.id).eq("listing_id", item.id).maybeSingle();
    if (lookupError) throw lookupError;
    const result = existing
      ? await supabase.from("wishlist").delete().eq("id", existing.id)
      : await supabase.from("wishlist").insert({ user_id: auth.user.id, listing_id: item.id });
    if (result.error) throw result.error;
    setNotice(existing ? "Removed from your saved library." : "Saved to your library.");
  };

  const perform = async (action: () => Promise<void>) => {
    setBusy(true);
    setNotice("");
    try { await action(); }
    catch (error) { setNotice(error instanceof Error ? error.message : "That action could not be completed."); }
    finally { setBusy(false); }
  };

  const recordSponsoredClick = async (campaignId: string) => {
    try {
      const { data } = await supabase.auth.getUser();
      if (!data.user) return;
      const { error } = await (supabase as any).from("ad_events").insert({ campaign_id: campaignId, event_type: "click", viewer_id: data.user.id });
      if (error) console.warn("MAS sponsored click could not be recorded.", error);
    } catch (error) {
      console.warn("MAS sponsored click could not be recorded.", error);
    }
  };

  const openSponsored = async (ad: SponsoredCreative) => {
    if (ad.creative_type === "app_listing") {
      if (ad.listing_status !== "published" || !ad.listing_slug) return;
      void recordSponsoredClick(ad.id);
      const listing = listings.find((item) => item.slug === ad.listing_slug);
      if (listing) openListing(listing);
      else setNotice("This sponsored listing is not currently available in the native catalogue.");
      return;
    }
    try {
      const destination = new URL(ad.destination_url);
      if (destination.protocol !== "https:") throw new Error("This sponsored website does not have a secure HTTPS address.");
      void recordSponsoredClick(ad.id);
      await Linking.openURL(destination.toString());
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not open this sponsored website.");
    }
  };

  const kinds: { value: StoreKind; label: string }[] = [
    { value: "all", label: "For you" },
    { value: "app", label: "Apps" },
    { value: "website", label: "Websites" },
  ];

  return developerProfileId ? <NativeDeveloperProfileScreen developerId={developerProfileId} onOpenListing={openListing} onBack={goBack} /> : selected ? <NativeStoreListingDetailScreen listing={selected} onBack={goBack} onRequireAuth={onRequireAuth} onOpenDeveloperProfile={openDeveloperProfile} similarListings={listings} onOpenSimilar={openListing} /> : activeShelf ? (
    <View style={styles.root}>
      <View style={styles.shelfPageHeader}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Back to store" onPress={goBack} style={styles.shelfPageBack}><Ionicons name="arrow-back" size={22} color="#202124" /></TouchableOpacity>
        <Text numberOfLines={1} style={styles.shelfPageTitle}>{activeShelf.title}</Text>
      </View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.shelfPageContent}>
        <Text style={styles.shelfPageSubtitle}>{activeShelf.subtitle}</Text>
        {activeShelf.items.map((item) => <TouchableOpacity key={item.id} accessibilityRole="button" onPress={() => openListing(item)} style={styles.shelfPageItem}>
          {item.iconDisplayUrl ? <PreviewImage uri={item.iconDisplayUrl} style={styles.shelfPageIcon} /> : <View style={[styles.shelfPageIcon, styles.iconFallback]}><Text style={styles.iconLetter}>{item.name.slice(0, 1).toUpperCase()}</Text></View>}
          <View style={styles.shelfPageCopy}>
            <Text numberOfLines={2} style={styles.shelfPageName}>{item.name}</Text>
            {Number(item.rating_count ?? 0) > 0 ? <View style={styles.ratingLine}><Text style={styles.shelfPageMeta}>{Number(item.rating_avg ?? 0).toFixed(1)}</Text><Ionicons name="star" size={13} color="#1A73E8" /></View> : <Text style={styles.shelfPageMeta}>New</Text>}
            <Text style={styles.shelfPageMeta}>{item.kind === "website" ? "Website" : item.kind === "ai_agent" ? "AI agent" : item.kind === "extension" ? "Extension" : "App"}</Text>
          </View>
          <Ionicons name="chevron-forward" size={19} color="#5F6368" />
        </TouchableOpacity>)}
      </ScrollView>
    </View>
  ) : (
    <View style={styles.root}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.kindTabs}>
          {kinds.map((item) => <TouchableOpacity key={item.value} accessibilityRole="tab" accessibilityState={{ selected: kind === item.value }} onPress={() => setKind(item.value)} style={[styles.kindTab, kind === item.value && styles.kindTabActive]}><Text style={[styles.kindTabText, kind === item.value && styles.kindTabTextActive]}>{item.label}</Text></TouchableOpacity>)}
        </View>
        <ScrollView showsVerticalScrollIndicator={false} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
          {["All", ...CATEGORIES].map((item) => <TouchableOpacity key={item} onPress={() => setCategory(item)} style={[styles.chip, category === item && styles.chipActive]}><Text style={[styles.chipText, category === item && styles.chipTextActive]}>{item}</Text></TouchableOpacity>)}
        </ScrollView>
        {loading ? <ActivityIndicator style={styles.loading} color={ACCENT} /> : null}
        {!loading && showSponsoredApps && sponsoredApps.length > 0 ? <View style={styles.sponsoredSection}>
          <Text style={styles.sponsoredHeading}>Sponsored apps</Text>
          {sponsoredApps.map((ad) => {
            const canOpen = ad.listing_status === "published" && Boolean(ad.listing_slug);
            const content = <View style={styles.sponsoredAppRow}>
              {ad.imageDisplayUrl ? <Image source={{ uri: ad.imageDisplayUrl }} style={styles.sponsoredAppIcon} /> : <View style={styles.sponsoredIconFallback}><Text style={styles.iconLetter}>{(ad.listing_name || ad.headline).slice(0, 1).toUpperCase()}</Text></View>}
              <View style={styles.sponsoredCopy}>
                <Text numberOfLines={1} style={styles.sponsoredTitle}>{ad.listing_name || ad.headline}</Text>
                {ad.body ? <Text numberOfLines={2} style={styles.sponsoredBody}>{ad.body}</Text> : null}
                <View style={styles.sponsoredMetaRow}><Text style={styles.sponsoredMeta}>Sponsored</Text>{!canOpen ? <Text style={styles.sponsoredComingSoon}>Coming soon</Text> : null}</View>
              </View>
            </View>;
            return canOpen
              ? <TouchableOpacity key={ad.id} accessibilityRole="button" onPress={() => void openSponsored(ad)}>{content}</TouchableOpacity>
              : <View key={ad.id}>{content}</View>;
          })}
        </View> : null}
        {!loading && showSponsoredWebsites && sponsoredWebsites.length > 0 ? <View style={styles.sponsoredSection}>
          {sponsoredWebsites.map((ad) => <TouchableOpacity key={ad.id} accessibilityRole="button" onPress={() => void openSponsored(ad)} style={styles.sponsoredWebsite}>
            {ad.imageDisplayUrl ? <Image source={{ uri: ad.imageDisplayUrl }} style={styles.sponsoredBanner} resizeMode="cover" /> : null}
            <View style={styles.sponsoredWebsiteCopy}>
              <Text numberOfLines={1} style={styles.sponsoredTitle}>{ad.listing_name || ad.headline}</Text>
              {ad.body ? <Text numberOfLines={2} style={styles.sponsoredBody}>{ad.body}</Text> : null}
              <Text style={styles.sponsoredMeta}>Sponsored website</Text>
            </View>
          </TouchableOpacity>)}
        </View> : null}
        {!loading && !filtered.length && !hasVisibleSponsored && !adsLoading ? <View style={styles.empty}><Text style={styles.title}>{notice ? "Store unavailable" : search || kind !== "all" || category !== "All" ? "No matching products" : "Nothing here yet"}</Text><Text style={styles.body}>{notice || (search || kind !== "all" || category !== "All" ? "Try a different search or filter." : "New listings from Malawian developers will appear here.")}</Text>{notice ? <TouchableOpacity style={styles.secondaryButton} onPress={() => void loadListings()}><Text style={styles.secondaryText}>Try again</Text></TouchableOpacity> : null}</View> : null}
        {isBrowsing && !loading && filtered.length > 0 ? <>
          <DiscoveryShelf title="Recommended for you" subtitle="Fresh from Malawian developers" items={recommended} onSelect={openListing} onOpenShelf={() => openShelf({ title: "Recommended for you", subtitle: "Fresh from Malawian developers", items: recommended })} />
          <DiscoveryShelf title="Top charts" subtitle="Most popular this week" items={topCharts} onSelect={openListing} onOpenShelf={() => openShelf({ title: "Top charts", subtitle: "Most popular this week", items: topCharts })} />
          <DiscoveryShelf title="Top rated" subtitle="Loved by reviewers" items={topRated} onSelect={openListing} onOpenShelf={() => openShelf({ title: "Top rated", subtitle: "Listings with the strongest ratings", items: topRated })} />
        </> : null}
        {!loading && filtered.length > 0 ? <Text style={styles.listHeading}>{isBrowsing ? "All listings" : `${filtered.length} result${filtered.length === 1 ? "" : "s"}`}</Text> : null}
        {filtered.map((item) => <TouchableOpacity key={item.id} accessibilityRole="button" onPress={() => openListing(item)} style={styles.card}>
          {item.iconDisplayUrl ? <PreviewImage uri={item.iconDisplayUrl} style={styles.icon} /> : <View style={[styles.icon, styles.iconFallback]}><Text style={styles.iconLetter}>{item.name.slice(0, 1).toUpperCase()}</Text></View>}
          <View style={styles.cardText}>
            <Text numberOfLines={1} ellipsizeMode="tail" style={styles.appTitle}>{item.name}</Text>
            <Text numberOfLines={1} ellipsizeMode="tail" style={styles.tagline}>{item.tagline || item.description || "Discover this MAS listing"}</Text>
            <Text numberOfLines={1} ellipsizeMode="tail" style={styles.meta}>
              {Number(item.rating_count ?? 0) > 0 ? <><Text style={styles.ratingMeta}>{Number(item.rating_avg ?? 0).toFixed(1)} ★</Text>{" · "}</> : null}
              {item.kind === "website" ? "Website" : item.kind === "ai_agent" ? "AI agent" : item.kind === "extension" ? "Browser extension" : "App"} · {item.category} · {Number(item.downloads ?? 0).toLocaleString()} {item.kind === "website" ? "visits" : "installs"}
            </Text>
          </View>
        </TouchableOpacity>)}
        {notice && filtered.length ? <Text accessibilityRole="alert" style={styles.notice}>{notice}</Text> : null}
      </ScrollView>
    </View>
  );
}

function DiscoveryShelf({ title, subtitle, items, onSelect, onOpenShelf }: { title: string; subtitle: string; items: StoreListing[]; onSelect: (item: StoreListing) => void; onOpenShelf: () => void }) {
  if (!items.length) return null;
  return <View style={styles.shelf}>
    <View style={styles.shelfHeadingRow}>
      <View style={styles.shelfHeadingCopy}><Text style={styles.shelfTitle}>{title}</Text><Text style={styles.shelfSubtitle}>{subtitle}</Text></View>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={`See all ${title}`} onPress={onOpenShelf} style={styles.shelfArrow}><Ionicons name="chevron-forward" size={22} color="#5F6368" /></TouchableOpacity>
    </View>
    <ScrollView showsVerticalScrollIndicator={false} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.shelfRow}>
      {items.map((item) => <TouchableOpacity key={item.id} accessibilityRole="button" onPress={() => onSelect(item)} style={styles.shelfTile}>
        {item.iconDisplayUrl ? <PreviewImage uri={item.iconDisplayUrl} style={styles.shelfIcon} /> : <View style={[styles.shelfIcon, styles.iconFallback]}><Text style={styles.iconLetter}>{item.name.slice(0, 1).toUpperCase()}</Text></View>}
        <Text numberOfLines={2} style={styles.shelfName}>{item.name}</Text>
        {Number(item.rating_count ?? 0) > 0 ? <View style={styles.ratingLine}><Text style={styles.shelfMeta}>{Number(item.rating_avg ?? 0).toFixed(1)}</Text><Ionicons name="star" size={12} color="#3B82F6" /></View> : <Text style={styles.shelfMeta}>New</Text>}
      </TouchableOpacity>)}
    </ScrollView>
  </View>;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#FFFFFF" }, sponsoredSection: { marginTop: 14, marginBottom: 6 }, sponsoredHeading: { color: "#5F6368", fontSize: 12, fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 3 }, sponsoredAppRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: "#DADCE0" }, sponsoredAppIcon: { width: 56, height: 56, borderRadius: 14, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#DADCE0" }, sponsoredIconFallback: { width: 56, height: 56, borderRadius: 14, backgroundColor: "#EFF4FA", alignItems: "center", justifyContent: "center" }, sponsoredCopy: { flex: 1, minWidth: 0 }, sponsoredTitle: { color: "#202124", fontSize: 14, fontWeight: "700" }, sponsoredBody: { color: "#5F6368", fontSize: 12, lineHeight: 17, marginTop: 3 }, sponsoredMetaRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 5 }, sponsoredMeta: { color: "#5F6368", fontSize: 10, fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.35 }, sponsoredComingSoon: { color: ACCENT, fontSize: 10, fontWeight: "700" }, sponsoredWebsite: { borderBottomWidth: 1, borderBottomColor: "#DADCE0", paddingBottom: 10, marginBottom: 10 }, sponsoredBanner: { width: "100%", height: 136, backgroundColor: "#EFF4FA" }, sponsoredWebsiteCopy: { paddingTop: 9 }, shelf: { marginTop: 18 }, shelfHeadingRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" }, shelfHeadingCopy: { flex: 1, minWidth: 0 }, shelfArrow: { width: 36, height: 36, alignItems: "center", justifyContent: "center" }, shelfTitle: { color: "#202124", fontSize: 17, fontWeight: "800" }, shelfSubtitle: { color: "#5F6368", fontSize: 11, marginTop: 3 }, shelfRow: { gap: 12, paddingVertical: 14, paddingHorizontal: 2 }, shelfTile: { width: 124, padding: 0, backgroundColor: "transparent", alignItems: "flex-start", justifyContent: "flex-start" }, shelfIcon: { width: 96, height: 96, borderRadius: 20, backgroundColor: "#FFFFFF", alignSelf: "flex-start", borderWidth: 1, borderColor: "#E8EAED", shadowColor: "#0F2742", shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.13, shadowRadius: 5, elevation: 3 }, shelfName: { color: "#202124", fontSize: 13, fontWeight: "700", marginTop: 8, textAlign: "left", alignSelf: "stretch", width: "100%" }, shelfMeta: { color: "#5F6368", fontSize: 11, marginTop: 3 }, ratingLine: { flexDirection: "row", alignItems: "center", gap: 3, marginTop: 3 }, shelfPageHeader: { minHeight: 54, flexDirection: "row", alignItems: "center", paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: "#DADCE0" }, shelfPageBack: { width: 40, height: 44, alignItems: "center", justifyContent: "center" }, shelfPageTitle: { flex: 1, fontSize: 18, fontWeight: "800", color: "#202124" }, shelfPageContent: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 36 }, shelfPageSubtitle: { fontSize: 13, color: "#5F6368", marginBottom: 12 }, shelfPageItem: { minHeight: 88, flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 10 }, shelfPageIcon: { width: 64, height: 64, borderRadius: 16, backgroundColor: "#FFFFFF", shadowColor: "#0F2742", shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.13, shadowRadius: 5, elevation: 3 }, shelfPageCopy: { flex: 1, minWidth: 0 }, shelfPageName: { color: "#202124", fontSize: 14, fontWeight: "700" }, shelfPageMeta: { color: "#5F6368", fontSize: 12, marginTop: 3 }, content: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 36, backgroundColor: "#FFFFFF" }, heading: { color: "#202124", fontSize: 28, lineHeight: 36, fontWeight: "700" }, subheading: { color: "#5F6368", fontSize: 14, lineHeight: 19, marginTop: 5, marginBottom: 14 }, listHeading: { color: "#111827", fontSize: 17, fontWeight: "600", letterSpacing: -0.17, marginTop: 20, marginBottom: 8 }, kindTabs: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: "#DADCE0", marginHorizontal: -16, paddingHorizontal: 16, marginBottom: 8 }, kindTab: { minHeight: 44, paddingHorizontal: 12, alignItems: "center", justifyContent: "center", borderBottomWidth: 2, borderBottomColor: "transparent" }, kindTabActive: { borderBottomColor: ACCENT }, kindTabText: { color: "#5F6368", fontSize: 13, fontWeight: "600", textAlign: "center" }, kindTabTextActive: { color: "#1A73E8", fontWeight: "700" }, row: { gap: 8, paddingVertical: 5, paddingRight: 8 }, chip: { minHeight: 40, minWidth: 64, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "#DADCE0", borderRadius: 999, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: "#FFF" }, chipActive: { backgroundColor: "#E8F0FE", borderColor: "#1A73E8", borderWidth: 1 }, chipText: { color: "#5F6368", fontSize: 12, fontWeight: "600", textAlign: "center" }, chipTextActive: { color: "#1A73E8" }, loading: { marginTop: 30 }, empty: { alignItems: "center", backgroundColor: "#FFF", borderRadius: 14, padding: 22, marginTop: 12 }, title: { color: "#202124", fontSize: 16, fontWeight: "600" }, appTitle: { fontFamily: "Roboto", fontSize: 14.5, fontWeight: "400", lineHeight: 18.125, color: "#1F2937", letterSpacing: 0.145, includeFontPadding: false, margin: 0 }, body: { color: "#5F6368", fontSize: 13, lineHeight: 19, marginTop: 4 }, tagline: { fontFamily: "Roboto", color: "#6B7280", fontSize: 12.5, fontWeight: "400", lineHeight: 17, marginTop: 2, includeFontPadding: false }, card: { backgroundColor: "transparent", paddingVertical: 0, paddingHorizontal: 0, marginBottom: 16, flexDirection: "row", alignItems: "center", gap: 14, minHeight: 56 }, icon: { width: 56, height: 56, flexShrink: 0, borderRadius: 12, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E5E7EB" }, previewRow: { gap: 10, paddingTop: 12, paddingBottom: 2, paddingLeft: 2, paddingRight: 8 }, previewFrame: { width: 136, height: 168, borderRadius: 12, overflow: "hidden", borderWidth: 1, borderColor: "#DADCE0", backgroundColor: "#F8F9FA", padding: 3 }, previewImage: { width: "100%", height: "100%", borderRadius: 9, backgroundColor: "#EFF4FA" }, websitePreviewFrame: { width: 224, height: 108 }, websitePreviewImage: { borderRadius: 8 }, iconFallback: { alignItems: "center", justifyContent: "center" }, iconLetter: { color: ACCENT, fontSize: 22, fontWeight: "800" }, cardText: { flex: 1, minWidth: 0, justifyContent: "center" }, meta: { color: "#6B7280", fontFamily: "Roboto", fontSize: 11.5, fontWeight: "400", letterSpacing: 0.115, marginTop: 3, includeFontPadding: false }, ratingMeta: { color: ACCENT, fontWeight: "400" }, notice: { color: "#9A3412", backgroundColor: "#FFF7ED", padding: 11, borderRadius: 9, marginTop: 10, fontSize: 12 }, modalRoot: { flex: 1, backgroundColor: "#FFFFFF" }, modalContent: { padding: 18, paddingTop: 36, paddingBottom: 40 }, close: { alignSelf: "flex-end", width: 44, height: 44, alignItems: "center", justifyContent: "center" }, detailHeader: { flexDirection: "row", alignItems: "center", gap: 14, marginBottom: 20 }, detailIcon: { width: 76, height: 76, borderRadius: 18, backgroundColor: "#EFF4FA" }, detailSection: { backgroundColor: "#F8FAFC", borderWidth: 1, borderColor: "#DADCE0", borderRadius: 13, padding: 14, marginVertical: 10 }, sectionTitle: { color: "#202124", fontSize: 18, fontWeight: "700", marginTop: 12, marginBottom: 4 }, detailPreviewRow: { gap: 12, paddingVertical: 12, paddingRight: 8 }, screenshotFrame: { width: 210, height: 320, borderRadius: 14, borderWidth: 1, borderColor: "#DADCE0", padding: 4, backgroundColor: "#F8F9FA", overflow: "hidden" }, websiteScreenshotFrame: { width: 300, height: 190 }, screenshot: { width: "100%", height: "100%", borderRadius: 10, backgroundColor: "#EFF4FA" }, primaryButton: { marginTop: 16, minHeight: 48, borderRadius: 999, borderWidth: 1, borderColor: "#0B57D0", backgroundColor: "#0B57D0", alignItems: "center", justifyContent: "center", paddingHorizontal: 20 }, primaryText: { color: "#FFFFFF", fontSize: 14, fontWeight: "800", letterSpacing: 0.2, textAlign: "center" }, secondaryButton: { minHeight: 44, borderWidth: 1, borderColor: "#0B57D0", borderRadius: 999, backgroundColor: "#FFFFFF", justifyContent: "center", alignItems: "center", marginTop: 8 }, secondaryText: { color: ACCENT, fontSize: 13, fontWeight: "700" }, footnote: { color: "#5F6368", fontSize: 11, lineHeight: 16, marginTop: 12 },
});
