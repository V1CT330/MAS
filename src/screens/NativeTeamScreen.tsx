import React, { useCallback, useEffect, useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { supabase } from "../lib/supabase";

type Member = { id: string; email: string; role: string; status: string; created_at: string };
type ActivityRow = { id: string; action: string; target: string | null; created_at: string };
type Props = { onBack: () => void; onUpgrade: () => void };
const BLUE = "#0B57D0";
const ROLES = [
  { value: "admin", label: "Admin", hint: "Manage products, versions and team" },
  { value: "editor", label: "Editor", hint: "Edit listings and ship versions" },
  { value: "viewer", label: "Viewer", hint: "Read only access to analytics" },
];

export default function NativeTeamScreen({ onBack, onUpgrade }: Props) {
  const [userId, setUserId] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("editor");
  const [members, setMembers] = useState<Member[]>([]);
  const [activity, setActivity] = useState<ActivityRow[]>([]);
  const [hasPro, setHasPro] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!auth.user) throw new Error("Sign in required");
      setUserId(auth.user.id);
      const { data: subscription, error: subscriptionError } = await supabase
        .from("subscriptions").select("plan,status,current_period_end")
        .eq("user_id", auth.user.id).maybeSingle();
      if (subscriptionError) throw subscriptionError;
      const periodEnd = subscription?.current_period_end ? Date.parse(subscription.current_period_end) : Number.NaN;
      const active = subscription?.plan === "pro"
        && ["active", "cancelled", "trialing"].includes(subscription.status ?? "")
        && Number.isFinite(periodEnd)
        && periodEnd > Date.now();
      setHasPro(Boolean(active));
      if (!active) { setMembers([]); setActivity([]); return; }
      const [memberResult, activityResult] = await Promise.all([
        supabase.from("team_members").select("id,email,role,status,created_at")
          .eq("owner_id", auth.user.id).order("created_at", { ascending: false }),
        supabase.from("activity_logs").select("id,action,target,created_at")
          .eq("owner_id", auth.user.id).order("created_at", { ascending: false }).limit(30),
      ]);
      if (memberResult.error) throw memberResult.error;
      if (activityResult.error) throw activityResult.error;
      setMembers((memberResult.data ?? []) as Member[]);
      setActivity((activityResult.data ?? []) as ActivityRow[]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load team workspace.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const recordActivity = async (action: string) => {
    if (!userId) return;
    const { error: logError } = await supabase.from("activity_logs").insert({ owner_id: userId, actor_id: userId, action });
    if (logError) console.warn("MAS team activity log could not be saved", logError);
  };

  const invite = async () => {
    if (busy) return;
    const clean = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      Alert.alert("Check email", "Enter a valid email address.");
      return;
    }
    setBusy(true);
    try {
      if (!userId) throw new Error("Sign in required");
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!auth.user) throw new Error("Sign in required");
      if (auth.user.email?.toLowerCase() === clean) throw new Error("You cannot invite your own account.");
      const { data: existing, error: lookupError } = await supabase.from("team_members")
        .select("id,status").eq("owner_id", userId).eq("email", clean).maybeSingle();
      if (lookupError) throw lookupError;
      if (existing?.status === "active") throw new Error("This person is already a workspace member.");
      let invitationId = existing?.id;
      const created = !existing;
      if (existing) {
        const { error: updateError } = await supabase.from("team_members")
          .update({ role, status: "invited", member_id: null }).eq("id", existing.id);
        if (updateError) throw updateError;
      } else {
        const { data, error: insertError } = await supabase.from("team_members")
          .insert({ owner_id: userId, email: clean, role, status: "invited" }).select("id").single();
        if (insertError) throw insertError;
        invitationId = data.id;
      }
      const { error: mailError } = await supabase.auth.signInWithOtp({
        email: clean,
        options: { emailRedirectTo: "mw.wealthgrid.mas://auth/callback", shouldCreateUser: true },
      });
      if (mailError) {
        if (created && invitationId) await supabase.from("team_members").delete().eq("id", invitationId);
        throw mailError;
      }
      await recordActivity(`Invited ${clean} as ${role}`);
      setEmail("");
      Alert.alert("Invitation sent", "The collaborator must open the email link to join the workspace.");
      await load();
    } catch (e) {
      Alert.alert("Invitation failed", e instanceof Error ? e.message : "Could not send invitation.");
    } finally {
      setBusy(false);
    }
  };

  const updateMember = async (id: string, role: string) => {
    setBusy(true);
    try {
      const { error: updateError } = await supabase.from("team_members").update({ role }).eq("id", id);
      if (updateError) throw updateError;
      await recordActivity(`Changed team member role to ${role}`);
      await load();
    } catch (e) {
      Alert.alert("Update failed", e instanceof Error ? e.message : "Could not update member.");
    } finally { setBusy(false); }
  };

  const removeMember = (member: Member) => Alert.alert("Remove team member?", `Remove ${member.email} from this workspace?`, [
    { text: "Cancel", style: "cancel" },
    { text: "Remove", style: "destructive", onPress: async () => {
      setBusy(true);
      try {
        const { error: deleteError } = await supabase.from("team_members").delete().eq("id", member.id);
        if (deleteError) throw deleteError;
        await recordActivity(`Removed ${member.email} from the team`);
        await load();
      } catch (e) { Alert.alert("Removal failed", e instanceof Error ? e.message : "Could not remove member."); }
      finally { setBusy(false); }
    } },
  ]);

  return <View style={styles.root}>
    <View style={styles.header}>
      <TouchableOpacity onPress={onBack} style={styles.back}><Ionicons name="arrow-back" size={18} color={BLUE} /><Text style={styles.backText}>Developer dashboard</Text></TouchableOpacity>
      <Text style={styles.eyebrow}>WORKSPACE MANAGEMENT</Text>
      <Text style={styles.title}>Team collaboration</Text>
      <Text style={styles.subtitle}>Invite collaborators, manage access and review workspace activity.</Text>
    </View>
    {loading ? <View style={styles.center}><ActivityIndicator color={BLUE} /><Text style={styles.muted}>Checking Developer Pro access…</Text></View> :
      error ? <View style={styles.card}><Text style={styles.cardTitle}>Unable to load workspace</Text><Text style={styles.muted}>{error}</Text><Action label="Retry" onPress={() => void load()} /></View> :
      !hasPro ? <View style={styles.card}><Text style={styles.pill}>DEVELOPER PRO</Text><Text style={styles.cardTitle}>Team collaboration is postponed</Text><Text style={styles.muted}>Team collaboration will be introduced after MAS completes launch readiness. It is not required for basic publishing.</Text><Action label="View premium tools status" onPress={onUpgrade} /></View> :
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Invite a member</Text>
          <Text style={styles.label}>Email address</Text>
          <TextInput value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} maxLength={255} placeholder="teammate@example.mw" placeholderTextColor="#94A3B8" style={styles.input}/>
          <Text style={styles.label}>Workspace role</Text>
          <View style={styles.roleRow}>{ROLES.map(item => <TouchableOpacity key={item.value} onPress={() => setRole(item.value)} style={[styles.roleOption, role === item.value && styles.roleSelected]}><Text style={[styles.roleText, role === item.value && styles.roleTextSelected]}>{item.label}</Text></TouchableOpacity>)}</View>
          <Text style={styles.hint}>{ROLES.find(item => item.value === role)?.hint}</Text>
          <Action label={busy ? "Please wait…" : "Send invitation"} onPress={() => void invite()} disabled={busy}/>
        </View>
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Members <Text style={styles.count}>{members.length}</Text></Text>
          {!members.length ? <Text style={styles.muted}>No team members yet.</Text> : members.map(member => <View key={member.id} style={styles.member}>
            <View style={styles.memberInfo}><Text style={styles.memberEmail}>{member.email}</Text><Text style={styles.mutedSmall}>Added {new Date(member.created_at).toLocaleDateString()} · {member.status === "invited" ? "Awaiting email acceptance" : member.status === "active" ? "Active" : member.status}</Text></View>
            <View style={styles.roleRow}>{ROLES.map(item => <TouchableOpacity key={item.value} onPress={() => void updateMember(member.id, item.value)} style={[styles.smallRole, member.role === item.value && styles.roleSelected]}><Text style={[styles.smallRoleText, member.role === item.value && styles.roleTextSelected]}>{item.label}</Text></TouchableOpacity>)}</View>
            <TouchableOpacity disabled={busy} onPress={() => removeMember(member)} style={styles.remove}><Text style={styles.removeText}>Remove member</Text></TouchableOpacity>
          </View>)}
        </View>
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Activity log</Text>
          {!activity.length ? <Text style={styles.muted}>No activity recorded yet.</Text> : activity.map(item => <View key={item.id} style={styles.activity}><Text style={styles.activityText}>{item.action}{item.target ? `, ${item.target}` : ""}</Text><Text style={styles.mutedSmall}>{new Date(item.created_at).toLocaleString()}</Text></View>)}
        </View>
      </ScrollView>}
  </View>;
}

function Action({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return <TouchableOpacity accessibilityRole="button" disabled={disabled} onPress={onPress} style={[styles.primary, disabled && styles.disabled]}><Text style={styles.primaryText}>{label}</Text></TouchableOpacity>;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#FFFFFF" },
  header: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 16, backgroundColor: "#FFF", borderBottomWidth: 1, borderBottomColor: "#DADCE0" },
  back: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 7, paddingVertical: 8, alignSelf: "flex-start" }, backText: { fontFamily: "Roboto", color: BLUE, fontSize: 14, fontWeight: "700" },
  eyebrow: { fontFamily: "Roboto", color: "#444746", fontSize: 12, fontWeight: "700", letterSpacing: 1, marginTop: 7 },
  title: { fontFamily: "Roboto", color: "#1F1F1F", fontSize: 26, fontWeight: "700", marginTop: 5 },
  subtitle: { fontFamily: "Roboto", color: "#444746", fontSize: 14, lineHeight: 19, marginTop: 5 },
  content: { padding: 16, gap: 14, paddingBottom: 32 },
  card: { backgroundColor: "#F8F9FA", borderWidth: 1, borderColor: "#DADCE0", borderRadius: 12, padding: 16, gap: 10 },
  cardTitle: { fontFamily: "Roboto", color: "#1F1F1F", fontSize: 18, fontWeight: "700" },
  count: { fontFamily: "Roboto", color: "#444746", fontSize: 13 },
  label: { fontFamily: "Roboto", color: "#1F1F1F", fontSize: 13, fontWeight: "700", marginTop: 5 },
  input: { borderWidth: 1, borderColor: "#DADCE0", borderRadius: 11, paddingHorizontal: 12, minHeight: 46, color: "#1F1F1F", backgroundColor: "#FFF" },
  roleRow: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  roleOption: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: "#DCE3ED", backgroundColor: "#FFF" },
  roleSelected: { backgroundColor: "#D3E3FD", borderColor: BLUE },
  roleText: { fontFamily: "Roboto", color: "#444746", fontSize: 12, fontWeight: "700" },
  roleTextSelected: { color: BLUE },
  hint: { fontFamily: "Roboto", color: "#444746", fontSize: 12 },
  primary: { minHeight: 46, borderRadius: 999, backgroundColor: BLUE, alignItems: "center", justifyContent: "center", paddingHorizontal: 16, marginTop: 5 },
  disabled: { opacity: 0.55 }, primaryText: { fontFamily: "Roboto", color: "#FFF", fontSize: 14, fontWeight: "700" },
  member: { borderTopWidth: 1, borderTopColor: "#DADCE0", paddingTop: 12, gap: 8 },
  memberInfo: { gap: 3 }, memberEmail: { fontFamily: "Roboto", color: "#1F1F1F", fontSize: 13, fontWeight: "700" },
  smallRole: { paddingHorizontal: 10, paddingVertical: 7, borderRadius: 8, borderWidth: 1, borderColor: "#DCE3ED" },
  smallRoleText: { fontFamily: "Roboto", color: "#444746", fontSize: 10, fontWeight: "700" },
  muted: { fontFamily: "Roboto", color: "#444746", fontSize: 13, lineHeight: 18 }, mutedSmall: { fontFamily: "Roboto", color: "#444746", fontSize: 10 },
  textAction: { alignSelf: "flex-start", paddingVertical: 7 }, actionText: { fontFamily: "Roboto", color: BLUE, fontSize: 14, fontWeight: "700" },
  remove: { alignSelf: "flex-start", paddingVertical: 7 }, removeText: { fontFamily: "Roboto", color: "#B42318", fontSize: 13, fontWeight: "700" },
  activity: { borderTopWidth: 1, borderTopColor: "#DADCE0", paddingTop: 9, gap: 3 },
  activityText: { fontFamily: "Roboto", color: "#1F1F1F", fontSize: 12, lineHeight: 17 },
  pill: { fontFamily: "Roboto", color: BLUE, fontSize: 10, fontWeight: "700", letterSpacing: 1 , borderRadius: 999},
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12 },
});
