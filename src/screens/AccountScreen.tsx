import React, { useEffect, useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import { ActivityIndicator, Image, Linking, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { isSupabaseConfigured, supabase } from "../lib/supabase";
import NativeDeveloperTermsDialog from "../components/NativeDeveloperTermsDialog";

const BLUE = "#0B57D0";
type Profile = { id: string; display_name: string | null; developer_name: string | null; bio: string | null; mode: string | null; is_developer: boolean | null; developer_terms_accepted_at?: string | null; developer_terms_version?: string | null };
const DEVELOPER_TERMS_VERSION = "2026-12-04";

export default function AccountScreen({ authErrorMessage, onOpenDeveloper, onOpenSocial }: { authErrorMessage?: string | null; onOpenDeveloper: () => void; onOpenSocial: () => void }) {
  const [userId, setUserId] = useState<string | null>(null);
  const [email, setEmail] = useState<string | null>(null);
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authMode, setAuthMode] = useState<"signin" | "signup">("signin");
  const [profile, setProfile] = useState<Profile | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [bio, setBio] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [termsOpen, setTermsOpen] = useState(false);
  const [acceptingTerms, setAcceptingTerms] = useState(false);

  const load = async () => {
    setLoading(true);
    setNotice("");
    try {
      if (!isSupabaseConfigured) {
        setUserId(null); setEmail(null); setProfile(null); setIsAdmin(false);
        setNotice("MAS account services are not configured in this build.");
        return;
      }

      // getSession() reads the persisted native session. A profile query failure
      // must never be mistaken for an authentication failure.
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw sessionError;
      const user = sessionData.session?.user;
      if (!user) {
        setUserId(null); setEmail(null); setProfile(null); setIsAdmin(false);
        return;
      }

      const id = user.id;
      setUserId(id);
      setEmail(user.email ?? null);

      const [profileOutcome, roleOutcome] = await Promise.allSettled([
        supabase.from("profiles").select("id,display_name,developer_name,bio,mode,is_developer,developer_terms_accepted_at,developer_terms_version").eq("id", id).maybeSingle(),
        supabase.from("user_roles").select("role").eq("user_id", id).eq("role", "admin").maybeSingle(),
      ]);

      let accountNotice = "";
      if (profileOutcome.status === "fulfilled" && !profileOutcome.value.error) {
        const result = profileOutcome.value.data as Profile | null;
        setProfile(result);
        setDisplayName(result?.display_name ?? "");
        setBio(result?.bio ?? "");
      } else {
        setProfile(null);
        setDisplayName("");
        setBio("");
        const reason = profileOutcome.status === "rejected"
          ? profileOutcome.reason
          : profileOutcome.value.error;
        accountNotice = "You are signed in, but MAS could not load your profile. "
          + (reason instanceof Error ? reason.message : "Try refreshing your account.");
        console.warn("MAS profile lookup failed", reason);
      }

      if (roleOutcome.status === "fulfilled" && !roleOutcome.value.error) {
        setIsAdmin(Boolean(roleOutcome.value.data));
      } else {
        setIsAdmin(false);
        if (!accountNotice) accountNotice = "You are signed in, but MAS could not check administrator access.";
        console.warn("MAS role lookup failed", roleOutcome.status === "rejected" ? roleOutcome.reason : roleOutcome.value.error);
      }
      if (accountNotice) setNotice(accountNotice);
    } catch (error) {
      // Only session retrieval errors are authentication-state errors.
      setUserId(null); setEmail(null); setProfile(null); setIsAdmin(false);
      setNotice(error instanceof Error ? error.message : "Could not read your MAS sign-in session. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    const { data: listener } = supabase.auth.onAuthStateChange(() => { void Promise.resolve().then(load); });
    return () => listener.subscription.unsubscribe();
  }, []);

  const signIn = async () => {
    if (!isSupabaseConfigured) { setNotice("MAS sign-in is unavailable in this unconfigured build."); return; }
    setBusy(true); setNotice("");
    try {
      const { data, error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: "mw.wealthgrid.mas://auth/callback", skipBrowserRedirect: true } });
      if (error) throw error;
      if (!data.url) throw new Error("MAS did not return a sign-in URL.");
      await Linking.openURL(data.url);
      setNotice("Complete Google sign-in in your browser. Return to MAS when prompted.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not start sign-in."); }
    finally { setBusy(false); }
  };

  const signInWithEmail = async () => {
    if (!isSupabaseConfigured) { setNotice("MAS sign-in is unavailable in this unconfigured build."); return; }
    if (!authEmail.trim() || authPassword.length < 6) { setNotice("Enter a valid email and a password with at least 6 characters."); return; }
    setBusy(true); setNotice("");
    try {
      if (authMode === "signup") {
        const { error } = await supabase.auth.signUp({ email: authEmail.trim(), password: authPassword, options: { emailRedirectTo: "mw.wealthgrid.mas://auth/callback" } });
        if (error) throw error;
        setNotice("Account created. Check your email if confirmation is required, then sign in.");
        setAuthMode("signin");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: authEmail.trim(), password: authPassword });
        if (error) throw error;
      }
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not sign in."); }
    finally { setBusy(false); }
  };

  const saveProfile = async () => {
    if (!userId) return;
    if (displayName.trim().length > 80 || bio.trim().length > 300) { setNotice("Display name must be 80 characters or fewer and bio 300 characters or fewer."); return; }
    setBusy(true); setNotice("");
    try {
      const { error } = await supabase.from("profiles").update({ display_name: displayName.trim() || null, bio: bio.trim() || null }).eq("id", userId);
      if (error) throw error;
      setNotice("Profile saved.");
      await load();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not save your profile.");
    } finally {
      setBusy(false);
    }
  };

  const activateDeveloperWorkspace = async (acceptCurrentTerms: boolean) => {
    if (!userId || acceptingTerms) return;
    setAcceptingTerms(true);
    setNotice("");
    try {
      const acceptedAt = new Date().toISOString();
      const update = {
        mode: "developer",
        is_developer: true,
        ...(acceptCurrentTerms
          ? {
              developer_terms_accepted_at: acceptedAt,
              developer_terms_version: DEVELOPER_TERMS_VERSION,
            }
          : {}),
      };
      const { error } = await supabase.from("profiles").update(update).eq("id", userId);
      if (error) throw error;
      setProfile((current) => current ? {
        ...current,
        mode: "developer",
        is_developer: true,
        ...(acceptCurrentTerms
          ? {
              developer_terms_accepted_at: acceptedAt,
              developer_terms_version: DEVELOPER_TERMS_VERSION,
            }
          : {}),
      } : current);
      setTermsOpen(false);
      onOpenDeveloper();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not activate Developer Mode. Please try again.");
    } finally {
      setAcceptingTerms(false);
    }
  };

  const openDeveloperWorkspace = () => {
    if (!userId) return;
    const hasCurrentAcceptance = Boolean(
      profile?.developer_terms_accepted_at
      && profile.developer_terms_version === DEVELOPER_TERMS_VERSION
    );
    if (hasCurrentAcceptance) {
      void activateDeveloperWorkspace(false);
      return;
    }
    setTermsOpen(true);
  };

  const signOut = async () => {
    setBusy(true); setNotice("");
    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      setProfile(null); setUserId(null); setEmail(null); setIsAdmin(false);
      setNotice("You are signed out.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not sign out. Try again.");
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <View style={styles.center}><ActivityIndicator color={BLUE} /></View>;

  return <ScrollView showsVerticalScrollIndicator={false} style={[styles.root, !userId && styles.authRoot]} contentContainerStyle={[styles.content, !userId && styles.authContent]} keyboardShouldPersistTaps="handled">
    {userId ? <><Text style={styles.heading}>Your account</Text><Text style={styles.subtitle}>Manage your MAS profile and account access.</Text></> : null}
    {!userId ? <View style={styles.authPanel}>
      <View pointerEvents="none" accessible={false} style={styles.culturalBackdrop}><Text style={[styles.culturalMotif,styles.motifTop]}>◇ ◆ ◇ ◆ ◇ ◆ ◇</Text><Text style={[styles.culturalMotif,styles.motifLeft]}>╳  ◇  ╳  ◇</Text><Text style={[styles.culturalMotif,styles.motifRight]}>◇  ╳  ◇  ╳</Text><Text style={[styles.culturalMotif,styles.motifBottom]}>◆ ◇ ◆ ◇ ◆ ◇ ◆</Text><View style={styles.lakeRippleOne}/><View style={styles.lakeRippleTwo}/></View>
      <View style={styles.authBrand}><Image source={require("../../assets/mas-logo.png")} resizeMode="contain" accessibilityLabel="Malawian App Store logo" style={styles.authLogo}/><Text style={styles.authBrandTitle}>Welcome to Malawian App Store</Text><Text style={styles.authBrandSubtitle}>Malawi’s Digital World</Text></View>
      <Text style={styles.authDescription}>Sign in to install apps, review them, and publish your own.</Text><TouchableOpacity accessibilityRole="button" disabled={busy} onPress={() => void signIn()} style={[styles.googleButton, busy && styles.disabledButton]}><Text style={styles.googleButtonText}>{busy ? "Starting sign-in…" : "Continue with Google"}</Text></TouchableOpacity><View style={styles.authDivider}><View style={styles.authDividerLine} /><Text style={styles.authDividerText}>or email</Text><View style={styles.authDividerLine} /></View><View style={styles.authFields}><View><Text style={styles.authLabel}>Email</Text><TextInput value={authEmail} onChangeText={setAuthEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" style={styles.authInput} /></View><View><Text style={styles.authLabel}>Password</Text><TextInput value={authPassword} onChangeText={setAuthPassword} autoCapitalize="none" autoComplete={authMode === "signup" ? "new-password" : "current-password"} secureTextEntry style={styles.authInput} /></View><TouchableOpacity accessibilityRole="button" disabled={busy || !authEmail.trim() || authPassword.length < 6} onPress={() => void signInWithEmail()} style={[styles.emailButton, (busy || !authEmail.trim() || authPassword.length < 6) && styles.disabledButton]}><Text style={styles.emailButtonText}>{busy ? "Please wait…" : authMode === "signup" ? "Create account" : "Sign in"}</Text></TouchableOpacity><TouchableOpacity accessibilityRole="button" disabled={busy} onPress={() => setAuthMode(authMode === "signup" ? "signin" : "signup")} style={styles.authModeToggle}><Text style={styles.authModeText}>{authMode === "signup" ? "I already have an account" : "Create a new account"}</Text></TouchableOpacity></View></View> : <>
      <View style={styles.card}><Text style={styles.title}>{profile?.display_name || profile?.developer_name || "MAS account"}</Text><Text style={styles.subtitle}>{email ?? "Signed-in account"}</Text><Text style={styles.label}>Display name</Text><TextInput value={displayName} onChangeText={setDisplayName} maxLength={80} placeholder="Your name" style={styles.input} /><Text style={styles.label}>Bio</Text><TextInput value={bio} onChangeText={setBio} maxLength={300} multiline textAlignVertical="top" placeholder="A little about yourself" style={[styles.input, styles.bio]} /><Button label={busy ? "Saving…" : "Save profile"} disabled={busy} onPress={() => void saveProfile()} /></View>
      <View style={styles.card}><Text style={styles.title}>Workspaces</Text><Text style={styles.subtitle}>Open your MAS workspaces.</Text><TouchableOpacity onPress={openDeveloperWorkspace} disabled={acceptingTerms} style={styles.action}><><Text style={styles.workspaceLink}>{acceptingTerms ? "Activating Developer Mode…" : profile?.mode === "developer" ? "Open Developer Mode" : "Activate Developer Mode"}</Text><Ionicons name="chevron-forward" size={17} color={BLUE} /></></TouchableOpacity><TouchableOpacity onPress={onOpenSocial} style={styles.action}><><Text style={styles.workspaceLink}>Social</Text><Ionicons name="chevron-forward" size={17} color={BLUE} /></></TouchableOpacity>{isAdmin ? <TouchableOpacity onPress={() => setNotice("The administration dashboard is not available in this native build yet.")} style={styles.action}><><Text style={styles.workspaceLink}>Administration dashboard</Text><Ionicons name="chevron-forward" size={17} color={BLUE} /></></TouchableOpacity> : null}</View>
      <TouchableOpacity disabled={busy} onPress={() => void signOut()} style={styles.signOut}><Text style={styles.signOutText}>{busy ? "Please wait…" : "Sign out"}</Text></TouchableOpacity>
    </>}
    {authErrorMessage ? <Text accessibilityRole="alert" style={styles.notice}>{authErrorMessage}</Text> : null}
    {notice ? <Text accessibilityRole="alert" style={styles.notice}>{notice}</Text> : null}
    <TouchableOpacity onPress={() => void load()} style={styles.refresh}><Text style={styles.link}>Refresh account</Text></TouchableOpacity>
    <NativeDeveloperTermsDialog visible={termsOpen} pending={acceptingTerms} onCancel={() => setTermsOpen(false)} onAccept={() => void activateDeveloperWorkspace(true)} />
  </ScrollView>;
}
function Button({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) { return <TouchableOpacity disabled={disabled} onPress={onPress} style={[styles.button, disabled && { opacity: 0.6 }]}><Text style={styles.buttonText}>{label}</Text></TouchableOpacity>; }
const styles = StyleSheet.create({ root: { flex: 1, backgroundColor: "#FFFFFF" }, authRoot:{backgroundColor:"#FBFAF5"}, content: { width: "100%", maxWidth: 480, alignSelf: "center", paddingHorizontal: 16, paddingTop: 22, paddingBottom: 30 }, center: { flex: 1, alignItems: "center", justifyContent: "center" }, heading: { color: "#1F1F1F", fontSize: 24, fontWeight: "700" }, subtitle: { color: "#444746", fontSize: 14, lineHeight: 20, marginTop: 5 }, authContent:{flexGrow:1,justifyContent:"center",paddingTop:22,paddingBottom:34},authPanel:{width:"100%",maxWidth:384,alignSelf:"center",paddingTop:8,position:"relative"},culturalBackdrop:{...StyleSheet.absoluteFillObject,overflow:"hidden",borderRadius:24},culturalMotif:{position:"absolute",fontSize:28,fontWeight:"700",letterSpacing:5,color:"#8C6B3F",opacity:0.09},motifTop:{top:0,left:8},motifLeft:{top:"30%",left:-30,transform:[{rotate:"90deg"}]},motifRight:{top:"55%",right:-34,transform:[{rotate:"90deg"}]},motifBottom:{bottom:0,right:4,color:"#27734A"},lakeRippleOne:{position:"absolute",width:240,height:110,borderRadius:120,borderWidth:2,borderColor:"#277A9B",opacity:0.07,bottom:45,left:-90,transform:[{rotate:"-18deg"}]},lakeRippleTwo:{position:"absolute",width:190,height:80,borderRadius:95,borderWidth:2,borderColor:"#277A9B",opacity:0.07,bottom:15,left:-45,transform:[{rotate:"-18deg"}]},authBrand:{alignItems:"center",marginBottom:20,paddingHorizontal:6},authLogo:{width:112,height:112,marginBottom:10},authBrandTitle:{color:"#142C24",fontSize:22,fontWeight:"900",letterSpacing:-0.5,textAlign:"center",lineHeight:29},authBrandSubtitle:{color:"#9A5A24",fontSize:15,fontWeight:"800",letterSpacing:0.5,marginTop:6},authDescription: { color: "#444746", fontSize: 14, lineHeight: 20, marginTop: 4 }, googleButton: { minHeight: 44, borderWidth: 1, borderColor: "#E2E8F0", borderRadius: 6, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center", marginTop: 20, paddingHorizontal: 16 }, googleButtonText: { color: "#202124", fontSize: 14, fontWeight: "500" }, disabledButton: { opacity: 0.72 }, authDivider: { flexDirection: "row", alignItems: "center", gap: 12, marginVertical: 20 }, authDividerLine: { flex: 1, height: 1, backgroundColor: "#E0E0E0" }, authDividerText: { color: "#475569", fontSize: 12 }, authFields: { gap: 12 }, authLabel: { color: "#202124", fontSize: 14, fontWeight: "500", marginBottom: 5 }, authInput: { height: 44, minHeight: 44, borderWidth: 1, borderColor: "#E2E8F0", borderRadius: 6, backgroundColor: "#FFFFFF", paddingHorizontal: 12, color: "#202124", fontSize: 14 }, emailButton: { minHeight: 48, borderRadius: 8, borderWidth: 1, borderColor: "#155FCC", backgroundColor: "#1877F2", alignItems: "center", justifyContent: "center", paddingHorizontal: 16, elevation: 2 }, emailButtonText: { color: "#FFFFFF", fontSize: 14, fontWeight: "800", letterSpacing: 0.2, textAlign: "center" }, authModeToggle: { minHeight: 44, alignItems: "center", justifyContent: "center" }, authModeText: { color: "#444746", fontSize: 14, textDecorationLine: "underline" }, card: { backgroundColor: "#F8F9FA", borderColor: "#DADCE0", borderWidth: 1, borderRadius: 16, padding: 20, marginTop: 14 }, title: { color: "#111827", fontSize: 15, fontWeight: "700" }, label: { color: "#344054", fontSize: 12, fontWeight: "700", marginTop: 13, marginBottom: 6 }, input: { borderWidth: 1, borderColor: "#E2E8F0", borderRadius: 9, backgroundColor: "#FFF", paddingHorizontal: 11, minHeight: 44, color: "#111827" }, bio: { minHeight: 88, paddingTop: 10 }, button: { marginTop: 13, minHeight: 48, borderRadius: 8, borderWidth: 1, borderColor: "#155FCC", backgroundColor: "#1877F2", alignItems: "center", justifyContent: "center", paddingHorizontal: 16, elevation: 2 }, buttonText: { color: "#FFFFFF", fontSize: 14, fontWeight: "800", letterSpacing: 0.2, textAlign: "center" }, link: { color: BLUE, fontSize: 12, fontWeight: "700", marginTop: 11 }, workspaceLink: { color: BLUE, fontSize: 12, fontWeight: "700" }, action: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 5 }, signOut: { minHeight: 44, marginTop: 16, padding: 13, borderRadius: 6, alignItems: "center", borderWidth: 1, borderColor: "#FECACA", backgroundColor: "#FFF" }, signOutText: { color: "#B91C1C", fontSize: 13, fontWeight: "700" }, notice: { marginTop: 12, color: "#263448", backgroundColor: "#EEF2FF", borderWidth: 1, borderColor: "#AFC8F4", padding: 11, borderRadius: 6, fontSize: 12 }, refresh: { minHeight: 44, alignItems: "center", justifyContent: "center", padding: 14 } });
