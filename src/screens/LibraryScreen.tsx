import React, { useCallback, useEffect, useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import { ActivityIndicator, Image, Linking, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";

import type { Listing } from "../shared/mas-core";
import { isSupabaseConfigured, supabase } from "../lib/supabase";
import { Alert } from "../components/MasAlertHost";
import { MasBannerAd } from "../components/MasAds";

const BLUE = "#0B57D0";
const FEATURED = [
  { id: "1", label: "FEATURED", title: "Discover more\nin the store", text: "Explore useful apps and websites made for Malawi." },
  { id: "2", label: "MADE FOR MALAWI", title: "Local ideas.\nLocal solutions.", text: "Find digital products from developers in Malawi." },
  { id: "3", label: "YOUR LIBRARY", title: "Everything\nin one place", text: "Keep track of saved listings and your downloads." },
];
type Version = { id: string; version: string; file_url: string | null; created_at: string; status: string };
type LibraryListing = Listing & { listing_versions?: Version[] };
type InstalledRow = { id: string; listing_id: string; installed_version_id: string | null; installed_at: string; listings: LibraryListing | null };
type SavedRow = { listing_id: string; created_at: string; listings: Listing | null };
type HistoryRow = { id: string; created_at: string; listings: Listing | null };
type Tab = "installed" | "saved" | "history";

export default function LibraryScreen() {
  const [tab, setTab] = useState<Tab>("installed");
  const [userId, setUserId] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState("");
  const [installed, setInstalled] = useState<InstalledRow[]>([]);
  const [saved, setSaved] = useState<SavedRow[]>([]);
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [downloadedUpdates, setDownloadedUpdates] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      if (!isSupabaseConfigured) {
        setUserId(null);
        setUserEmail("");
        setInstalled([]);
        setSaved([]);
        setHistory([]);
        setError("MAS account services are not configured in this build.");
        return;
      }
      const { data: auth, error: authError } = await supabase.auth.getSession();
      if (authError) throw authError;
      const id = auth.session?.user?.id ?? null;
      if (!id) {
        setUserId(null);
        setUserEmail("");
        setInstalled([]);
        setSaved([]);
        setHistory([]);
        return;
      }
      setUserId(id);
      setUserEmail(auth.session?.user?.email ?? "");
      const [installedResult, savedResult, historyResult] = await Promise.all([
        supabase.from("installed_apps").select("id,listing_id,installed_version_id,installed_at,updated_at,listings(*,listing_versions(*))").eq("user_id", id).order("updated_at", { ascending: false }),
        supabase.from("wishlist").select("listing_id,created_at,listings(*)").eq("user_id", id).order("created_at", { ascending: false }),
        supabase.from("install_events").select("id,created_at,listings(*)").eq("user_id", id).order("created_at", { ascending: false }).limit(100),
      ]);
      const firstError = installedResult.error || savedResult.error || historyResult.error;
      if (firstError) throw firstError;
      setInstalled((installedResult.data ?? []) as unknown as InstalledRow[]);
      setSaved((savedResult.data ?? []) as unknown as SavedRow[]);
      setHistory((historyResult.data ?? []) as unknown as HistoryRow[]);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load your library. Check your connection and retry.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (!userId) return;
    const channel = supabase.channel("mas-native-library-" + userId)
      .on("postgres_changes", { event: "*", schema: "public", table: "wishlist", filter: "user_id=eq." + userId }, () => { void load(); })
      .on("postgres_changes", { event: "*", schema: "public", table: "installed_apps", filter: "user_id=eq." + userId }, () => { void load(); })
      .on("postgres_changes", { event: "*", schema: "public", table: "install_events", filter: "user_id=eq." + userId }, () => { void load(); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [userId, load]);

  const performRemoveSaved = async (listingId: string) => {
    if (!userId) return;
    setBusyId(listingId); setError(""); setNotice("");
    try {
      const { error: requestError } = await supabase.from("wishlist").delete().eq("user_id", userId).eq("listing_id", listingId);
      if (requestError) throw requestError;
      setNotice("Listing removed from your saved items.");
      await load();
    } catch (removeError) {
      setError(removeError instanceof Error ? removeError.message : "Could not remove this saved listing.");
    } finally {
      setBusyId(null);
    }
  };

  const removeSaved = (listingId: string) => {
    Alert.alert("Remove saved listing?", "This listing will be removed from your saved items.", [
      { text: "Cancel", style: "cancel" },
      { text: "Remove", style: "destructive", onPress: () => { void performRemoveSaved(listingId); } },
    ]);
  };

  const performRemoveInstalled = async (rowId: string) => {
    if (!userId) return;
    setBusyId(rowId); setError(""); setNotice("");
    try {
      const { error: requestError } = await supabase.from("installed_apps").delete().eq("id", rowId).eq("user_id", userId);
      if (requestError) throw requestError;
      setNotice("Listing removed from your Installed library.");
      await load();
    } catch (removeError) {
      setError(removeError instanceof Error ? removeError.message : "Could not remove this installed listing.");
    } finally {
      setBusyId(null);
    }
  };

  const removeInstalled = (rowId: string) => {
    Alert.alert("Remove from library?", "This only removes the listing from your MAS library. It does not uninstall the app from your device.", [
      { text: "Cancel", style: "cancel" },
      { text: "Remove", style: "destructive", onPress: () => { void performRemoveInstalled(rowId); } },
    ]);
  };

  const download = async (path: string | null, slug: string, version?: string, kind?: string) => {
    if (!path) throw new Error("This product does not have an approved downloadable package yet.");
    const extension = kind === "app" ? "apk" : "zip";
    const { data, error: signError } = await supabase.storage.from("app-assets").createSignedUrl(path, 3600, { download: `${slug}${version ? `-${version}` : ""}.${extension}` });
    if (signError || !data?.signedUrl) throw new Error("Could not create a secure download link. Try again.");
    await Linking.openURL(data.signedUrl);
  };

  const downloadUpdate = async (row: InstalledRow, version: Version) => {
    setBusyId(row.id); setError("");
    try {
      await download(version.file_url, row.listings?.slug ?? "mas-app", version.version, row.listings?.kind);
      const { error: eventError } = await supabase.rpc("register_install", { _listing_id: row.listing_id, _device: "Android" });
      setDownloadedUpdates((current) => ({ ...current, [row.id]: version.id }));
      await load();
      setNotice(eventError
        ? "Update download opened, but MAS could not record the download activity. Install it from Downloads, then confirm the version below."
        : "Update download opened. Install it from Downloads, then confirm the version below.");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not open the update download."); }
    finally { setBusyId(null); }
  };

  const confirmUpdate = async (row: InstalledRow, version: Version) => {
    if (!userId || downloadedUpdates[row.id] !== version.id) return;
    setBusyId(row.id); setError("");
    const { error: updateError } = await supabase.from("installed_apps").update({ installed_version_id: version.id }).eq("id", row.id).eq("user_id", userId);
    if (updateError) setError(updateError.message);
    else {
      setDownloadedUpdates((current) => { const next = { ...current }; delete next[row.id]; return next; });
      setNotice("Installed version updated in your MAS library.");
      await load();
    }
    setBusyId(null);
  };

  return <ScrollView showsVerticalScrollIndicator={false} style={styles.root} contentContainerStyle={styles.content}>
    <Text style={styles.heading}>My library</Text>
    <Text style={styles.subtitle}>Manage installed apps, saved listings and your download history.</Text>

    <View style={styles.tabs}>{(["installed", "saved", "history"] as Tab[]).map((value) => <TouchableOpacity key={value} onPress={() => setTab(value)} style={[styles.tab, tab === value && styles.tabActive]}><View style={styles.tabContent}><Ionicons name={value === "installed" ? "download-outline" : value === "saved" ? "bookmark-outline" : "time-outline"} size={17} color={tab === value ? BLUE : "#5F6368"} /><Text style={[styles.tabText, tab === value && styles.tabTextActive]}>{value === "installed" ? "Installed" : value === "saved" ? "Saved" : "History"}</Text></View></TouchableOpacity>)}</View>

    <View style={styles.welcome}>
      <View style={styles.welcomeCopy}>
        <Text style={styles.greeting}>Hi there 👋</Text>
        <Text style={styles.email}>{userEmail ? `Signed in as ${userEmail}` : "Your MAS library"}</Text>
        <View style={styles.signedIn}><View style={styles.statusDot} /><Text style={styles.statusText}>{userId ? "Account connected" : "Your library"}</Text></View>
      </View>
      <View style={styles.mascotBackdrop}>
        <Image source={require("../../assets/Dofoto_20261226_181147804.png")} style={styles.mascot} resizeMode="contain" />
      </View>
    </View>

    {loading ? <ActivityIndicator color={BLUE} style={{ marginTop: 28 }} /> : null}
    {!loading && !userId ? <View style={styles.empty}><Text style={styles.title}>Your library</Text><Text style={styles.subtitle}>Sign in to your MAS account to sync installed apps, saved listings and download history.</Text></View> : null}
    {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    {notice ? <Text accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text> : null}

    {!loading && userId && tab === "installed" && installed.length === 0 ? <Empty text="Apps you install will appear here." /> : null}
    {!loading && userId && tab === "installed" ? installed.map((row) => {
      const product = row.listings;
      if (!product) return null;
      const latest = [...(product.listing_versions ?? [])].filter((v) => ["released", "published"].includes(v.status)).sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
      const updateAvailable = Boolean(latest && latest.id !== row.installed_version_id);
      return <View style={styles.listingRow} key={row.id}>
        <View style={styles.listingIcon}><Ionicons name={product.kind === "app" ? "phone-portrait-outline" : "globe-outline"} size={25} color={BLUE} /></View>
        <View style={styles.listingInfo}>
          <Text style={styles.title}>{product.name}</Text>
          <Text style={styles.subtitle}>{product.kind} · Installed {new Date(row.installed_at).toLocaleDateString()}</Text>
          <Text style={[styles.versionStatus, updateAvailable && styles.updateStatus]}>{updateAvailable ? `Update available · version ${latest?.version}` : "Up to date"}</Text>
        </View>
        <View style={styles.rowActions}>
          {updateAvailable && latest ? <>
            <Button label={busyId === row.id ? "Opening…" : "Update"} disabled={Boolean(busyId)} onPress={() => void downloadUpdate(row, latest)} />
            {downloadedUpdates[row.id] === latest.id ? <Button label="I installed it" disabled={Boolean(busyId)} secondary onPress={() => void confirmUpdate(row, latest)} /> : null}
          </> : <Button label="Download again" secondary disabled={Boolean(busyId)} onPress={() => { setBusyId(row.id); void download(latest?.file_url ?? null, product.slug, latest?.version, product.kind).catch((e) => setError(e instanceof Error ? e.message : "Download failed.")).finally(() => setBusyId(null)); }} />}
          <Button label="Remove" secondary disabled={Boolean(busyId)} onPress={() => void removeInstalled(row.id)} />
        </View>
      </View>;
    }) : null}

    {!loading && userId && tab === "saved" && saved.length === 0 ? <Empty text="Save any listing to find it here later." /> : null}
    {!loading && userId && tab === "saved" ? saved.map((row) => row.listings ? <View style={styles.listingRow} key={row.listing_id}>
      <View style={styles.listingIcon}><Ionicons name="bookmark-outline" size={24} color={BLUE} /></View>
      <View style={styles.listingInfo}><Text style={styles.title}>{row.listings.name}</Text><Text style={styles.subtitle}>{row.listings.kind} · {row.listings.category}</Text></View>
      <Button label={busyId === row.listing_id ? "Removing…" : "Remove"} secondary disabled={Boolean(busyId)} onPress={() => void removeSaved(row.listing_id)} />
    </View> : null) : null}

    {!loading && userId && tab === "history" && history.length === 0 ? <Empty text="Downloads you make will show up here." /> : null}
    {!loading && userId && tab === "history" ? history.map((row) => row.listings ? <View style={styles.historyRow} key={row.id}>
      <View style={styles.historyIcon}><Ionicons name="download-outline" size={19} color={BLUE} /></View>
      <View style={styles.listingInfo}><Text style={styles.title}>{row.listings.name}</Text><Text style={styles.subtitle}>{new Date(row.created_at).toLocaleString()}</Text></View>
    </View> : null) : null}

    <View style={styles.featuredHeader}><Text style={styles.featuredHeading}>Explore MAS</Text><Text style={styles.featuredSubheading}>A little more to discover</Text></View>
    <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} style={styles.featuredScroller} contentContainerStyle={styles.featuredContent}>
      {FEATURED.map((item) => <View key={item.id} style={styles.banner}>
        <Text style={styles.bannerLabel}>{item.label}</Text>
        <Text style={styles.bannerTitle}>{item.title}</Text>
        <Text style={styles.bannerText}>{item.text}</Text>
      </View>)}
    </ScrollView>

    <TouchableOpacity onPress={() => void load()} style={styles.refresh}><Ionicons name="refresh-outline" size={17} color={BLUE} /><Text style={styles.refreshText}>Refresh library</Text></TouchableOpacity>
    <MasBannerAd />
  </ScrollView>;
}

function Empty({ text }: { text: string }) {
  return <View style={styles.empty}><Text style={styles.subtitle}>{text}</Text></View>;
}

function Button({ label, onPress, disabled, secondary }: { label: string; onPress: () => void; disabled?: boolean; secondary?: boolean }) {
  return (
    <TouchableOpacity accessibilityRole="button" accessibilityState={{ disabled: Boolean(disabled) }} disabled={disabled} onPress={onPress} style={[styles.button, secondary && styles.buttonSecondary, disabled && styles.disabled]}>
      <Text style={[styles.buttonText, secondary && styles.buttonTextSecondary]}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#FFFFFF" },
  content: { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 28 },
  heading: { color: "#202124", fontSize: 28, fontWeight: "800", letterSpacing: -0.5 },
  subtitle: { color: "#5F6368", fontSize: 13, marginTop: 4, lineHeight: 19 },
  tabs: { flexDirection: "row", backgroundColor: "#EAF2FE", borderRadius: 28, padding: 5, marginTop: 18 },
  tab: { flex: 1, minHeight: 42, alignItems: "center", justifyContent: "center", paddingVertical: 9, borderRadius: 23 },
  tabActive: { backgroundColor: "#FFFFFF" },
  tabContent: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5 },
  tabText: { color: "#5F6368", fontSize: 12, fontWeight: "700" },
  tabTextActive: { color: "#202124" },
  welcome: { minHeight: 132, flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 18, marginBottom: 10, paddingLeft: 15, paddingRight: 5, backgroundColor: "#EAF2FE", borderRadius: 18, overflow: "hidden" },
  welcomeCopy: { flex: 1, paddingVertical: 14 },
  greeting: { color: "#172B4D", fontSize: 19, fontWeight: "800" },
  email: { color: "#5F6368", fontSize: 11, marginTop: 5, maxWidth: 185 },
  signedIn: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 9 },
  statusDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: "#188038" },
  statusText: { color: "#188038", fontSize: 11, fontWeight: "700" },
  mascotBackdrop: { width: 148, height: 132, alignSelf: "stretch", alignItems: "center", justifyContent: "center", overflow: "visible" },
  mascot: { width: 160, height: 136 },
  listingRow: { flexDirection: "row", alignItems: "center", gap: 11, paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: "#E8EAED" },
  listingIcon: { width: 52, height: 52, borderRadius: 13, backgroundColor: "#E8F0FE", alignItems: "center", justifyContent: "center", flexShrink: 0 },
  listingInfo: { flex: 1, minWidth: 0 },
  title: { color: "#202124", fontSize: 14, fontWeight: "700" },
  versionStatus: { color: "#188038", fontSize: 11, marginTop: 4, fontWeight: "600" },
  updateStatus: { color: "#1A73E8" },
  rowActions: { alignItems: "flex-end", gap: 5 },
  historyRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: "#E8EAED" },
  historyIcon: { width: 38, height: 38, borderRadius: 19, backgroundColor: "#E8F0FE", alignItems: "center", justifyContent: "center" },
  button: { minHeight: 34, borderRadius: 18, borderWidth: 1, borderColor: BLUE, backgroundColor: BLUE, alignItems: "center", justifyContent: "center", paddingHorizontal: 12 },
  buttonSecondary: { backgroundColor: "#FFFFFF", borderColor: "#D2E3FC" },
  buttonText: { color: "#FFFFFF", fontSize: 11, fontWeight: "700", textAlign: "center" },
  buttonTextSecondary: { color: BLUE },
  disabled: { opacity: 0.55 },
  empty: { backgroundColor: "#F8FAFF", padding: 18, marginTop: 14, borderRadius: 14 },
  error: { marginTop: 12, padding: 10, backgroundColor: "#FFF7ED", color: "#9A3412", borderRadius: 9, fontSize: 12 },
  notice: { marginTop: 12, padding: 10, backgroundColor: "#EAF5EE", color: "#137333", borderRadius: 9, fontSize: 12 },
  featuredHeader: { marginTop: 25, marginBottom: 10 },
  featuredHeading: { color: "#202124", fontSize: 18, fontWeight: "800" },
  featuredSubheading: { color: "#5F6368", fontSize: 12, marginTop: 3 },
  featuredScroller: { marginHorizontal: -18 },
  featuredContent: { paddingHorizontal: 18, gap: 10 },
  banner: { width: 290, minHeight: 168, backgroundColor: "#1A5FD0", borderRadius: 17, padding: 19, justifyContent: "center" },
  bannerLabel: { color: "#D2E3FC", fontSize: 10, fontWeight: "800", letterSpacing: 1 },
  bannerTitle: { color: "#FFFFFF", fontSize: 25, fontWeight: "800", marginTop: 8, lineHeight: 29 },
  bannerText: { color: "#E8F0FE", fontSize: 12, marginTop: 7, lineHeight: 17 },
  refresh: { minHeight: 44, flexDirection: "row", gap: 6, paddingHorizontal: 14, alignItems: "center", justifyContent: "center", marginTop: 12 },
  refreshText: { color: BLUE, fontWeight: "700", fontSize: 12 }
});
