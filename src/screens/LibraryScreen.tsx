import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Linking, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { Listing } from "../shared/mas-core";
import { isSupabaseConfigured, supabase } from "../lib/supabase";

const BLUE = "#0B57D0";
type SavedRow = { listing_id: string; created_at: string; listings: Listing | null };
type HistoryRow = { id: string; listing_id: string; created_at: string; listings: Listing | null };
type Tab = "visited" | "saved" | "history";

export default function LibraryScreen() {
  const [tab, setTab] = useState<Tab>("visited");
  const [userId, setUserId] = useState<string | null>(null);
  const [saved, setSaved] = useState<SavedRow[]>([]);
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    if (!isSupabaseConfigured) {
      setUserId(null);
      setSaved([]);
      setHistory([]);
      setError("MAS account services are not configured in this build.");
      setLoading(false);
      return;
    }
    try {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!auth.user) {
        setUserId(null);
        setSaved([]);
        setHistory([]);
        setLoading(false);
        return;
      }
      const id = auth.user.id;
      setUserId(id);
      const [savedResult, historyResult] = await Promise.all([
        supabase.from("wishlist").select("listing_id,created_at,listings(*)").eq("user_id", id).order("created_at", { ascending: false }),
        supabase.from("install_events").select("id,listing_id,created_at,listings(*)").eq("user_id", id).order("created_at", { ascending: false }).limit(100),
      ]);
      if (savedResult.error) throw savedResult.error;
      if (historyResult.error) throw historyResult.error;
      setSaved((savedResult.data ?? []) as unknown as SavedRow[]);
      setHistory((historyResult.data ?? []) as unknown as HistoryRow[]);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load your MAS library.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const removeSaved = async (listingId: string) => {
    if (!userId) return;
    setBusyId(listingId);
    setError("");
    try {
      const { error: requestError } = await supabase.from("wishlist").delete().eq("user_id", userId).eq("listing_id", listingId);
      if (requestError) throw requestError;
      await load();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not remove this saved website.");
    } finally {
      setBusyId(null);
    }
  };

  const openWebsite = async (listing: Listing) => {
    if (!listing.website_url || !/^https:\/\//i.test(listing.website_url)) {
      setError("This website does not have a valid secure HTTPS address.");
      return;
    }
    setBusyId(listing.id);
    setError("");
    try {
      await Linking.openURL(listing.website_url);
    } catch (openError) {
      setError(openError instanceof Error ? openError.message : "Could not open this website.");
    } finally {
      setBusyId(null);
    }
  };

  const visitedWebsites = useMemo(() => {
    const unique = new Map<string, HistoryRow>();
    for (const row of history) {
      if (row.listings?.kind === "website" && !unique.has(row.listing_id)) unique.set(row.listing_id, row);
    }
    return Array.from(unique.values());
  }, [history]);
  const savedWebsites = useMemo(() => saved.filter((row) => row.listings?.kind === "website"), [saved]);
  const websiteHistory = useMemo(() => history.filter((row) => row.listings?.kind === "website"), [history]);

  const tabs: { value: Tab; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
    { value: "visited", label: "Visited", icon: "globe-outline" },
    { value: "saved", label: "Saved", icon: "bookmark-outline" },
    { value: "history", label: "History", icon: "time-outline" },
  ];

  return <ScrollView showsVerticalScrollIndicator={false} style={styles.root} contentContainerStyle={styles.content}>
    <Text style={styles.heading}>My library</Text>
    <Text style={styles.subtitle}>Your saved websites and browsing activity on MAS.</Text>
    <View style={styles.tabs}>{tabs.map((item) => <TouchableOpacity key={item.value} accessibilityRole="tab" accessibilityState={{ selected: tab === item.value }} onPress={() => setTab(item.value)} style={[styles.tab, tab === item.value && styles.tabActive]}>
      <View style={styles.tabContent}><Ionicons name={item.icon} size={16} color={tab === item.value ? "#1A73E8" : "#444746"} /><Text style={[styles.tabText, tab === item.value && styles.tabTextActive]}>{item.label}</Text></View>
    </TouchableOpacity>)}</View>
    {loading ? <ActivityIndicator color={BLUE} style={{ marginTop: 28 }} /> : null}
    {!loading && !userId ? <Empty title="Sign in to view your library" text="Your saved websites and visit history are linked to your MAS account." /> : null}
    {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}

    {!loading && userId && tab === "visited" && !visitedWebsites.length ? <Empty title="No websites visited yet" text="Websites you open from MAS will appear here." /> : null}
    {!loading && userId && tab === "visited" ? visitedWebsites.map((row) => row.listings ? <View style={styles.card} key={row.listing_id}>
      <Text style={styles.title}>{row.listings.name}</Text>
      <Text style={styles.meta}>Website · {row.listings.category} · Last visited {new Date(row.created_at).toLocaleDateString()}</Text>
      <Button label={busyId === row.listing_id ? "Opening…" : "Open website"} disabled={Boolean(busyId)} onPress={() => void openWebsite(row.listings!)} />
    </View> : null) : null}

    {!loading && userId && tab === "saved" && !savedWebsites.length ? <Empty title="No saved websites yet" text="Save a website from its details page to find it here." /> : null}
    {!loading && userId && tab === "saved" ? savedWebsites.map((row) => row.listings ? <View style={styles.card} key={row.listing_id}>
      <Text style={styles.title}>{row.listings.name}</Text>
      <Text style={styles.meta}>Website · {row.listings.category}</Text>
      <View style={styles.actions}>
        <Button label="Open website" disabled={Boolean(busyId)} onPress={() => void openWebsite(row.listings!)} />
        <Button label={busyId === row.listing_id ? "Removing…" : "Remove saved website"} secondary disabled={Boolean(busyId)} onPress={() => void removeSaved(row.listing_id)} />
      </View>
    </View> : null) : null}

    {!loading && userId && tab === "history" && !websiteHistory.length ? <Empty title="No website history yet" text="Your website visits from MAS will appear here." /> : null}
    {!loading && userId && tab === "history" ? websiteHistory.map((row) => row.listings ? <View style={styles.historyRow} key={row.id}>
      <View style={styles.historyCopy}><Text style={styles.title}>{row.listings.name}</Text><Text style={styles.meta}>Website visit · {new Date(row.created_at).toLocaleString()}</Text></View>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Open ${row.listings.name}`} onPress={() => void openWebsite(row.listings!)} style={styles.openIcon}><Ionicons name="open-outline" size={18} color={BLUE} /></TouchableOpacity>
    </View> : null) : null}

    <TouchableOpacity accessibilityRole="button" disabled={loading || Boolean(busyId)} onPress={() => void load()} style={styles.refresh}>
      <Ionicons name="refresh-outline" size={16} color={BLUE} /><Text style={styles.refreshText}>Refresh library</Text>
    </TouchableOpacity>
  </ScrollView>;
}

function Empty({ title, text }: { title: string; text: string }) {
  return <View style={styles.empty}><Ionicons name="globe-outline" size={24} color="#5F6368" /><Text style={styles.emptyTitle}>{title}</Text><Text style={styles.emptyText}>{text}</Text></View>;
}
function Button({ label, onPress, disabled, secondary }: { label: string; onPress: () => void; disabled?: boolean; secondary?: boolean }) {
  return <TouchableOpacity accessibilityRole="button" onPress={onPress} disabled={disabled} style={[styles.button, secondary && styles.buttonSecondary, disabled && styles.disabled]}><Text style={[styles.buttonText, secondary && styles.buttonTextSecondary]}>{label}</Text></TouchableOpacity>;
}
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#FFFFFF" }, content: { padding: 16, paddingBottom: 104 },
  heading: { color: "#1F1F1F", fontSize: 24, fontWeight: "800" }, subtitle: { color: "#444746", fontSize: 12, marginTop: 5, lineHeight: 18 },
  tabs: { flexDirection: "row", backgroundColor: "#EAF0F8", borderRadius: 999, padding: 4, marginTop: 16 },
  tab: { flex: 1, minHeight: 44, alignItems: "center", justifyContent: "center", paddingVertical: 10, borderRadius: 999 }, tabActive: { backgroundColor: "#FFFFFF" },
  tabContent: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5 }, tabText: { color: "#444746", fontSize: 12, fontWeight: "700" }, tabTextActive: { color: "#1A73E8" },
  card: { backgroundColor: "#FFFFFF", borderRadius: 14, padding: 15, marginTop: 12, borderWidth: 1, borderColor: "#DADCE0" },
  title: { color: "#1F1F1F", fontSize: 14, fontWeight: "700", textAlign: "left" }, meta: { color: "#5F6368", fontSize: 12, lineHeight: 18, marginTop: 5 },
  actions: { gap: 8, marginTop: 12 }, button: { minHeight: 46, borderRadius: 999, backgroundColor: BLUE, alignItems: "center", justifyContent: "center", paddingHorizontal: 16 },
  buttonSecondary: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: BLUE }, buttonText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" }, buttonTextSecondary: { color: BLUE }, disabled: { opacity: 0.65 },
  historyRow: { minHeight: 68, flexDirection: "row", alignItems: "center", borderBottomWidth: 1, borderBottomColor: "#E8EAED", paddingVertical: 10 }, historyCopy: { flex: 1, minWidth: 0 }, openIcon: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  empty: { backgroundColor: "#F8F9FA", borderRadius: 14, padding: 20, marginTop: 14, alignItems: "center" }, emptyTitle: { color: "#1F1F1F", fontSize: 15, fontWeight: "700", marginTop: 8 }, emptyText: { color: "#5F6368", fontSize: 12, lineHeight: 18, textAlign: "center", marginTop: 5 },
  error: { marginTop: 12, padding: 10, backgroundColor: "#FFF7ED", color: "#9A3412", borderRadius: 9, fontSize: 12 },
  refresh: { minHeight: 44, flexDirection: "row", gap: 6, paddingHorizontal: 14, alignItems: "center", justifyContent: "center", marginTop: 14 }, refreshText: { color: BLUE, fontWeight: "700", fontSize: 12 },
});
