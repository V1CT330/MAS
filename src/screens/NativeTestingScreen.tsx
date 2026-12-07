import React, { useCallback, useEffect, useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { supabase } from "../lib/supabase";

type Props = { onBack: () => void; onUpgrade: () => void; onSelectListing: (listingId: string) => void };
type Listing = { id: string; name: string; status: string; icon_url: string | null };
type Tester = { id: string; email: string; channel: string; status: string; listing_id: string; created_at: string };
type Subscription = { plan: string | null; status: string | null; current_period_end: string | null } | null;

function hasProAccess(value: Subscription) {
  if (!value || value.plan !== "pro" || !["active", "cancelled", "trialing"].includes(value.status ?? "")) return false;
  const end = value.current_period_end ? Date.parse(value.current_period_end) : Number.NaN;
  return Number.isFinite(end) && end > Date.now();
}
const statusLabel = (value: string) => value === "published" ? "Live" : value === "pending" ? "In review" : value.charAt(0).toUpperCase() + value.slice(1);

export default function NativeTestingScreen({ onBack, onUpgrade, onSelectListing }: Props) {
  const [listings, setListings] = useState<Listing[]>([]);
  const [testers, setTesters] = useState<Tester[]>([]);
  const [hasPro, setHasPro] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError || !auth.user) throw new Error(authError?.message || "Sign in to access beta testing.");
      const [subscriptionResult, listingsResult] = await Promise.all([
        supabase.from("subscriptions").select("plan,status,current_period_end").eq("user_id", auth.user.id).maybeSingle(),
        supabase.from("listings").select("id,name,status,icon_url").eq("developer_id", auth.user.id).order("updated_at", { ascending: false }),
      ]);
      if (subscriptionResult.error) throw subscriptionResult.error;
      if (listingsResult.error) throw listingsResult.error;
      const subscription = subscriptionResult.data as Subscription;
      const activePro = hasProAccess(subscription);
      setHasPro(activePro);
      const ownedListings = (listingsResult.data ?? []) as Listing[];
      setListings(ownedListings);
      if (!activePro) {
        setTesters([]);
        return;
      }
      const { data, error: testerError } = await supabase.from("beta_testers")
        .select("id,email,channel,status,listing_id,created_at")
        .eq("owner_id", auth.user.id)
        .order("created_at", { ascending: false });
      if (testerError) throw testerError;
      setTesters((data ?? []) as Tester[]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load beta testing data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const productName = (id: string) => listings.find((item) => item.id === id)?.name ?? "Product";
  const countFor = (id: string) => testers.filter((item) => item.listing_id === id).length;

  return (
    <ScrollView showsVerticalScrollIndicator={false} style={styles.root} contentContainerStyle={styles.content}>
      <TouchableOpacity onPress={onBack} style={styles.back}><Ionicons name="arrow-back" size={18} color="#0B57D0" /><Text style={styles.link}>Developer dashboard</Text></TouchableOpacity>
      <Text style={styles.heading}>Beta testing</Text>
      <Text style={styles.body}>Invite testers per product, then track who is on each testing channel.</Text>
      {loading ? <ActivityIndicator color="#0B57D0" style={{ marginTop: 24 }} /> : null}
      {error ? <View style={styles.error}><Text style={styles.errorText}>{error}</Text><TouchableOpacity accessibilityRole="button" onPress={() => void load()} style={styles.retry}><Text style={styles.link}>Retry</Text></TouchableOpacity></View> : null}
      {!loading && !error && !hasPro ? <View style={styles.card}>
        <Text style={styles.cardTitle}>Beta testing tools are coming soon</Text>
        <Text style={styles.body}>Beta testing will be introduced after MAS completes launch readiness. It is not required for basic publishing.</Text>
        <TouchableOpacity style={styles.primary} onPress={onUpgrade}><Text style={styles.primaryText}>View premium tools status</Text></TouchableOpacity>
      </View> : null}
      {!loading && !error && hasPro ? <>
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Testers ({testers.length})</Text>
          {!testers.length ? <Text style={styles.body}>No testers invited yet. Open a product and invite testers to an internal or closed channel.</Text> : testers.map((tester) => <View key={tester.id} style={styles.row}>
            <View style={styles.flex}><Text style={styles.name}>{tester.email}</Text><Text style={styles.meta}>{productName(tester.listing_id)} · {tester.channel} channel</Text></View>
            <Text style={styles.status}>{statusLabel(tester.status)}</Text>
          </View>)}
        </View>
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Products open for testing</Text>
          {!listings.length ? <Text style={styles.body}>Publish a product to start testing.</Text> : listings.map((listing) => <TouchableOpacity key={listing.id} onPress={() => onSelectListing(listing.id)} style={styles.row}>
            <View style={styles.flex}><Text style={styles.name}>{listing.name}</Text><Text style={styles.meta}>{countFor(listing.id)} testers</Text></View>
            <Text style={styles.status}>{statusLabel(listing.status)}</Text>
          </TouchableOpacity>)}
        </View>
      </> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#FFFFFF" },
  content: { padding: 18, paddingBottom: 36 },
  back: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 7, paddingVertical: 10, marginBottom: 8 },
  link: { color: "#0B57D0", fontFamily: "Roboto", fontSize: 13, fontWeight: "600" },
  heading: { color: "#1F1F1F", fontFamily: "Roboto", fontSize: 23, fontWeight: "600" },
  body: { color: "#444746", fontFamily: "Roboto", fontSize: 13, lineHeight: 20, marginTop: 7 },
  card: { backgroundColor: "#F8F9FA", borderWidth: 1, borderColor: "#DADCE0", borderRadius: 16, padding: 15, marginTop: 16 },
  cardTitle: { color: "#1F1F1F", fontFamily: "Roboto", fontSize: 16, fontWeight: "600" },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: "#DADCE0" },
  flex: { flex: 1, minWidth: 0 },
  name: { color: "#1F1F1F", fontFamily: "Roboto", fontSize: 13, fontWeight: "600" },
  meta: { color: "#444746", fontFamily: "Roboto", fontSize: 11, marginTop: 4 },
  status: { color: "#35506F", backgroundColor: "#EFF4FA", borderRadius: 999, overflow: "hidden", paddingHorizontal: 9, paddingVertical: 5, fontFamily: "Roboto", fontSize: 10, fontWeight: "600" },
  primary: { marginTop: 14, minHeight: 48, borderRadius: 999, borderWidth: 1, borderColor: "#0B57D0", backgroundColor: "#0B57D0", alignItems: "center", justifyContent: "center", paddingHorizontal: 16, elevation: 2 },
  primaryText: { color: "#FFFFFF", fontFamily: "Roboto", fontSize: 14, fontWeight: "600", letterSpacing: 0.2, textAlign: "center" },
  error: { backgroundColor: "#FFF7ED", borderRadius: 10, padding: 12, marginTop: 14 },
  errorText: { color: "#9A3412", fontFamily: "Roboto", fontSize: 12, marginBottom: 8 },
  retry: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
});
