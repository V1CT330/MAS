import React, { useCallback, useEffect, useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { supabase } from "../lib/supabase";

type Props = { onBack: () => void };
type Subscription = { plan: string; status: string; current_period_end: string | null } | null;

function hasAccess(subscription: Subscription) {
  if (!subscription || subscription.plan !== "pro") return false;
  if (subscription.status !== "active" && subscription.status !== "cancelled" && subscription.status !== "trialing") return false;
  const end = subscription.current_period_end ? new Date(subscription.current_period_end).getTime() : Number.NaN;
  return Number.isFinite(end) && end > Date.now();
}

export default function NativeSubscriptionScreen({ onBack }: Props) {
  const [subscription, setSubscription] = useState<Subscription>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [signedIn, setSignedIn] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    setMessage("");
    try {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!auth.user) {
        setSignedIn(false);
        setSubscription(null);
        setMessage("Sign in to view your Developer Pro subscription.");
        return;
      }
      setSignedIn(true);
      const { data, error } = await supabase.from("subscriptions")
        .select("plan,status,current_period_end")
        .eq("user_id", auth.user.id)
        .maybeSingle();
      if (error) throw error;
      setSubscription(data as Subscription);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not load subscription details.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const active = hasAccess(subscription);
  const cancelled = subscription?.status === "cancelled" && active;
  const trialing = subscription?.status === "trialing" && active;
  const periodEnd = subscription?.current_period_end
    ? new Date(subscription.current_period_end).toLocaleDateString()
    : null;

  if (loading) return <View style={s.center}><ActivityIndicator color="#0B57D0" /></View>;
  return <ScrollView showsVerticalScrollIndicator={false} style={s.root} contentContainerStyle={s.content}>
    <TouchableOpacity accessibilityRole="button" onPress={onBack} style={s.back}><Ionicons name="arrow-back-outline" size={20} color="#0B57D0" /><Text style={s.backText}>Developer dashboard</Text></TouchableOpacity>
    <Text style={s.eyebrow}>DEVELOPER ACCOUNT</Text>
    <Text style={s.title}>Premium developer tools</Text>
    <Text style={s.copy}>Developer Pro is postponed while MAS completes launch readiness.</Text>

    <View style={s.panel}>
      <Text style={s.copy}>No Pro price or new checkout is currently offered.</Text>
      <View style={[s.statusPill, active ? s.active : s.inactive]}><Text style={s.statusText}>{active ? (trialing ? "Free trial" : cancelled ? "Cancelled · access remains active" : "Active") : "Free plan"}</Text></View>
      {periodEnd ? <Text style={s.copy}>{cancelled ? "Access ends" : trialing ? "Trial ends" : "Current period ends"} {periodEnd}</Text> : null}
      <Text style={s.body}>{active ? (trialing ? "Your Developer Pro trial is active. Pro access continues until the trial period ends." : "Your Pro entitlement is currently active.") : "New Developer Pro subscriptions are paused. Basic Developer Mode and per-listing publishing remain separate."}</Text>
      <TouchableOpacity accessibilityRole="button" disabled style={[s.button, s.disabled]}>
        <Text style={s.buttonText}>New Pro subscriptions are paused</Text>
      </TouchableOpacity>
      <Text style={s.note}>Subscription checkout and cancellation are not yet implemented in the native app. This screen will not redirect you to a website.</Text>
      <Text style={s.note}>New Pro trials are paused. Existing Pro access remains available only until its recorded expiry date. Payments and cancellations remain server-side; this screen never writes subscription status directly.</Text>
    </View>

    <View style={s.section}>
      <Text style={s.heading}>Included with Pro</Text>
      {[
        "Publish unlimited eligible products",
        "Promote products across MAS",
        "Advanced analytics and growth insights",
        "Priority Spotlight consideration",
        "Eligible local Kwacha payment support",
      ].map((item) => <View key={item} style={s.benefit}><Ionicons name="checkmark-circle-outline" size={20} color="#188038" /><Text style={s.benefitText}>{item}</Text></View>)}
    </View>

    <View style={s.section}>
      <Text style={s.heading}>Important</Text>
      <Text style={s.copy}>Developer Pro is not required to receive legitimate future earnings. Identity verification is free and cannot be purchased through a subscription.</Text>
      <Text style={s.copy}>MAS does not currently offer a developer wallet or withdrawals. Those features remain unavailable until a verified payment ledger and payout system are implemented.</Text>
    </View>
    <TouchableOpacity onPress={() => void refresh()} style={s.refresh}><Text style={s.refreshText}>Refresh subscription status</Text></TouchableOpacity>
    {message ? <Text accessibilityRole="alert" style={s.message}>{message}</Text> : null}
  </ScrollView>;
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#FFFFFF" },
  content: { padding: 16, paddingBottom: 36 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  back: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 7, paddingVertical: 8, marginBottom: 12 },
  backText: { fontFamily: "Roboto", color: "#0B57D0", fontSize: 14, fontWeight: "600" },
  eyebrow: { fontFamily: "Roboto", color: "#0B57D0", fontSize: 12, fontWeight: "700", letterSpacing: 1 },
  title: { fontFamily: "Roboto", color: "#1F1F1F", fontSize: 24, lineHeight: 36, fontWeight: "700", marginTop: 4 },
  copy: { fontFamily: "Roboto", color: "#444746", fontSize: 14, lineHeight: 20, marginTop: 6 },
  panel: { backgroundColor: "#F8F9FA", borderRadius: 12, padding: 18, marginTop: 16, borderWidth: 0, borderColor: "transparent" },
  price: { fontFamily: "Roboto", color: "#1F1F1F", fontSize: 29, fontWeight: "700" },
  statusPill: { alignSelf: "flex-start", borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5, marginTop: 12 },
  active: { backgroundColor: "#D3E3FD" },
  inactive: { backgroundColor: "#FEF7E0" },
  statusText: { fontFamily: "Roboto", color: "#B06000", fontSize: 12, fontWeight: "700" },
  body: { fontFamily: "Roboto", color: "#444746", fontSize: 14, lineHeight: 20, marginTop: 12 },
  button: { minHeight: 44, borderRadius: 999, alignItems: "center", justifyContent: "center", backgroundColor: "#0B57D0", marginTop: 16, paddingHorizontal: 12 },
  buttonText: { fontFamily: "Roboto", color: "#FFF", fontSize: 14, fontWeight: "700" },
  disabled: { opacity: 0.5 },
  note: { fontFamily: "Roboto", color: "#444746", fontSize: 12, lineHeight: 15, marginTop: 12 },
  section: { marginTop: 22 },
  heading: { fontFamily: "Roboto", color: "#1F1F1F", fontSize: 24, fontWeight: "700" },
  benefit: { flexDirection: "row", alignItems: "flex-start", gap: 9, marginTop: 12 },
  check: { fontFamily: "Roboto", color: "#0B57D0", fontWeight: "700" },
  benefitText: { fontFamily: "Roboto", color: "#444746", fontSize: 14, flex: 1 },
  refresh: { minHeight: 44, alignItems: "center", justifyContent: "center", paddingHorizontal: 12 },
  refreshText: { fontFamily: "Roboto", color: "#0B57D0", fontSize: 13, fontWeight: "700" },
  message: { fontFamily: "Roboto", color: "#444746", fontSize: 14, lineHeight: 18, marginTop: 8 },
});
