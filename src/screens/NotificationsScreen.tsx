import React, { useCallback, useEffect, useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { isSupabaseConfigured, supabase } from "../lib/supabase";

type Notification = { id: string; title: string; body: string | null; read: boolean; created_at: string };

export default function NotificationsScreen({ scope = "user" }: { scope?: "user" | "developer" }) {
  const [userId, setUserId] = useState<string | null>(null);
  const [items, setItems] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const unreadCount = items.filter((item) => !item.read).length;

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    if (!isSupabaseConfigured) {
      setLoading(false);
      setError("MAS account services are not configured in this build.");
      return;
    }
    const { data: auth, error: authError } = await supabase.auth.getUser();
    if (authError) {
      setError(authError.message);
      setLoading(false);
      return;
    }
    if (!auth.user) {
      setUserId(null);
      setItems([]);
      setLoading(false);
      return;
    }
    setUserId(auth.user.id);
    const { data, error: requestError } = await supabase
      .from("notifications")
      .select("id,title,body,read,created_at")
      .eq("user_id", auth.user.id)
      .eq("scope", scope)
      .order("created_at", { ascending: false })
      .limit(50);
    if (requestError) setError(requestError.message);
    else setItems((data ?? []) as Notification[]);
    setLoading(false);
  }, [scope]);

  useEffect(() => { void load(); }, [load]);

  const markAllRead = async () => {
    if (!userId || !unreadCount) return;
    setBusy(true);
    setError("");
    const { error: requestError } = await supabase
      .from("notifications")
      .update({ read: true })
      .eq("user_id", userId)
      .eq("scope", scope)
      .eq("read", false);
    if (requestError) setError(requestError.message);
    else setItems((current) => current.map((item) => ({ ...item, read: true })));
    setBusy(false);
  };

  const dismiss = async (id: string) => {
    if (!userId) return;
    setBusy(true);
    setError("");
    const { error: requestError } = await supabase
      .from("notifications")
      .delete()
      .eq("id", id)
      .eq("user_id", userId)
      .eq("scope", scope);
    if (requestError) setError(requestError.message);
    else setItems((current) => current.filter((item) => item.id !== id));
    setBusy(false);
  };

  const heading = scope === "developer" ? "Developer notifications" : "Notifications";
  const subtitle = scope === "developer"
    ? "Publishing, verification, product reviews and developer account alerts."
    : "Store, account and marketplace alerts.";

  return (
    <ScrollView
      showsVerticalScrollIndicator={false}
      style={styles.root}
      contentContainerStyle={styles.content}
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
          style={[styles.markButton, (busy || unreadCount === 0) && styles.disabled]}
        >
          <Ionicons name="checkmark-done-outline" size={15} color="#0B57D0" /><Text style={styles.markText}>{busy ? "Please wait…" : "Mark all read"}</Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={styles.loading}><ActivityIndicator color="#0B57D0" /><Text style={styles.stateText}>Loading notifications…</Text></View>
      ) : null}

      {error ? (
        <View style={styles.errorCard}>
          <Text accessibilityRole="alert" style={styles.error}>{error}</Text>
          <TouchableOpacity accessibilityRole="button" disabled={loading} onPress={() => void load()} style={styles.retryButton}>
            <Text style={styles.retryText}>Try again</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {!loading && !error && !userId ? <Empty text="Sign in to view notifications for your account." /> : null}
      {!loading && !error && userId && !items.length ? <Empty text="Nothing here yet." /> : null}

      {!loading && items.map((item) => (
        <View key={item.id} style={[styles.card, !item.read && styles.unreadCard]}>
          <View style={styles.cardBody}>
            <View style={styles.titleRow}>
              <Text style={styles.title}>{item.title}</Text>
              {!item.read ? <View style={styles.newBadge}><Text style={styles.newBadgeText}>NEW</Text></View> : null}
            </View>
            {item.body ? <Text style={styles.body}>{item.body}</Text> : null}
            <Text style={styles.date}>{new Date(item.created_at).toLocaleString()}</Text>
          </View>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={`Dismiss notification: ${item.title}`}
            disabled={busy}
            onPress={() => void dismiss(item.id)}
            style={styles.dismiss}
          >
            <Ionicons name="close" size={18} color="#0B57D0" />
          </TouchableOpacity>
        </View>
      ))}
      <TouchableOpacity accessibilityRole="button" disabled={loading || busy} onPress={() => void load()} style={styles.refresh}>
        <Ionicons name="refresh-outline" size={16} color="#0B57D0" /><Text style={styles.refreshText}>Refresh notifications</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <View style={styles.empty}>
      <Ionicons name="notifications-off-outline" size={22} color="#444746" />
      <Text style={styles.emptyTitle}>You're all caught up</Text>
      <Text style={styles.emptyText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#FFFFFF" },
  content: { padding: 16, paddingBottom: 32 },
  headingRow: { flexDirection: "row", alignItems: "flex-start", gap: 12, justifyContent: "space-between", marginBottom: 18 },
  headingCopy: { flex: 1, minWidth: 0 },
  heading: { color: "#1F1F1F", fontFamily: "Roboto", fontSize: 28, lineHeight: 36, fontWeight: "600", letterSpacing: -0.4 },
  subtitle: { color: "#444746", fontFamily: "Roboto", fontSize: 12, lineHeight: 18, marginTop: 5 },
  unreadSummary: { color: "#0B57D0", fontFamily: "Roboto", fontSize: 11, fontWeight: "600", marginTop: 8 },
  markButton: { flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#0B57D0", paddingHorizontal: 14, paddingVertical: 10, borderRadius: 999, minHeight: 44, justifyContent: "center" },
  markText: { color: "#0B57D0", fontFamily: "Roboto", fontSize: 11, fontWeight: "600" },
  loading: { minHeight: 130, alignItems: "center", justifyContent: "center", gap: 10, backgroundColor: "transparent" },
  stateText: { color: "#444746", fontFamily: "Roboto", fontSize: 12 },
  card: { flexDirection: "row", alignItems: "flex-start", gap: 12, backgroundColor: "#F8F9FA", borderWidth: 1, borderColor: "#DADCE0", borderRadius: 16, padding: 16, marginBottom: 10 },
  unreadCard: { backgroundColor: "#F8F9FA" },
  cardBody: { flex: 1, minWidth: 0 },
  titleRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 7 },
  title: { color: "#1F1F1F", fontFamily: "Roboto", fontSize: 14, lineHeight: 20, fontWeight: "600", flexShrink: 1 },
  newBadge: { backgroundColor: "#D3E3FD", borderRadius: 5, paddingHorizontal: 6, paddingVertical: 3 },
  newBadgeText: { color: "#0B57D0", fontFamily: "Roboto", fontSize: 9, fontWeight: "600", letterSpacing: 0.4 },
  body: { color: "#444746", fontFamily: "Roboto", fontSize: 12, lineHeight: 19, marginTop: 7 },
  date: { color: "#444746", fontFamily: "Roboto", fontSize: 10, lineHeight: 15, marginTop: 8 },
  dismiss: { width: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  dismissText: { color: "#0B57D0", fontFamily: "Roboto", fontSize: 11, fontWeight: "600" },
  empty: { backgroundColor: "transparent", paddingHorizontal: 24, paddingVertical: 34, alignItems: "center", marginTop: 4 },
  emptyTitle: { color: "#1F1F1F", fontFamily: "Roboto", fontSize: 15, fontWeight: "600" },
  emptyText: { color: "#444746", fontFamily: "Roboto", fontSize: 12, lineHeight: 18, textAlign: "center", marginTop: 6 },
  errorCard: { backgroundColor: "#FFF7ED", borderWidth: 1, borderColor: "#FED7AA", borderRadius: 12, padding: 13, marginBottom: 12 },
  error: { color: "#9A3412", fontFamily: "Roboto", fontSize: 12, lineHeight: 18 },
  retryButton: { alignSelf: "flex-start", marginTop: 10, minHeight: 48, borderRadius: 8, borderWidth: 1, borderColor: "#0B57D0", backgroundColor: "#0B57D0", alignItems: "center", justifyContent: "center", paddingHorizontal: 16, elevation: 2 },
  retryText: { color: "#FFFFFF", fontFamily: "Roboto", fontSize: 14, fontWeight: "600", letterSpacing: 0.2, textAlign: "center" },
  disabled: { opacity: 0.45 },
  refresh: { minHeight: 44, flexDirection: "row", gap: 6, paddingHorizontal: 15, alignItems: "center", justifyContent: "center" },
  refreshText: { color: "#0B57D0", fontFamily: "Roboto", fontSize: 11, fontWeight: "600" },
});
