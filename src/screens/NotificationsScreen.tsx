import React, { useCallback, useEffect, useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { isSupabaseConfigured, supabase } from "../lib/supabase";
import { MasBannerAd } from "../components/MasAds";

type Notification = { id: string; title: string; body: string | null; read: boolean; created_at: string };

export default function NotificationsScreen({ scope = "user" }: { scope?: "user" | "developer" }) {
  const [userId, setUserId] = useState<string | null>(null);
  const [items, setItems] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const unreadCount = items.filter((item) => !item.read).length;
  const developerTheme = scope === "developer";
  const accentColor = developerTheme ? "#0875DF" : "#0B57D0";

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      if (!isSupabaseConfigured) {
        setError("MAS account services are not configured in this build.");
        return;
      }
      const { data: auth, error: authError } = await supabase.auth.getSession();
      if (authError) throw authError;
      const id = auth.session?.user?.id ?? null;
      if (!id) {
        setUserId(null);
        setItems([]);
        return;
      }
      setUserId(id);
      const { data, error: requestError } = await supabase
        .from("notifications")
        .select("id,title,body,read,created_at")
        .eq("user_id", id)
        .eq("scope", scope)
        .order("created_at", { ascending: false })
        .limit(50);
      if (requestError) throw requestError;
      setItems((data ?? []) as Notification[]);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load notifications. Check your connection and retry.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const markAllRead = async () => {
    if (!userId || !unreadCount || busy) return;
    setBusy(true);
    setError("");
    try {
      const { error: requestError } = await supabase
        .from("notifications")
        .update({ read: true })
        .eq("user_id", userId)
        .eq("scope", scope)
        .eq("read", false);
      if (requestError) throw requestError;
      setItems((current) => current.map((item) => ({ ...item, read: true })));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not update notifications.");
    } finally {
      setBusy(false);
    }
  };

  const dismiss = async (id: string) => {
    if (!userId || busy) return;
    setBusy(true);
    setError("");
    try {
      const { error: requestError } = await supabase
        .from("notifications")
        .delete()
        .eq("id", id)
        .eq("user_id", userId)
        .eq("scope", scope);
      if (requestError) throw requestError;
      setItems((current) => current.filter((item) => item.id !== id));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not dismiss this notification.");
    } finally {
      setBusy(false);
    }
  };

  const heading = scope === "developer" ? "Developer notifications" : "Notifications";
  const subtitle = scope === "developer"
    ? "Publishing, verification, product reviews and developer account alerts."
    : "Store, account and marketplace alerts.";

  return (
    <ScrollView
      showsVerticalScrollIndicator={false}
      style={[styles.root, developerTheme && styles.developerRoot]}
      contentContainerStyle={[styles.content, developerTheme && styles.developerContent]}
    >
      <View style={styles.headingRow}>
        <View style={styles.headingCopy}>
          <Text style={styles.heading}>{heading}</Text>
          <Text style={styles.subtitle}>{subtitle}</Text>
          {unreadCount > 0 && !loading ? (
            <Text style={styles.unreadSummary}>{unreadCount} unread {unreadCount === 1 ? "notification" : "notifications"}</Text>
          ) : null}
        </View>
        <TouchableOpacity
          accessibilityRole="button"
          disabled={busy || unreadCount === 0}
          onPress={() => void markAllRead()}
          style={[styles.markButton, developerTheme && styles.developerMarkButton, (busy || unreadCount === 0) && styles.disabled]}
        >
          <Ionicons name="checkmark-done-outline" size={15} color={accentColor} /><Text style={[styles.markText, developerTheme && styles.developerMarkText]}>{busy ? "Please wait…" : "Mark all read"}</Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={styles.loading}><ActivityIndicator color={accentColor} /><Text style={[styles.stateText, developerTheme && styles.developerMuted]}>Loading notifications…</Text></View>
      ) : null}

      {error ? (
        <View style={[styles.errorCard, developerTheme && styles.developerErrorCard]}>
          <Text accessibilityRole="alert" style={[styles.error, developerTheme && styles.developerErrorText]}>{error}</Text>
          <TouchableOpacity accessibilityRole="button" disabled={loading} onPress={() => void load()} style={[styles.retryButton, developerTheme && styles.developerPrimaryButton]}>
            <Text style={styles.retryText}>Try again</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {!loading && !error && !userId ? <Empty text="Sign in to view notifications for your account." developerTheme={developerTheme} /> : null}
      {!loading && !error && userId && !items.length ? <Empty text="Nothing here yet." developerTheme={developerTheme} /> : null}

      {!loading && items.map((item) => (
        <View key={item.id} style={[styles.card, developerTheme && styles.developerCard, !item.read && styles.unreadCard]}>
          <View style={styles.cardBody}>
            <View style={styles.titleRow}>
              <Text style={[styles.title, developerTheme && styles.developerTitle]}>{item.title}</Text>
              {!item.read ? <View style={[styles.newBadge, developerTheme && styles.developerBadge]}><Text style={[styles.newBadgeText, developerTheme && styles.developerBadgeText]}>NEW</Text></View> : null}
            </View>
            {item.body ? <Text style={[styles.body, developerTheme && styles.developerMuted]}>{item.body}</Text> : null}
            <Text style={[styles.date, developerTheme && styles.developerMuted]}>{new Date(item.created_at).toLocaleString()}</Text>
          </View>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={`Dismiss notification: ${item.title}`}
            disabled={busy}
            onPress={() => void dismiss(item.id)}
            style={styles.dismiss}
          >
            <Ionicons name="close" size={18} color={accentColor} />
          </TouchableOpacity>
        </View>
      ))}
      <TouchableOpacity accessibilityRole="button" disabled={loading || busy} onPress={() => void load()} style={styles.refresh}>
        <Ionicons name="refresh-outline" size={16} color={accentColor} /><Text style={[styles.refreshText, developerTheme && styles.developerMarkText]}>Refresh notifications</Text>
      </TouchableOpacity>
      {scope === "user" ? <MasBannerAd /> : null}
    </ScrollView>
  );
}

function Empty({ text, developerTheme = false }: { text: string; developerTheme?: boolean }) {
  return (
    <View style={styles.empty}>
      <Ionicons name="notifications-off-outline" size={22} color={developerTheme ? "#667085" : "#444746"} />
      <Text style={[styles.emptyTitle, developerTheme && styles.developerTitle]}>You're all caught up</Text>
      <Text style={[styles.emptyText, developerTheme && styles.developerMuted]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#FFFFFF" },
  content: { padding: 16, paddingBottom: 32 },
  headingRow: { flexDirection: "row", alignItems: "flex-start", gap: 12, justifyContent: "space-between", marginBottom: 18 },
  headingCopy: { flex: 1, minWidth: 0 },
  heading: { color: "#1F1F1F", fontSize: 28, lineHeight: 36, fontWeight: "800", letterSpacing: -0.4 },
  subtitle: { color: "#444746", fontSize: 12, lineHeight: 18, marginTop: 5 },
  unreadSummary: { color: "#0B57D0", fontSize: 11, fontWeight: "700", marginTop: 8 },
  markButton: { flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#0B57D0", paddingHorizontal: 14, paddingVertical: 10, borderRadius: 999, minHeight: 44, justifyContent: "center" },
  markText: { color: "#0B57D0", fontSize: 11, fontWeight: "800" },
  loading: { minHeight: 130, alignItems: "center", justifyContent: "center", gap: 10, backgroundColor: "transparent" },
  stateText: { color: "#444746", fontSize: 12 },
  card: { flexDirection: "row", alignItems: "flex-start", gap: 12, backgroundColor: "#F8F9FA", borderWidth: 1, borderColor: "#DADCE0", borderRadius: 16, padding: 16, marginBottom: 10 },
  unreadCard: { backgroundColor: "#F8F9FA" },
  cardBody: { flex: 1, minWidth: 0 },
  titleRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 7 },
  title: { color: "#1F1F1F", fontSize: 14, lineHeight: 20, fontWeight: "800", flexShrink: 1 },
  newBadge: { backgroundColor: "#E7F3FF", borderRadius: 5, paddingHorizontal: 6, paddingVertical: 3 },
  newBadgeText: { color: "#0866FF", fontSize: 9, fontWeight: "700", letterSpacing: 0.4 },
  body: { color: "#444746", fontSize: 12, lineHeight: 19, marginTop: 7 },
  date: { color: "#444746", fontSize: 10, lineHeight: 15, marginTop: 8 },
  dismiss: { width: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  dismissText: { color: "#0B57D0", fontSize: 11, fontWeight: "800" },
  empty: { backgroundColor: "transparent", paddingHorizontal: 24, paddingVertical: 34, alignItems: "center", marginTop: 4 },
  emptyTitle: { color: "#1F1F1F", fontSize: 15, fontWeight: "800" },
  emptyText: { color: "#444746", fontSize: 12, lineHeight: 18, textAlign: "center", marginTop: 6 },
  errorCard: { backgroundColor: "#E7F3FF", borderWidth: 1, borderColor: "#AECBFA", borderRadius: 12, padding: 13, marginBottom: 12 },
  error: { color: "#0866FF", fontSize: 12, lineHeight: 18 },
  retryButton: { alignSelf: "flex-start", marginTop: 10, minHeight: 48, borderRadius: 8, borderWidth: 1, borderColor: "#0B57D0", backgroundColor: "#0B57D0", alignItems: "center", justifyContent: "center", paddingHorizontal: 16, elevation: 2 },
  retryText: { color: "#FFFFFF", fontSize: 14, fontWeight: "800", letterSpacing: 0.2, textAlign: "center" },
  developerRoot: { backgroundColor: "#EEF5FD" },
  developerContent: { backgroundColor: "#FFFFFF", padding: 18 },
  developerTitle: { color: "#263449" },
  developerMuted: { color: "#667085" },
  developerMarkButton: { borderColor: "#D5DFEA", backgroundColor: "#EFF6FF" },
  developerMarkText: { color: "#0875DF" },
  developerCard: { backgroundColor: "#FFFFFF", borderColor: "#D5DFEA", borderRadius: 18 },
  developerBadge: { backgroundColor: "#E8F0FE" },
  developerBadgeText: { color: "#0875DF" },
  developerErrorCard: { backgroundColor: "#FFF7E8", borderColor: "#F1D39A" },
  developerErrorText: { color: "#9A5B00" },
  developerPrimaryButton: { backgroundColor: "#0875DF", borderColor: "#0875DF", borderRadius: 999 },
  disabled: { opacity: 0.45 },
  refresh: { minHeight: 44, flexDirection: "row", gap: 6, paddingHorizontal: 15, alignItems: "center", justifyContent: "center" },
  refreshText: { color: "#0B57D0", fontSize: 11, fontWeight: "700" },
});
