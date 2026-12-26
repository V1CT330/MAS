import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, AppState, BackHandler, ToastAndroid, Image, Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View, useWindowDimensions } from "react-native";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { isSupabaseConfigured, supabase } from "../lib/supabase";
import NativePublishingScreen from "./NativePublishingScreen";
import NativeListingDetailScreen from "./NativeListingDetailScreen";
import NativeAnalyticsScreen from "./NativeAnalyticsScreen";
import NativeVerificationScreen from "./NativeVerificationScreen";
import NativeSubscriptionScreen from "./NativeSubscriptionScreen";
import NativeDeveloperSettingsScreen from "./NativeDeveloperSettingsScreen";
import NativeQualityScreen from "./NativeQualityScreen";
import NativeReviewsScreen from "./NativeReviewsScreen";
import NotificationsScreen from "./NotificationsScreen";
import NativeResourcesScreen from "./NativeResourcesScreen";
import NativeTeamScreen from "./NativeTeamScreen";
import NativeWalletScreen from "./NativeWalletScreen";
import NativeTestingScreen from "./NativeTestingScreen";
import NativeAdvertiseScreen from "./NativeAdvertiseScreen";
import NativeSpotlightScreen from "./NativeSpotlightScreen";
import NativeSecurityScreen from "./NativeSecurityScreen";
import NativeDeveloperProfileScreen from "./NativeDeveloperProfileScreen";
import NativeDeveloperInboxScreen from "./NativeDeveloperInboxScreen";
import SocialScreen from "./SocialScreen";

type Product = { id: string; name: string; kind: string; status: string; downloads: number | null; rating_avg: number | null; rating_count: number | null; updated_at: string; tagline: string | null; description: string | null; category: string; icon_url: string | null; screenshots: string[] | null; website_url: string | null };
type Metric = { day: string; views: number; installs: number };
type Subscription = { plan: string | null; status: string | null; current_period_end: string | null } | null;
const hasProAccess = (value: Subscription) => {
  if (!value || value.plan !== "pro" || !["active", "cancelled", "trialing"].includes(value.status ?? "")) return false;
  const end = value.current_period_end ? Date.parse(value.current_period_end) : Number.NaN;
  return Number.isFinite(end) && end > Date.now();
};
const reputationTier = (score: number) => score >= 80 ? "Elite" : score >= 60 ? "Trusted" : score >= 35 ? "Rising" : "New";
const readinessScore = (product: Product) => {
  const checks = [
    product.name.trim().length >= 3,
    (product.tagline?.trim().length ?? 0) >= 20,
    (product.description?.trim().length ?? 0) >= 200,
    Boolean(product.category),
    Boolean(product.icon_url),
    (product.screenshots?.length ?? 0) >= 2,
    ...(product.kind === "website" ? [new RegExp("^https?://.+\\..+").test(product.website_url ?? "")] : []),
  ];
  return Math.round(checks.filter(Boolean).length * 100 / checks.length);
};
type ProductStatus = "all" | "published" | "pending" | "draft" | "rejected" | "archived";
type DeveloperWorkflow = "dashboard" | "publishing" | "listing" | "analytics" | "verification" | "subscription" | "settings" | "notifications" | "quality" | "reviews" | "resources" | "team" | "wallet" | "testing" | "advertise" | "spotlight" | "security" | "social" | "profile" | "inbox";

const STATUS_FILTERS: ProductStatus[] = ["all", "published", "pending", "draft", "rejected", "archived"];
const displayStatus = (value: string) => value === "published" ? "Live" : value === "pending" ? "In review" : value.charAt(0).toUpperCase() + value.slice(1);
const isIncompleteDraft = (product: Product) => {
  const website = product.kind === "website";
  return product.name.trim().length < 3
    || (product.tagline?.trim().length ?? 0) < 20
    || (product.description?.trim().length ?? 0) < 200
    || !product.category
    || !product.icon_url
    || (product.screenshots?.length ?? 0) < 2
    || (website && !/^https?:\/\/.+\..+/.test(product.website_url ?? ""));
};
const DRAWER_GROUPS = [
  {
    title: "CONSOLE",
    items: [
      { title: "Dashboard", path: "/console", icon: "grid-outline", workflow: "dashboard" },
      { title: "Wallet & earnings", path: "/console/wallet", icon: "wallet-outline", workflow: "wallet" },
      { title: "All products", path: "/console/products", icon: "apps-outline", workflow: "dashboard" },
      { title: "Publishing", path: "/upload", icon: "cloud-upload-outline", workflow: "publishing" },
      { title: "Testing", path: "/console/testing", icon: "flask-outline", workflow: "testing" },
      { title: "Quality", path: "/console/quality", icon: "checkmark-done-circle-outline", workflow: "quality" },
      { title: "Analytics", path: "/console/analytics", icon: "analytics-outline", workflow: "analytics" },
      { title: "Reviews", path: "/console/reviews", icon: "chatbubble-ellipses-outline", workflow: "reviews" },
      { title: "Advertise", path: "/advertise", icon: "megaphone-outline", workflow: "advertise" },
      { title: "Spotlight", path: "/spotlight", icon: "sparkles-outline", workflow: "spotlight" },
      { title: "Developer profile", path: "/console/store", icon: "storefront-outline", workflow: "profile" },
      { title: "Manage", path: "/console/manage", icon: "people-outline", workflow: "team" },
      { title: "Settings", path: "/console/settings", icon: "settings-outline", workflow: "settings" },
      { title: "Social", path: "/console/social", icon: "globe-outline", workflow: "social" },
      { title: "Inbox", path: "/console/messages", icon: "chatbubble-ellipses-outline", workflow: "inbox" },
      { title: "Verification", path: "/console/verification", icon: "shield-checkmark-outline", workflow: "verification" },
      { title: "Subscription", path: "/console/subscription", icon: "card-outline", workflow: "subscription" },
      { title: "Security", path: "/console/security", icon: "shield-outline", workflow: "security" },
    ],
  },
];

export default function DeveloperScreen({ onExit }: { onExit: () => void }) {
  const { width: screenWidth } = useWindowDimensions();
  // Metrics sit inside the dashboard card, which itself sits inside a padded ScrollView.
  // Subtract both horizontal padding layers before calculating card widths to prevent
  // the metric grid from overflowing the viewport on narrow Android screens.
  const dashboardWidth = Math.max(0, Math.min(screenWidth, 1200) - 24 - 36);
  const metricColumns = screenWidth >= 900 ? 4 : screenWidth >= 600 ? 3 : 2;
  const metricGap = 12;
  const metricWidth = Math.max(0, (dashboardWidth - metricGap * (metricColumns - 1)) / metricColumns);
  const [userId, setUserId] = useState<string | null>(null);
  const [authorizedUserId, setAuthorizedUserId] = useState<string | null>(null);
  const [developerName, setDeveloperName] = useState("Developer");
  const [developerLogo, setDeveloperLogo] = useState<string | null>(null);
  const [developerLogoSigned, setDeveloperLogoSigned] = useState<string | null>(null);
  const [kyc, setKyc] = useState("none");
  const [products, setProducts] = useState<Product[]>([]);
  const [metrics, setMetrics] = useState<Metric[]>([]);
  const [reputation, setReputation] = useState(0);
  const [subscription, setSubscription] = useState<Subscription>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [productIconUrls, setProductIconUrls] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<ProductStatus>("all");
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [activeWorkflow, setActiveWorkflow] = useState<DeveloperWorkflow>("dashboard");
  const [activeListingId, setActiveListingId] = useState<string | null>(null);
  const [listingReturnWorkflow, setListingReturnWorkflow] = useState<DeveloperWorkflow>("dashboard");
  const [menuOpen, setMenuOpen] = useState(false);
  const [switchingMode, setSwitchingMode] = useState(false);
  const previousAppState = useRef(AppState.currentState);
  const loadGeneration = useRef(0);
  const lastRootBackPress = useRef(0);

  const load = useCallback(async () => {
    const requestId = ++loadGeneration.current;
    setLoading(true);
    setError("");
    try {
      if (!isSupabaseConfigured) {
        setLoading(false);
        setError("MAS is temporarily unable to connect. Your developer workspace remains on screen. Check your connection and retry.");
        return;
      }
      // Match the native app shell and Account screen: read the persisted session locally.
      // getUser() forces a network validation and can incorrectly reject a valid saved
      // mobile session during a temporary connection failure.
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (requestId !== loadGeneration.current) return;
      const sessionUser = sessionData.session?.user;
      if (sessionError || !sessionUser) {
        setUserId(null);
        setAuthorizedUserId(null);
        setProducts([]);
        setMetrics([]);
        setActiveWorkflow("dashboard");
        setActiveListingId(null);
        setSelectedProduct(null);
        setLoading(false);
        setError(sessionError?.message || "Sign in to access your developer workspace.");
        return;
      }
      setUserId(sessionUser.id);
      const { data: profile, error: profileError } = await supabase.from("profiles")
        .select("display_name,developer_name,avatar_url,mode,kyc_status")
        .eq("id", sessionUser.id)
        .maybeSingle();
      if (requestId !== loadGeneration.current) return;
      if (profileError) {
        // A failed profile request is not proof that developer access was revoked.
        // Keep the native dashboard and previously loaded data visible.
        setError("Could not verify your developer workspace right now. Your dashboard remains available. Check your connection and retry. " + profileError.message);
        setLoading(false);
        return;
      }
      // A missing profile row is not proof that developer access was revoked.
      // Preserve the current screen when the profile lookup returns no row; this can
      // happen during a transient backend/RLS response while the app is resuming.
      if (!profile) {
        setError("MAS could not confirm your developer profile. Your current screen has been kept. Check your connection and retry.");
        setLoading(false);
        return;
      }
      // Only an explicit, successfully fetched non-developer mode revokes this workspace.
      if (profile.mode !== "developer") {
        setError("Developer access is not enabled for this account. Activate Developer Mode in MAS Account settings.");
        setUserId(null);
        setAuthorizedUserId(null);
        setProducts([]);
        setMetrics([]);
        setActiveWorkflow("dashboard");
        setActiveListingId(null);
        setSelectedProduct(null);
        setLoading(false);
        return;
      }
      setUserId(sessionUser.id);
      setAuthorizedUserId(sessionUser.id);
      setDeveloperName(profile.developer_name || profile.display_name || "Developer");
      setDeveloperLogo(profile.avatar_url || null);
      setDeveloperLogoSigned(null);
      setKyc(profile.kyc_status || "none");
      const [listingResult, statsResult, reputationResult, subscriptionResult, unreadResult, avatarResult] = await Promise.all([
        supabase.from("listings").select("id,name,kind,status,downloads,rating_avg,rating_count,updated_at,tagline,description,category,icon_url,screenshots,website_url").eq("developer_id", sessionUser.id).order("updated_at", { ascending: false }),
        supabase.rpc("developer_stats", { _developer: sessionUser.id, _days: 30 }),
        supabase.rpc("compute_reputation", { _developer: sessionUser.id }),
        supabase.from("subscriptions").select("plan,status,current_period_end").eq("user_id", sessionUser.id).maybeSingle(),
        supabase.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", sessionUser.id).eq("scope", "developer").eq("read", false),
        profile.avatar_url ? supabase.storage.from("app-assets").createSignedUrl(profile.avatar_url, 60 * 60) : Promise.resolve({ data: null, error: null }),
      ]);
      if (requestId !== loadGeneration.current) return;
      const dashboardErrors: string[] = [];
      if (listingResult.error) { dashboardErrors.push("Products: " + listingResult.error.message); }
      else {
        const listingRows = (listingResult.data ?? []) as Product[];
        setProducts(listingRows);
        const iconPairs: Array<readonly [string, string]> = [];
        for (let offset = 0; offset < listingRows.length; offset += 8) {
          const batch = await Promise.all(listingRows.slice(offset, offset + 8).map(async (product) => {
            if (!product.icon_url) return [product.id, ""] as const;
            if (product.icon_url.startsWith("https://")) return [product.id, product.icon_url] as const;
            if (product.icon_url.startsWith("http://")) return [product.id, ""] as const;
            try {
              const { data, error } = await supabase.storage.from("app-assets").createSignedUrl(product.icon_url, 60 * 60);
              return [product.id, error ? "" : data?.signedUrl ?? ""] as const;
            } catch {
              return [product.id, ""] as const;
            }
          }));
          iconPairs.push(...batch);
          if (requestId !== loadGeneration.current) return;
        }
        setProductIconUrls(Object.fromEntries(iconPairs.filter((entry) => Boolean(entry[1]))));
      }
      if (statsResult.error) { dashboardErrors.push("Analytics: " + statsResult.error.message); }
      else setMetrics((statsResult.data ?? []) as Metric[]);
      if (reputationResult.error) { dashboardErrors.push("Reputation: " + reputationResult.error.message); }
      else setReputation(Number(reputationResult.data ?? 0));
      if (subscriptionResult.error) { dashboardErrors.push("Subscription: " + subscriptionResult.error.message); }
      else setSubscription((subscriptionResult.data ?? null) as Subscription);
      if (unreadResult.error) { dashboardErrors.push("Notifications: " + unreadResult.error.message); }
      else setUnreadCount(unreadResult.count ?? 0);
      if (avatarResult.error) dashboardErrors.push("Profile image: " + avatarResult.error.message);
      else setDeveloperLogoSigned(avatarResult.data?.signedUrl ?? null);
      setError(dashboardErrors.length ? "Some dashboard information could not be loaded. " + dashboardErrors.join(" · ") : "");
      setLoading(false);
    } catch (error) {
      if (requestId !== loadGeneration.current) return;
      // Do not erase the dashboard or cached data because a request failed.
      // The last server-confirmed permission remains tied to its user ID.
      setError("Some developer information could not be refreshed. Your dashboard remains available. " + (error instanceof Error ? error.message : "Check your connection and try again."));
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      if (menuOpen) {
        lastRootBackPress.current = 0;
        setMenuOpen(false);
        return true;
      }
      if (activeWorkflow === "social") { lastRootBackPress.current = 0; return false; }
      if (activeWorkflow === "listing") {
        lastRootBackPress.current = 0;
        setActiveListingId(null);
        setActiveWorkflow(listingReturnWorkflow);
        if (listingReturnWorkflow === "dashboard") void load();
        return true;
      }
      if (activeWorkflow !== "dashboard") {
        lastRootBackPress.current = 0;
        setActiveWorkflow("dashboard");
        void load();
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
    });
    return () => subscription.remove();
  }, [activeWorkflow, listingReturnWorkflow, load, menuOpen, onExit]);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    const refreshUnread = async () => {
      const { count, error: countError } = await supabase.from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .eq("scope", "developer")
        .eq("read", false);
      if (active && !countError) setUnreadCount(count ?? 0);
    };
    void refreshUnread();
    const timer = setInterval(() => void refreshUnread(), 60_000);
    return () => { active = false; clearInterval(timer); };
  }, [userId]);

  // Re-check server-authoritative workspace permission whenever the app resumes.
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextState) => {
      const wasInactive = previousAppState.current === "background" || previousAppState.current === "inactive";
      previousAppState.current = nextState;
      if (wasInactive && nextState === "active") {
        void load();
      }
    });
    return () => {
      subscription.remove();
      loadGeneration.current += 1;
    };
  }, [load]);

  const publishedCount = products.filter((product) => product.status === "published").length;
  const pendingCount = products.filter((product) => product.status === "pending").length;
  const draftCount = products.filter((product) => product.status === "draft").length;
  const rejectedCount = products.filter((product) => product.status === "rejected").length;
  const needsAttentionCount = products.filter((product) => product.status === "rejected" || (product.status === "draft" && isIncompleteDraft(product))).length;
  const views = metrics.reduce((sum, item) => sum + Number(item.views ?? 0), 0);
  const installs = metrics.reduce((sum, item) => sum + Number(item.installs ?? 0), 0);
  const conversion = views ? Math.round(installs * 100 / views) : 0;
  const ratedProducts = products.filter((product) => Number(product.rating_count ?? 0) > 0);
  const publishedProducts = products.filter((product) => product.status === "published");
  const liveReadyCount = publishedProducts.filter((product) => readinessScore(product) === 100).length;
  const readinessPercent = publishedProducts.length ? Math.round(liveReadyCount * 100 / publishedProducts.length) : 0;
  const proActive = hasProAccess(subscription);
  const recentProducts = products.slice(0, 5);
  const averageRating = ratedProducts.reduce((sum, product) => sum + Number(product.rating_avg ?? 0), 0) / Math.max(1, ratedProducts.length);
  const filteredProducts = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return products.filter((product) => {
      const matchesStatus = statusFilter === "all" || product.status === statusFilter;
      const matchesQuery = !query || [product.name, product.kind, product.status].some((value) => value.toLocaleLowerCase().includes(query));
      return matchesStatus && matchesQuery;
    });
  }, [products, search, statusFilter]);

  const switchToUserMode = async () => {
    if (switchingMode) return;
    if (!userId || authorizedUserId !== userId) { setError("Reconnect and verify your developer workspace before switching modes."); return; }
    setSwitchingMode(true);
    setError("");
    try {
      const { error: modeError } = await supabase.from("profiles").update({ mode: "user" }).eq("id", userId);
      if (modeError) throw modeError;
      setMenuOpen(false);
      setActiveWorkflow("dashboard");
      setActiveListingId(null);
      setSelectedProduct(null);
      onExit();
    } catch (modeError) {
      setError(modeError instanceof Error ? modeError.message : "Could not switch to User Mode. Please try again.");
    } finally {
      setSwitchingMode(false);
    }
  };

  const openTool = (path: string) => {
    setMenuOpen(false);
    switch (path) {
      case "/console":
      case "/console/products": setActiveWorkflow("dashboard"); setStatusFilter("all"); setSearch(""); break;
      case "/console/social": setActiveWorkflow("social"); break;
      case "/console/messages": setActiveWorkflow("inbox"); break;
      case "/console/store": setActiveWorkflow("profile"); break;
      case "/upload": setActiveWorkflow("publishing"); break;
      case "/console/analytics": setActiveWorkflow("analytics"); break;
      case "/console/verification": setActiveWorkflow("verification"); break;
      case "/console/subscription": setActiveWorkflow("subscription"); break;
      case "/console/settings": setActiveWorkflow("settings"); break;
      case "/console/notifications": setActiveWorkflow("notifications"); break;
      case "/console/quality": setActiveWorkflow("quality"); break;
      case "/console/reviews": setActiveWorkflow("reviews"); break;
      case "/console/resources": setActiveWorkflow("resources"); break;
      case "/console/manage": setActiveWorkflow("team"); break;
      case "/console/wallet": setActiveWorkflow("wallet"); break;
      case "/console/testing": setActiveWorkflow("testing"); break;
      case "/advertise": setActiveWorkflow("advertise"); break;
      case "/spotlight": setActiveWorkflow("spotlight"); break;
      case "/console/security": setActiveWorkflow("security"); break;
      default: setError("This developer tool is not available in the native app yet."); break;
    }
  };

  const openListingFrom = (listingId: string, returnTo: DeveloperWorkflow) => {
    setListingReturnWorkflow(returnTo);
    setActiveListingId(listingId);
    setActiveWorkflow("listing");
  };

  const shellHeader = (
    <>
      <View style={styles.shellHeader}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Open developer menu" accessibilityState={{ expanded: menuOpen }} onPress={() => setMenuOpen(true)} style={styles.menuButton}>
          <Ionicons name="menu" size={34} color="#000000" />
        </TouchableOpacity>
        <View style={styles.shellHeaderCopy}>
          <Text numberOfLines={1} style={styles.shellTitle}>{developerName}</Text>
          <View style={styles.identityRow}>
            {kyc === "approved" ? <MaterialCommunityIcons accessibilityLabel="Facebook-style verified badge" name="check-decagram" size={20} color="#0875DF" /> : <Ionicons name="shield-checkmark-outline" size={17} color="#667085" />}
            <Text style={styles.identityHeaderText}>{kyc === "approved" ? "Verified developer" : `Verification ${kyc}`}</Text>
          </View>
        </View>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={unreadCount ? "Developer notifications, " + unreadCount + " unread" : "Developer notifications"} onPress={() => setActiveWorkflow("notifications")} style={styles.headerIconButton}>
          <Ionicons name="notifications-outline" size={25} color="#263449" />
          {unreadCount > 0 ? <View style={styles.notificationDot} /> : null}
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Developer profile and settings" onPress={() => setActiveWorkflow("settings")} style={styles.headerAvatar}>
          {developerLogoSigned ? <Image source={{ uri: developerLogoSigned }} style={styles.headerAvatarImage} /> : <Text style={styles.headerAvatarText}>{developerName.trim().charAt(0).toUpperCase() || "W"}</Text>}
        </TouchableOpacity>
      </View>
      <Modal visible={menuOpen} transparent animationType="fade" onRequestClose={() => setMenuOpen(false)}>
        <View style={styles.drawerOverlay}>
          <View style={styles.drawerPanel}>
            <View style={styles.drawerHeader}>
              <View style={styles.drawerBrand}>
                <Image source={require("../../assets/mas-logo-mark.png")} style={styles.drawerBrandImage} resizeMode="contain" />
                <Text style={styles.drawerTitle}>Developer console</Text>
              </View>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close menu" onPress={() => setMenuOpen(false)} style={styles.drawerClose}><Ionicons name="close" size={25} color="#4B5563" /></TouchableOpacity>
            </View>
            <ScrollView style={styles.drawerScroll} showsVerticalScrollIndicator={false} contentContainerStyle={styles.drawerItems}>
              {DRAWER_GROUPS.map((group, groupIndex) => <View key={group.title} style={styles.drawerGroup}>
                {groupIndex > 0 ? <View style={styles.drawerDivider} /> : null}
                <Text style={styles.drawerSectionLabel}>{group.title}</Text>
                {group.items.map((item) => {
                  const active = item.workflow === activeWorkflow && !(item.title === "All products" && activeWorkflow === "dashboard");
                  return <TouchableOpacity key={item.path} accessibilityRole="button" accessibilityState={{ selected: active }} onPress={() => openTool(item.path)} style={[styles.drawerItem, active && styles.drawerItemActive]}>
                    <View style={styles.drawerItemIcon}><Ionicons name={item.icon as React.ComponentProps<typeof Ionicons>["name"]} size={20} color={active ? "#0875DF" : "#666666"} /></View>
                    <Text style={[styles.drawerItemTitle, active && styles.drawerItemTitleActive]}>{item.title}</Text>
                  </TouchableOpacity>;
                })}
              </View>)}
            </ScrollView>
            <View style={styles.drawerFooter}>
              <View style={styles.drawerDivider} />
              <TouchableOpacity accessibilityRole="button" disabled={switchingMode} onPress={() => void switchToUserMode()} style={styles.drawerModeButton}>
                <Ionicons name="swap-horizontal-outline" size={20} color="#0875DF" />
                <Text style={styles.drawerModeText}>{switchingMode ? "Switching…" : "Switch to User Mode"}</Text>
              </TouchableOpacity>
              <TouchableOpacity accessibilityRole="button" onPress={() => openTool("/console/resources")} style={styles.drawerSupportButton}>
                <Ionicons name="help-circle-outline" size={21} color="#555555" />
                <Text style={styles.drawerSupportText}>Support</Text>
              </TouchableOpacity>
            </View>
          </View>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close developer menu" style={styles.drawerScrim} onPress={() => setMenuOpen(false)} />
        </View>
      </Modal>
    </>
  );

  if (userId && authorizedUserId === userId && activeWorkflow === "publishing") return <View style={styles.childScreen}>{shellHeader}<View style={styles.childContent}><NativePublishingScreen onSaved={(listing) => { openListingFrom(listing.id, "dashboard"); void load(); }} /></View></View>;
  if (userId && authorizedUserId === userId && activeWorkflow === "analytics") return <View style={styles.childScreen}>{shellHeader}<View style={styles.childContent}><NativeAnalyticsScreen onBack={() => { setActiveWorkflow("dashboard"); void load(); }} /></View></View>;
  if (activeWorkflow === "social" && userId && authorizedUserId === userId) return <View style={styles.socialFullScreen}><SocialScreen exitLabel="Developer Mode" onOpenListing={(slug) => { const match = products.find((product) => product.id === slug || product.slug === slug || product.name === slug); if (match) openListingFrom(match.id, "dashboard"); }} onRequireAuth={() => setError("Sign in again to continue using Social.")} onExit={() => { setMenuOpen(false); setActiveWorkflow("dashboard"); }} /></View>;
  if (userId && authorizedUserId === userId && activeWorkflow === "profile") return <View style={styles.childScreen}>{shellHeader}<View style={styles.childContent}><NativeDeveloperProfileScreen developerId={userId} onBack={() => { setActiveWorkflow("dashboard"); void load(); }} onOpenListing={(listing) => openListingFrom(listing.id, "profile")} /></View></View>;
  if (userId && authorizedUserId === userId && activeWorkflow === "inbox") return <View style={styles.childScreen}>{shellHeader}<View style={styles.childContent}><NativeDeveloperInboxScreen onBack={() => setActiveWorkflow("dashboard")} /></View></View>;
  if (userId && authorizedUserId === userId && activeWorkflow === "quality") return <View style={styles.childScreen}>{shellHeader}<View style={styles.childContent}><NativeQualityScreen onBack={() => { setActiveWorkflow("dashboard"); void load(); }} onStartListing={() => setActiveWorkflow("publishing")} onSelectListing={(listingId) => openListingFrom(listingId, "quality")} /></View></View>;
  if (userId && authorizedUserId === userId && activeWorkflow === "reviews") return <View style={styles.childScreen}>{shellHeader}<View style={styles.childContent}><NativeReviewsScreen onBack={() => { setActiveWorkflow("dashboard"); void load(); }} onSelectListing={(listingId) => openListingFrom(listingId, "reviews")} /></View></View>;
  if (userId && authorizedUserId === userId && activeWorkflow === "verification") return <View style={styles.childScreen}>{shellHeader}<View style={styles.childContent}><NativeVerificationScreen onBack={() => { setActiveWorkflow("dashboard"); void load(); }} /></View></View>;
  if (userId && authorizedUserId === userId && activeWorkflow === "subscription") return <View style={styles.childScreen}>{shellHeader}<View style={styles.childContent}><NativeSubscriptionScreen onBack={() => { setActiveWorkflow("dashboard"); void load(); }} /></View></View>;
  if (userId && authorizedUserId === userId && activeWorkflow === "settings") return <View style={styles.childScreen}>{shellHeader}<View style={styles.childContent}><NativeDeveloperSettingsScreen onBack={() => { setActiveWorkflow("dashboard"); void load(); }} /></View></View>;
  if (userId && authorizedUserId === userId && activeWorkflow === "notifications") return <View style={styles.childScreen}>{shellHeader}<View style={styles.childContent}><NotificationsScreen scope="developer" /></View></View>;
  if (userId && authorizedUserId === userId && activeWorkflow === "resources") return <View style={styles.childScreen}>{shellHeader}<View style={styles.childContent}><NativeResourcesScreen onBack={() => { setActiveWorkflow("dashboard"); void load(); }} /></View></View>;
  if (userId && authorizedUserId === userId && activeWorkflow === "team") return <View style={styles.childScreen}>{shellHeader}<View style={styles.childContent}><NativeTeamScreen onBack={() => { setActiveWorkflow("dashboard"); void load(); }} onUpgrade={() => setActiveWorkflow("subscription")} /></View></View>;
  if (userId && authorizedUserId === userId && activeWorkflow === "wallet") return <View style={styles.childScreen}>{shellHeader}<View style={styles.childContent}><NativeWalletScreen onBack={() => setActiveWorkflow("dashboard")} onOpenSubscription={() => setActiveWorkflow("subscription")} /></View></View>;
  if (userId && authorizedUserId === userId && activeWorkflow === "testing") return <View style={styles.childScreen}>{shellHeader}<View style={styles.childContent}><NativeTestingScreen onBack={() => setActiveWorkflow("dashboard")} onUpgrade={() => setActiveWorkflow("subscription")} onSelectListing={(listingId) => openListingFrom(listingId, "testing")} /></View></View>;
  if (userId && authorizedUserId === userId && activeWorkflow === "advertise") return <View style={styles.childScreen}>{shellHeader}<View style={styles.childContent}><NativeAdvertiseScreen onBack={() => { setActiveWorkflow("dashboard"); void load(); }} /></View></View>;
  if (userId && authorizedUserId === userId && activeWorkflow === "spotlight") return <View style={styles.childScreen}>{shellHeader}<View style={styles.childContent}><NativeSpotlightScreen onBack={() => { setActiveWorkflow("dashboard"); void load(); }} /></View></View>;
  if (userId && authorizedUserId === userId && activeWorkflow === "security") return <View style={styles.childScreen}>{shellHeader}<View style={styles.childContent}><NativeSecurityScreen onBack={() => { setActiveWorkflow("dashboard"); void load(); }} /></View></View>;
  if (userId && authorizedUserId === userId && activeWorkflow === "listing" && activeListingId) return <View style={styles.childScreen}>{shellHeader}<View style={styles.childContent}><NativeListingDetailScreen listingId={activeListingId} onBack={() => { setActiveListingId(null); setActiveWorkflow(listingReturnWorkflow); if (listingReturnWorkflow === "dashboard") void load(); }} /></View></View>;

  const actionItems = [
    ...products.filter((product) => product.status === "rejected").map((product) => ({
      key: product.id, title: product.name,
      description: "Listing rejected · review the feedback and resubmit",
      action: () => setSelectedProduct(product), tone: "warning" as const,
    })),
    ...products.filter((product) => product.status === "draft" && isIncompleteDraft(product)).map((product) => ({
      key: product.id, title: product.name,
      description: "Incomplete draft · finish the listing before submission",
      action: () => setSelectedProduct(product), tone: "info" as const,
    })),
  ];

  return <>
    {shellHeader}
    <ScrollView showsVerticalScrollIndicator={false} style={styles.root} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      {error ? <View style={styles.errorBanner}><View style={styles.errorBannerCopy}><Text style={styles.errorBannerTitle}>Workspace connection issue</Text><Text style={styles.errorBannerText}>{error}</Text></View><TouchableOpacity accessibilityRole="button" onPress={() => void load()} style={styles.retryButton}><Text style={styles.retryButtonText}>Retry</Text></TouchableOpacity></View> : null}
      {loading ? <View style={styles.refreshNotice}><ActivityIndicator color="#0875DF" size="small" /><Text style={styles.refreshNoticeText}>Refreshing workspace data</Text></View> : null}
      <View style={styles.dashboardCard}>
        <View style={styles.welcome}>
          <View style={styles.welcomeCopy}>
            <Text style={styles.kicker}>DEVELOPER WORKSPACE</Text>
            <Text style={styles.heading}>Your publishing overview</Text>
            <Text style={styles.body}>Track your products, understand store performance and keep every publication moving.</Text>
          </View>
          <View style={styles.heroActions}>
            <TouchableOpacity accessibilityRole="button" onPress={() => setActiveWorkflow("publishing")} style={styles.heroPrimaryButton}>
              <Ionicons name="rocket-outline" size={18} color="#FFFFFF" />
              <Text style={styles.heroPrimaryText}>Publish a product</Text>
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" onPress={() => setActiveWorkflow("analytics")} style={styles.heroSecondaryButton}>
              <Text style={styles.heroSecondaryText}>View analytics</Text>
              <Ionicons name="arrow-forward" size={16} color="#263449" />
            </TouchableOpacity>
          </View>
        </View>
      <View style={styles.metrics}>
        {[
          ["Published", publishedCount, "Live in the store", "green"],
          ["In review", pendingCount, "Awaiting moderation", "blue"],
          ["Drafts", draftCount, "Not yet submitted", "neutral"],
          ["Needs attention", needsAttentionCount, "Fix or complete", "amber"],
        ].map(([label, value, note, tone]) => <View key={String(label)} style={[styles.metric, { width: metricWidth }, tone === "green" ? styles.metricGreen : tone === "blue" ? styles.metricBlue : tone === "amber" ? styles.metricAmber : styles.metricNeutral]}>
          <Text style={styles.metricLabel}>{String(label)}</Text>
          <Text style={styles.metricValue}>{String(value)}</Text>
          <Text style={styles.metricNote}>{String(note)}</Text>
        </View>)}
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <View>
            <Text style={styles.kicker}>STORE PERFORMANCE</Text>
            <Text style={styles.panelTitle}>The last 30 days</Text>
            <Text style={styles.body}>Views and installs recorded across your products.</Text>
          </View>
          <TouchableOpacity accessibilityRole="button" onPress={() => setActiveWorkflow("analytics")} style={styles.textAction}>
            <View style={styles.textActionContent}><Text style={styles.textActionLabel}>Full report</Text><Ionicons name="arrow-forward" size={14} color="#0875DF" /></View>
          </TouchableOpacity>
        </View>
        <View style={styles.performanceGrid}>
          {[
            ["Installs", installs.toLocaleString(), "30-day total"],
            ["Store views", views.toLocaleString(), "30-day total"],
            ["Conversion", `${conversion}%`, "Views to installs"],
            ["Average rating", averageRating > 0 ? averageRating.toFixed(1) : "N/A", `${ratedProducts.reduce((sum, product) => sum + Number(product.rating_count ?? 0), 0)} ratings`],
          ].map(([label, value, note]) => <View key={label} style={styles.performanceItem}>
            <Text style={styles.performanceLabel}>{label}</Text>
            <Text style={styles.performanceValue}>{value}</Text>
            <Text style={styles.metricNote}>{note}</Text>
          </View>)}
        </View>
        <View style={styles.trendChart}>
          {metrics.length && metrics.slice(-14).some((item) => Number(item.views ?? 0) + Number(item.installs ?? 0) > 0) ? (() => {
            const rows = metrics.slice(-14);
            const maximum = Math.max(1, ...rows.map((item) => Math.max(Number(item.views ?? 0), Number(item.installs ?? 0))));
            return rows.map((item) => (
              <View key={item.day} style={styles.trendDay}>
                <View style={styles.trendBars}>
                  <View style={[styles.trendBar, styles.trendViews, { height: Math.max(3, Number(item.views ?? 0) / maximum * 92) }]} />
                  <View style={[styles.trendBar, styles.trendInstalls, { height: Math.max(3, Number(item.installs ?? 0) / maximum * 92) }]} />
                </View>
                <Text style={styles.trendDate}>{item.day.slice(5)}</Text>
              </View>
            ));
          })() : <Text style={styles.metricNote}>Performance data will appear here as people discover and use your products.</Text>}
        </View>
        <View style={styles.trendLegend}>
          <View style={styles.trendLegendItem}><View style={[styles.trendLegendDot, styles.trendViews]} /><Text style={styles.metricNote}>Views</Text></View>
          <View style={styles.trendLegendItem}><View style={[styles.trendLegendDot, styles.trendInstalls]} /><Text style={styles.metricNote}>Installs</Text></View>
        </View>
      </View>

      <View style={styles.panel}>
        <Text style={styles.kicker}>PUBLISHING HEALTH</Text>
        <Text style={styles.panelTitle}>Your catalogue</Text>
        {loading ? <ActivityIndicator color="#0875DF" style={styles.inlineLoader} /> : products.length === 0 ? (
          <View style={styles.emptyState}>
            <Ionicons name="rocket-outline" size={21} color="#667085" />
            <Text style={styles.emptyTitle}>Start publishing</Text>
            <Text style={styles.body}>Create your first product listing to begin building your store presence.</Text>
            <Button title="Create listing" onPress={() => setActiveWorkflow("publishing")} />
          </View>
        ) : <>
          <View style={styles.healthSummary}>
            <View><Text style={styles.healthValue}>{publishedCount}</Text><Text style={styles.detailLabel}>Published products</Text></View>
            <Text style={styles.healthPercent}>{readinessPercent}% ready</Text>
          </View>
          <View style={styles.healthTrack}><View style={[styles.healthFill, { width: (readinessPercent + "%") as `${number}%` }]} /></View>
          <Text style={styles.metricNote}>{liveReadyCount} of {publishedCount} live listings meet every readiness check.</Text>
          {[
            { label: "Published", value: publishedCount, color: "#16A36A" },
            { label: "In review", value: pendingCount, color: "#0875DF" },
            { label: "Drafts", value: draftCount, color: "#94A3B8" },
            { label: "Rejected", value: rejectedCount, color: "#D65A54" },
          ].map((item) => <View key={item.label} style={styles.healthRow}>
            <View style={styles.healthLabel}><View style={[styles.healthBullet, { backgroundColor: item.color }]} /><Text style={styles.detailLabel}>{item.label}</Text></View>
            <Text style={styles.healthCount}>{item.value}</Text>
          </View>)}
          <TouchableOpacity accessibilityRole="button" onPress={() => setActiveWorkflow("quality")} style={styles.healthAction}>
            <Text style={styles.textActionLabel}>Review listing quality</Text><Ionicons name="arrow-forward" size={15} color="#0875DF" />
          </TouchableOpacity>
        </>}
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <View><Text style={styles.kicker}>YOUR CATALOGUE</Text><Text style={styles.panelTitle}>Recent products</Text></View>
          <TouchableOpacity accessibilityRole="button" onPress={() => { setSearch(""); setStatusFilter("all"); }} style={styles.textAction}>
            <Text style={styles.textActionLabel}>Show all</Text>
          </TouchableOpacity>
        </View>
        {loading ? <ActivityIndicator color="#0875DF" style={styles.inlineLoader} /> : recentProducts.length ? recentProducts.map((product) => (
          <TouchableOpacity key={product.id} accessibilityRole="button" onPress={() => setSelectedProduct(product)} style={styles.product}>
            <View style={styles.productIcon}>{productIconUrls[product.id] ? <Image source={{ uri: productIconUrls[product.id] }} style={styles.recentProductImage} /> : <Text style={styles.productIconText}>{product.name.slice(0, 1).toUpperCase()}</Text>}</View>
            <View style={styles.productInfo}>
              <Text numberOfLines={1} style={styles.productName}>{product.name}</Text>
              <Text numberOfLines={1} style={styles.metricNote}>{Number(product.downloads ?? 0).toLocaleString()} {product.kind === "website" ? "visits" : "installs"} · {Number(product.rating_count ?? 0)} ratings</Text>
            </View>
            <Text style={[styles.status, product.status === "published" ? styles.statusLive : product.status === "rejected" ? styles.statusRejected : product.status === "pending" ? styles.statusPending : styles.statusNeutral]}>{displayStatus(product.status)}</Text>
            <Ionicons name="chevron-forward" size={17} color="#667085" />
          </TouchableOpacity>
        )) : <Text style={styles.body}>No products yet. Publish your first product to start building your catalogue.</Text>}
      </View>

      <View style={styles.panel}>
        <Text style={styles.kicker}>TRUST & QUALITY</Text>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Developer reputation</Text>
          <View style={styles.reputationBadge}><Text style={styles.reputationBadgeText}>{reputationTier(reputation)}</Text></View>
        </View>
        <View style={styles.reputationValueRow}><Text style={styles.reputationValue}>{reputation}</Text><Text style={styles.detailLabel}>/100</Text></View>
        <View style={styles.healthTrack}><View style={[styles.reputationFill, { width: (Math.max(0, Math.min(100, reputation)) + "%") as `${number}%` }]} /></View>
        <Text style={styles.metricNote}>Based on quality, ratings and product updates.</Text>
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <View><Text style={styles.kicker}>PREMIUM TOOLS</Text><Text style={styles.panelTitle}>Developer Pro</Text></View>
          <View style={[styles.reputationBadge, proActive ? styles.proActiveBadge : styles.proPostponedBadge]}>
            <Text style={styles.reputationBadgeText}>{proActive ? "Legacy access" : "Postponed"}</Text>
          </View>
        </View>
        <Text style={styles.body}>{proActive
          ? "Your legacy Developer Pro access remains active until " + (subscription?.current_period_end?.slice(0, 10) ?? "the recorded end date") + "."
          : "Developer Mode is free. Each published app or website costs MK1,000/month or MK12,000/year. Developer Pro is postponed."}</Text>
        <Button title={proActive ? "Manage legacy access" : "Premium tools status"} onPress={() => setActiveWorkflow("subscription")} />
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <View><Text style={styles.kicker}>NEXT STEPS</Text><Text style={styles.panelTitle}>Needs your attention</Text></View>
          <View style={[styles.countPill, actionItems.length ? styles.countPillWarning : styles.countPillGood]}>
            <Text style={[styles.countPillText, actionItems.length ? styles.countPillWarningText : styles.countPillGoodText]}>{actionItems.length} {actionItems.length === 1 ? "item" : "items"}</Text>
          </View>
        </View>
        {actionItems.length ? actionItems.slice(0, 5).map((item) => <TouchableOpacity key={item.key} accessibilityRole="button" onPress={item.action} style={styles.actionRow}>
          <View style={[styles.actionMark, item.tone === "warning" ? styles.actionMarkWarning : styles.actionMarkInfo]} />
          <View style={styles.actionCopy}><Text style={styles.actionTitle}>{item.title}</Text><Text style={styles.body}>{item.description}</Text></View>
          <Ionicons name="chevron-forward" size={18} color="#667085" />
        </TouchableOpacity>) : <View style={styles.allCaughtUp}>
          <View style={styles.allCaughtUpRow}><Ionicons name="checkmark-circle" size={17} color="#0875DF" /><Text style={styles.allCaughtUpTitle}>You are all caught up</Text></View>
          <Text style={styles.body}>Nothing is blocked. Keep your listings complete and up to date.</Text>
        </View>}
        {kyc !== "approved" ? <TouchableOpacity accessibilityRole="button" onPress={() => setActiveWorkflow("verification")} style={styles.actionRow}>
          <View style={[styles.actionMark, styles.actionMarkInfo]} />
          <View style={styles.actionCopy}><Text style={styles.actionTitle}>Developer verification</Text><Text style={styles.body}>Current status: {kyc}. Open verification to review the next step.</Text></View>
          <Ionicons name="chevron-forward" size={18} color="#667085" />
        </TouchableOpacity> : null}
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <View><Text style={styles.kicker}>YOUR CATALOGUE</Text><Text style={styles.panelTitle}>Your products</Text></View>
          <Text style={styles.count}>{filteredProducts.length} / {products.length}</Text>
        </View>
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search your products"
          accessibilityLabel="Search developer products"
          returnKeyType="search"
          style={styles.search}
        />
        <ScrollView showsVerticalScrollIndicator={false} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
          {STATUS_FILTERS.map((status) => <TouchableOpacity key={status} accessibilityRole="button" accessibilityState={{ selected: statusFilter === status }} onPress={() => setStatusFilter(status)} style={[styles.filter, statusFilter === status && styles.filterActive]}>
            <Text style={[styles.filterText, statusFilter === status && styles.filterTextActive]}>{status === "all" ? "All" : displayStatus(status)}</Text>
          </TouchableOpacity>)}
        </ScrollView>
        {loading ? <ActivityIndicator color="#0875DF" style={styles.inlineLoader} /> : filteredProducts.length ? filteredProducts.map((product) => <TouchableOpacity key={product.id} accessibilityRole="button" onPress={() => setSelectedProduct(product)} style={styles.filteredProduct}>
          <View style={styles.productInfo}><Text numberOfLines={1} style={styles.productName}>{product.name}</Text><Text style={styles.body}>{product.kind} · {Number(product.downloads ?? 0).toLocaleString()} installs</Text></View>
          <Text style={[styles.status, product.status === "published" ? styles.statusLive : product.status === "rejected" ? styles.statusRejected : product.status === "pending" ? styles.statusPending : styles.statusNeutral]}>{displayStatus(product.status)}</Text>
          <Ionicons name="chevron-forward" size={18} color="#667085" />
        </TouchableOpacity>) : products.length ? <Text style={styles.body}>No products match this search or status.</Text> : <View style={styles.emptyState}>
          <Text style={styles.emptyTitle}>No products yet</Text>
          <Text style={styles.body}>Publish an app, website or digital product to build your catalogue.</Text>
          <Button title="Create your first product" onPress={() => setActiveWorkflow("publishing")} />
        </View>}
        <Button title="Refresh products" onPress={() => void load()} />
      </View>

      </View>
    </ScrollView>

    <Modal visible={Boolean(selectedProduct)} transparent animationType="slide" onRequestClose={() => setSelectedProduct(null)}>
      {selectedProduct ? <View style={styles.modalBackdrop}>
        <View style={styles.modalCard}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Product overview</Text>
            <TouchableOpacity onPress={() => setSelectedProduct(null)} accessibilityRole="button" accessibilityLabel="Close product overview" style={styles.modalClose}><Ionicons name="close" size={23} color="#667085" /></TouchableOpacity>
          </View>
          <Text style={styles.productHeading}>{selectedProduct.name}</Text>
          <Text style={styles.body}>{selectedProduct.kind} · Updated {selectedProduct.updated_at ? new Date(selectedProduct.updated_at).toLocaleDateString() : "date unavailable"}</Text>
          <View style={styles.detailStatus}><Text style={styles.detailLabel}>Publishing status</Text><Text style={styles.status}>{displayStatus(selectedProduct.status)}</Text></View>
          <View style={styles.detailGrid}>
            <View style={styles.detailMetric}><Text style={styles.detailValue}>{Number(selectedProduct.downloads ?? 0).toLocaleString()}</Text><Text style={styles.detailLabel}>Installs</Text></View>
            <View style={styles.detailMetric}><Text style={styles.detailValue}>{selectedProduct.rating_count ? Number(selectedProduct.rating_avg ?? 0).toFixed(1) : "—"}</Text><Text style={styles.detailLabel}>Average rating</Text></View>
            <View style={styles.detailMetric}><Text style={styles.detailValue}>{Number(selectedProduct.rating_count ?? 0).toLocaleString()}</Text><Text style={styles.detailLabel}>Reviews</Text></View>
          </View>
          <Text style={styles.body}>Manage listing details, media, releases and developer replies directly in this native workflow. MAS review decisions remain server controlled.</Text>
          <Button title="Open listing management" onPress={() => { openListingFrom(selectedProduct.id, "dashboard"); setSelectedProduct(null); }} />
          <TouchableOpacity onPress={() => setSelectedProduct(null)} style={styles.cancel}><Text style={styles.linkTitle}>Close</Text></TouchableOpacity>
        </View>
      </View> : null}
    </Modal>
  </>;
}

function Button({ title, onPress }: { title: string; onPress: () => void }) {
  return <TouchableOpacity accessibilityRole="button" onPress={onPress} style={styles.button}><Text style={styles.buttonText}>{title}</Text></TouchableOpacity>;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#FFFFFF" },
  childScreen: { flex: 1, backgroundColor: "#EEF5FD" },
  socialFullScreen: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, zIndex: 100, elevation: 100, backgroundColor: "#FFFFFF" },
  childContent: { flex: 1, minHeight: 0, margin: 12, borderRadius: 28, overflow: "hidden", backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E3EAF3" },
  workflowBack: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 14 },
  workflowBackText: { fontFamily: "Roboto", color: "#0875DF", fontWeight: "700" },
  headerIconButton: { width: 42, height: 46, alignItems: "center", justifyContent: "center", flexShrink: 0 },
  notificationDot: { position: "absolute", top: 8, right: 8, width: 8, height: 8, borderRadius: 4, backgroundColor: "#D94841", borderWidth: 1, borderColor: "#FFFFFF" },
  headerAvatar: { width: 38, height: 38, borderRadius: 19, borderWidth: 1, borderColor: "#D5DFEA", alignItems: "center", justifyContent: "center", overflow: "hidden", backgroundColor: "#FFFFFF", flexShrink: 0 },
  headerAvatarImage: { width: 36, height: 36, borderRadius: 18 },
  headerAvatarText: { fontFamily: "Roboto", color: "#0875DF", fontSize: 16, fontWeight: "700" },
  dashboardCard: { backgroundColor: "#FFFFFF", borderRadius: 30, paddingHorizontal: 18, paddingTop: 22, paddingBottom: 24, gap: 22, borderWidth: 1, borderColor: "#E3EAF3" },
  heroActions: { flexDirection: "column", alignItems: "stretch", gap: 10 },
  heroPrimaryButton: { minHeight: 40, width: "100%", flexGrow: 0, flexBasis: "auto", borderRadius: 999, backgroundColor: "#0875DF", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 14 },
  heroPrimaryText: { fontFamily: "Roboto", color: "#FFFFFF", fontSize: 14, fontWeight: "700" },
  heroSecondaryButton: { minHeight: 40, width: "100%", flexGrow: 0, flexBasis: "auto", borderRadius: 999, backgroundColor: "#EFF6FF", borderWidth: 1, borderColor: "#D5DFEA", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 14 },
  heroSecondaryText: { fontFamily: "Roboto", color: "#667085", fontSize: 14, fontWeight: "600" },
  shellHeader: { minHeight: 68, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: "#FFFFFF", borderBottomWidth: 1, borderBottomColor: "#D5DFEA" },
  shellHeaderCopy: { flex: 1, minWidth: 0 },
  shellEyebrow: { fontFamily: "Roboto", color: "#667085", fontSize: 10, fontWeight: "600", letterSpacing: 0.7 },
  shellTitle: { fontFamily: "Roboto", color: "#263449", fontSize: 18, fontWeight: "600" },
  identityCheck: { fontFamily: "Roboto", color: "#0284C7", fontSize: 15, fontWeight: "700" },
  identityHeaderText: { fontFamily: "Roboto", color: "#667085", fontSize: 13, fontWeight: "500" },
  switchSpaceButton: { minHeight: 40, justifyContent: "center", paddingHorizontal: 12, borderRadius: 20, borderWidth: 1, borderColor: "#0875DF", backgroundColor: "#FFFFFF" },
  switchSpaceText: { fontFamily: "Roboto", color: "#0875DF", fontSize: 12, fontWeight: "700" },
  menuButton: { width: 48, height: 48, alignItems: "center", justifyContent: "center", flexShrink: 0 },
  menuGlyph: { width: 32, height: 26, justifyContent: "space-between", paddingVertical: 1 },
  menuGlyphLine: { width: 32, height: 3, borderRadius: 2, backgroundColor: "#263449" },
  drawerOverlay: { flex: 1, flexDirection: "row", backgroundColor: "rgba(32,33,36,0.72)" },
  drawerScrim: { flex: 1 },
  drawerPanel: { width: "72%", maxWidth: 320, height: "100%", backgroundColor: "#FFFFFF", paddingTop: 16, paddingHorizontal: 0, paddingBottom: 12, borderTopRightRadius: 28, borderBottomRightRadius: 28, overflow: "hidden", elevation: 8 },
  drawerHeader: { minHeight: 56, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20, paddingBottom: 8 },
  drawerBrand: { flexDirection: "row", alignItems: "center", gap: 8, flex: 1 },
  drawerBrandImage: { width: 24, height: 24 },
  drawerTitle: { fontFamily: "Roboto", color: "#263449", fontSize: 16, fontWeight: "600" },
  drawerClose: { width: 42, height: 42, borderRadius: 21, borderWidth: 2, borderColor: "#7BA4F4", backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center" },
  drawerSectionLabel: { fontFamily: "Roboto", color: "#667085", fontSize: 11, fontWeight: "700", letterSpacing: 2, marginTop: 8, marginBottom: 12, paddingHorizontal: 24 },
  drawerScroll: { flex: 1, backgroundColor: "#FFFFFF" },
  drawerItems: { paddingBottom: 8 },
  drawerGroup: { gap: 2 },
  drawerDivider: { height: 1, backgroundColor: "#D5DFEA", marginHorizontal: 12, marginTop: 8, marginBottom: 8 },
  drawerItem: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 24, paddingVertical: 10, borderRadius: 24, marginHorizontal: 12 },
  drawerItemActive: { backgroundColor: "#E8F0FE" },
  drawerItemIcon: { width: 24, height: 24, alignItems: "center", justifyContent: "center", flexShrink: 0 },
  drawerItemTitle: { fontFamily: "Roboto", color: "#667085", fontSize: 15, fontWeight: "500" },
  drawerItemTitleActive: { fontFamily: "Roboto", color: "#0875DF", fontWeight: "500" },
  drawerFooter: { backgroundColor: "#FFFFFF", paddingTop: 8, paddingHorizontal: 4 },
  drawerSupportButton: { minHeight: 42, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 12 },
  drawerSupportText: { fontFamily: "Roboto", color: "#555555", fontSize: 14, fontWeight: "500" },
  drawerModeButton: { minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "flex-start", gap: 14, paddingHorizontal: 16, borderRadius: 24, backgroundColor: "#F1F5FA" },
  drawerModeText: { fontFamily: "Roboto", color: "#0875DF", fontSize: 14, fontWeight: "600" },
  content: { backgroundColor: "#EEF5FD", paddingHorizontal: 12, paddingTop: 12, paddingBottom: 24 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  loadingState: { flex: 1, alignItems: "center", justifyContent: "center" },
  welcome: { backgroundColor: "transparent", borderRadius: 0, borderWidth: 0, padding: 0, gap: 12 },
  welcomeCopy: { gap: 3 },
  kicker: { fontFamily: "Roboto", color: "#667085", fontSize: 11, fontWeight: "600", letterSpacing: 0.6 },
  heading: { fontFamily: "Roboto", color: "#263449", fontSize: 26, lineHeight: 32, fontWeight: "500", marginTop: 6 },
  body: { fontFamily: "Roboto", color: "#667085", fontSize: 14, lineHeight: 21, marginTop: 6 },
  identityRow: { flexDirection: "row", alignItems: "center", gap: 7, marginTop: 10, flexWrap: "wrap" },
  identityDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: "#0875DF" },
  identityText: { fontFamily: "Roboto", color: "#667085", fontSize: 12, fontWeight: "600" },
  identityDivider: { height: 12, width: 1, backgroundColor: "#D5DFEA", marginHorizontal: 2 },
  sectionHeadingRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  section: { fontFamily: "Roboto", color: "#263449", fontSize: 18, fontWeight: "600" },
  sectionMeta: { fontFamily: "Roboto", color: "#667085", fontSize: 11, fontWeight: "700", letterSpacing: 0.9 },
  metrics: { flexDirection: "row", flexWrap: "wrap", gap: 12, marginTop: 0 },
  metric: { minHeight: 0, justifyContent: "flex-start", paddingVertical: 16, paddingHorizontal: 16, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#D5DFEA", borderTopWidth: 4, borderRadius: 20, shadowColor: "#263449", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.05, shadowRadius: 4, elevation: 1 },
  metricGreen: { borderTopColor: "#42A86B" }, metricBlue: { borderTopColor: "#4597D8" }, metricNeutral: { borderTopColor: "#A8ADB5" }, metricAmber: { borderTopColor: "#E5A83B" },
  metricValue: { fontFamily: "Roboto", color: "#263449", fontSize: 28, fontWeight: "600", marginTop: 8, fontVariant: ["tabular-nums"] },
  metricLabel: { fontFamily: "Roboto", color: "#667085", fontSize: 13, fontWeight: "500" },
  metricNote: { fontFamily: "Roboto", color: "#667085", fontSize: 12, marginTop: 5, lineHeight: 17 },
  panel: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#D5DFEA", borderRadius: 20, paddingHorizontal: 18, paddingVertical: 18, gap: 12, shadowColor: "#263449", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.04, shadowRadius: 4, elevation: 1 },
  panelHeader: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 10 },
  panelTitle: { fontFamily: "Roboto", color: "#263449", fontSize: 18, fontWeight: "600", marginTop: 3 },
  count: { fontFamily: "Roboto", color: "#667085", fontSize: 11, fontWeight: "700" },
  textAction: { minHeight: 44, alignSelf: "flex-start", justifyContent: "center", paddingVertical: 5 },
  textActionLabel: { fontFamily: "Roboto", color: "#0875DF", fontSize: 11, fontWeight: "700" },
  textActionContent: { flexDirection: "row", alignItems: "center", gap: 4 },
  performanceGrid: { flexDirection: "row", flexWrap: "wrap", rowGap: 16, paddingTop: 6 },
  performanceItem: { width: "50%", paddingRight: 8 },
  trendChart: { height: 122, flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 3, paddingTop: 12, marginTop: 14, borderTopWidth: 1, borderTopColor: "#E7ECF2" },
  trendDay: { flex: 1, minWidth: 0, height: "100%", alignItems: "center", justifyContent: "flex-end", gap: 5 },
  trendBars: { width: "100%", height: 94, flexDirection: "row", alignItems: "flex-end", justifyContent: "center", gap: 2 },
  trendBar: { width: 5, minHeight: 3, borderTopLeftRadius: 3, borderTopRightRadius: 3 },
  trendViews: { backgroundColor: "#0875DF" },
  trendInstalls: { backgroundColor: "#20A36B" },
  trendDate: { fontFamily: "Roboto", color: "#667085", fontSize: 8 },
  trendLegend: { flexDirection: "row", gap: 18, marginTop: 8 },
  trendLegendItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  trendLegendDot: { width: 7, height: 7, borderRadius: 4 },
  performanceLabel: { fontFamily: "Roboto", color: "#667085", fontSize: 13 },
  performanceValue: { fontFamily: "Roboto", color: "#263449", fontSize: 20, fontWeight: "700", marginTop: 3, fontVariant: ["tabular-nums"] },
  countPill: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 6, backgroundColor: "#E8F0FE" },
  countPillWarning: { backgroundColor: "#E8F0FE" }, countPillGood: { backgroundColor: "#E8F0FE" },
  countPillText: { fontFamily: "Roboto", fontSize: 12, fontWeight: "700" },
  countPillWarningText: { color: "#0875DF" }, countPillGoodText: { color: "#0875DF" },
  actionRow: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, borderTopWidth: 1, borderTopColor: "#D5DFEA" },
  actionMark: { width: 8, height: 8, borderRadius: 4 },
  actionMarkWarning: { backgroundColor: "#0875DF" }, actionMarkInfo: { backgroundColor: "#0875DF" },
  actionCopy: { flex: 1, minWidth: 0 }, actionTitle: { fontFamily: "Roboto", color: "#263449", fontSize: 14, fontWeight: "700" },
  allCaughtUp: { backgroundColor: "transparent", borderRadius: 0, paddingVertical: 10, paddingHorizontal: 0 },
  allCaughtUpTitle: { fontFamily: "Roboto", color: "#0875DF", fontSize: 12, fontWeight: "700" },
  allCaughtUpRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  product: { flexDirection: "row", alignItems: "center", gap: 9, paddingVertical: 11, borderTopWidth: 1, borderTopColor: "#D5DFEA" },
  productIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: "#E8F0FE", alignItems: "center", justifyContent: "center" },
  productIconText: { fontFamily: "Roboto", color: "#2767B7", fontSize: 16, fontWeight: "700" },
  recentProductImage: { width: 40, height: 40, borderRadius: 12 },
  healthSummary: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", marginTop: 14 },
  healthValue: { fontFamily: "Roboto", color: "#263449", fontSize: 30, fontWeight: "600" },
  healthPercent: { fontFamily: "Roboto", color: "#16834D", fontSize: 14, fontWeight: "700" },
  healthTrack: { height: 8, borderRadius: 5, overflow: "hidden", backgroundColor: "#E8EDF4", marginTop: 12 },
  healthFill: { height: 8, borderRadius: 5, backgroundColor: "#16A36A" },
  reputationFill: { height: 8, borderRadius: 5, backgroundColor: "#0875DF" },
  healthRow: { minHeight: 37, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderBottomWidth: 1, borderBottomColor: "#E7ECF2" },
  healthLabel: { flexDirection: "row", alignItems: "center", gap: 9 },
  healthBullet: { width: 8, height: 8, borderRadius: 4 },
  healthCount: { fontFamily: "Roboto", color: "#263449", fontSize: 14, fontWeight: "700", fontVariant: ["tabular-nums"] },
  healthAction: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, marginTop: 9 },
  reputationBadge: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6, backgroundColor: "#E8F0FE" },
  reputationBadgeText: { fontFamily: "Roboto", color: "#0875DF", fontSize: 11, fontWeight: "700" },
  reputationValueRow: { flexDirection: "row", alignItems: "baseline", gap: 5, marginTop: 15 },
  reputationValue: { fontFamily: "Roboto", color: "#263449", fontSize: 31, fontWeight: "600" },
  proActiveBadge: { backgroundColor: "#E8F0FE" },
  proPostponedBadge: { backgroundColor: "#E8F0FE" },
  productInfo: { flex: 1, minWidth: 0 }, productName: { fontFamily: "Roboto", color: "#2B394D", fontSize: 14, fontWeight: "700" },
  status: { fontFamily: "Roboto", overflow: "hidden", borderRadius: 6, paddingHorizontal: 8, paddingVertical: 5, fontSize: 11, fontWeight: "700", color: "#0875DF", backgroundColor: "#E8F0FE" },
  statusLive: { color: "#0875DF", backgroundColor: "#E8F0FE" }, statusRejected: { color: "#0875DF", backgroundColor: "#E8F0FE" }, statusPending: { color: "#0875DF", backgroundColor: "#E8F0FE" }, statusNeutral: { color: "#0875DF", backgroundColor: "#E8F0FE" },
  chevron: { fontFamily: "Roboto", color: "#8996A8", fontSize: 20 },
  emptyState: { backgroundColor: "#F7F9FC", borderRadius: 14, padding: 14 }, emptyTitle: { fontFamily: "Roboto", color: "#263449", fontSize: 15, fontWeight: "700" },
  search: { width: "100%", minHeight: 48, borderWidth: 1, borderColor: "#D5DFEA", borderRadius: 24, backgroundColor: "#F7FAFE", paddingHorizontal: 16, color: "#263449", marginTop: 5, fontFamily: "Roboto", fontSize: 14 },
  filters: { flexDirection: "row", gap: 7, paddingVertical: 8 },
  filter: { borderWidth: 1, borderColor: "#D5DFEA", borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: "#FFFFFF" },
  filterActive: { backgroundColor: "#E8F0FE", borderColor: "#E8F0FE" },
  filterText: { fontFamily: "Roboto", color: "#596A80", fontSize: 12, fontWeight: "600" }, filterTextActive: { color: "#174EA6" },
  inlineLoader: { marginVertical: 14 },
  filteredProduct: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 11, borderTopWidth: 1, borderTopColor: "#D5DFEA" },
  button: { alignSelf: "flex-start", marginTop: 5, minHeight: 44, borderRadius: 999, borderWidth: 0, borderColor: "#0875DF", backgroundColor: "#0875DF", alignItems: "center", justifyContent: "center", paddingHorizontal: 20, elevation: 0 },
  buttonText: { fontFamily: "Roboto", color: "#FFFFFF", fontSize: 14, fontWeight: "700", letterSpacing: 0.2, textAlign: "center" },
  toolRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 },
  toolCopy: { flex: 1, minWidth: 0 }, linkTitle: { fontFamily: "Roboto", color: "#2869B7", fontSize: 14, fontWeight: "700" },
  error: { fontFamily: "Roboto", marginTop: 12, padding: 12, borderRadius: 8, color: "#0875DF", backgroundColor: "#E8F0FE", fontSize: 13, lineHeight: 19 },
  errorBanner: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 12, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: "#C7D8F0", backgroundColor: "#E8F0FE" },
  errorBannerCopy: { flex: 1, minWidth: 0 },
  errorBannerTitle: { fontFamily: "Roboto", color: "#0875DF", fontSize: 13, fontWeight: "700" },
  errorBannerText: { fontFamily: "Roboto", color: "#174EA6", fontSize: 12, lineHeight: 18, marginTop: 3 },
  retryButton: { minHeight: 38, justifyContent: "center", paddingHorizontal: 14, borderRadius: 20, backgroundColor: "#0875DF" },
  retryButtonText: { fontFamily: "Roboto", color: "#FFFFFF", fontSize: 12, fontWeight: "700" },
  refreshNotice: { flexDirection: "row", alignItems: "center", gap: 9, paddingHorizontal: 4, paddingVertical: 8 },
  refreshNoticeText: { fontFamily: "Roboto", color: "#667085", fontSize: 12, fontWeight: "600" },
  modalBackdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(15,23,42,0.38)" },
  modalCard: { backgroundColor: "#FFFFFF", borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 20, paddingBottom: 28 },
  modalHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  modalTitle: { fontFamily: "Roboto", color: "#667085", fontSize: 12, fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.8 },
  modalClose: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  productHeading: { fontFamily: "Roboto", color: "#263449", fontSize: 21, fontWeight: "700", marginTop: 12 },
  detailStatus: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 18, paddingVertical: 10, borderTopWidth: 1, borderBottomWidth: 1, borderColor: "#D5DFEA" },
  detailLabel: { fontFamily: "Roboto", color: "#667085", fontSize: 12 },
  detailGrid: { flexDirection: "row", gap: 8, marginTop: 12 },
  detailMetric: { flex: 1, backgroundColor: "#F7F9FC", borderRadius: 8, paddingVertical: 10, paddingHorizontal: 9 },
  detailValue: { fontFamily: "Roboto", color: "#263449", fontSize: 17, fontWeight: "700" },
  cancel: { alignItems: "center", padding: 12, marginTop: 4 },
});