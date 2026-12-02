import React, { useEffect, useRef, useState } from "react";
import { Image, Linking, SafeAreaView, StatusBar, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import StoreScreen from "./src/screens/StoreScreen";
import LibraryScreen from "./src/screens/LibraryScreen";
import NotificationsScreen from "./src/screens/NotificationsScreen";
import AccountScreen from "./src/screens/AccountScreen";
import DeveloperScreen from "./src/screens/DeveloperScreen";
import SocialScreen from "./src/screens/SocialScreen";
import { supabase } from "./src/lib/supabase";

type Space = "store" | "developer" | "social";
type StoreTab = "apps" | "library" | "alerts" | "account";

export default function NativeRoot() {
  const [space, setSpace] = useState<Space>("store");
  const [storeTab, setStoreTab] = useState<StoreTab>("apps");
  const [storeSearch, setStoreSearch] = useState("");
  const [pendingListingSlug, setPendingListingSlug] = useState<string | null>(null);
  const [authErrorMessage, setAuthErrorMessage] = useState<string | null>(null);
  const [hasSession, setHasSession] = useState(false);
  const invitationCheckUserId = useRef<string | null>(null);

  useEffect(() => {
    let mounted = true;
    const attemptInvitationAcceptance = async (session: { user: { id: string } } | null) => {
      const sessionUserId = session?.user.id ?? null;
      if (!sessionUserId) {
        invitationCheckUserId.current = null;
        return;
      }
      if (invitationCheckUserId.current === sessionUserId) return;

      invitationCheckUserId.current = sessionUserId;
      try {
        const { error } = await supabase.rpc("accept_team_invitation");
        if (error) throw error;
      } catch (error) {
        if (invitationCheckUserId.current === sessionUserId) invitationCheckUserId.current = null;
        console.warn("MAS workspace invitation acceptance check failed", error);
      }
    };
    const refreshUser = async () => {
      try {
        // Read the persisted native session first. getUser() requires a network
        // round-trip and can falsely make a valid offline session look signed out.
        const { data, error } = await supabase.auth.getSession();
        if (error) throw error;
        if (mounted) {
          setHasSession(Boolean(data.session));
          setAuthErrorMessage(null);
          void attemptInvitationAcceptance(data.session);
        }
      } catch (error) {
        if (mounted) {
          setAuthErrorMessage(error instanceof Error ? error.message : "Could not read your MAS sign-in session.");
        }
        console.warn("MAS initial session check failed", error);
      }
    };
    void refreshUser();
    const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
      setHasSession(Boolean(session));
      setAuthErrorMessage(null);
      if (!session) {
        invitationCheckUserId.current = null;
      } else {
        // Defer Supabase RPC work until the auth callback has released its lock.
        setTimeout(() => {
          if (mounted) void attemptInvitationAcceptance(session);
        }, 0);
      }
    });

    const handledCallbacks = new Set<string>();
    const handleUrl = async (url: string) => {
      try {
        const callback = new URL(url);
        if (callback.protocol !== "mw.wealthgrid.mas:" || callback.hostname !== "auth" || callback.pathname !== "/callback") return;
        const callbackKey = callback.toString();
        if (handledCallbacks.has(callbackKey)) return;
        handledCallbacks.add(callbackKey);

        const fragment = new URLSearchParams(callback.hash.replace(/^#/, ""));
        const errorMessage = callback.searchParams.get("error_description")
          || callback.searchParams.get("error")
          || fragment.get("error_description")
          || fragment.get("error");
        if (errorMessage) throw new Error(errorMessage);

        const code = callback.searchParams.get("code");
        if (code) {
          const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
          if (exchangeError) throw exchangeError;
        } else {
          const access_token = fragment.get("access_token");
          const refresh_token = fragment.get("refresh_token");
          if (!access_token || !refresh_token) throw new Error("Google sign-in returned no session. Check the redirect URL and try again.");
          const { error: sessionError } = await supabase.auth.setSession({ access_token, refresh_token });
          if (sessionError) throw sessionError;
        }
        setAuthErrorMessage(null);
      } catch (error) {
        const message = error instanceof Error ? error.message : "Could not complete Google sign-in.";
        setAuthErrorMessage(message);
        console.warn("MAS sign-in callback failed", error);
      }
    };
    const urlSubscription = Linking.addEventListener("url", ({ url }) => { void handleUrl(url); });
    void Linking.getInitialURL().then((url) => { if (url) return handleUrl(url); }).catch(() => undefined);
    return () => { mounted = false; authListener.subscription.unsubscribe(); urlSubscription.remove(); };
  }, []);

  const current = space === "developer" ? <DeveloperScreen onExit={() => setSpace("store")} /> : space === "social" ? <SocialScreen onOpenListing={(slug) => { setPendingListingSlug(slug); setStoreSearch(""); setStoreTab("apps"); setSpace("store"); }} onRequireAuth={() => { setStoreTab("account"); setSpace("store"); }} /> : storeTab === "apps" ? <StoreScreen search={storeSearch} onSearchChange={(value) => setStoreSearch(value.slice(0, 120))} onRequireAuth={() => setStoreTab("account")} initialListingSlug={pendingListingSlug} onListingOpened={() => setPendingListingSlug(null)} /> : storeTab === "library" ? <LibraryScreen /> : storeTab === "alerts" ? <NotificationsScreen /> : <AccountScreen authErrorMessage={authErrorMessage} onOpenDeveloper={() => setSpace("developer")} onOpenSocial={() => setSpace("social")} />;

  return <SafeAreaView style={[styles.safeArea, space === "developer" && styles.developerSafeArea]}>
    <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />
    {space === "store" && (storeTab !== "account" && storeTab !== "alerts" || storeTab === "account" && !hasSession) ? <View style={styles.header}>
      <View style={styles.headerFrame}>
        <Image source={require("./assets/mas-logo-mark.png")} style={styles.brandLogo} resizeMode="contain" accessibilityLabel="Malawian App Store" />
        {storeTab === "apps" ? <View style={styles.searchShell}>
          <View style={styles.searchIconWrap}><View style={styles.searchCircle} /><View style={styles.searchHandle} /></View>
          <TextInput value={storeSearch} onChangeText={(value) => setStoreSearch(value.slice(0, 120))} maxLength={120} placeholder="Search apps & websites" accessibilityLabel="Search apps and websites" returnKeyType="search" style={styles.searchInput} />
        </View> : null}
      </View>
    </View> : null}
    {space === "social" ? <View style={styles.socialHeader}>
      <Text style={styles.socialTitle}>Social</Text>
      <TouchableOpacity accessibilityRole="button" onPress={() => setSpace("store")} style={styles.socialBack}><Text style={styles.socialBackText}>App Store</Text></TouchableOpacity>
    </View> : null}
    <View style={styles.body}>
      <View style={styles.contentFrame}>{current}</View>
    </View>
    {space === "store" ? <View style={styles.bottomTabs}><View style={styles.tabsFrame}>{(["apps", "library", "alerts", "account"] as StoreTab[]).map((item) => <TouchableOpacity key={item} accessibilityRole="tab" accessibilityState={{ selected: storeTab === item }} onPress={() => setStoreTab(item)} style={styles.bottomTab}>
        <View style={[styles.bottomIconPill, storeTab === item && styles.bottomIconPillActive]}><BottomTabIcon tab={item} active={storeTab === item} /></View>
        <Text style={[styles.bottomText, storeTab === item && styles.bottomTextActive]}>{item === "apps" ? "Apps" : item === "library" ? "Library" : item === "alerts" ? "Alerts" : "Account"}</Text>
      </TouchableOpacity>)}</View></View> : null}
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#FFFFFF" },
  developerSafeArea: { backgroundColor: "#FFFFFF" },
  header: { minHeight: 56, paddingHorizontal: 12, paddingTop: 8, paddingBottom: 6, backgroundColor: "#FFFFFF", borderBottomWidth: 1, borderBottomColor: "#E2E8F0" },
  headerFrame: { width: "100%", maxWidth: 1024, minHeight: 44, alignSelf: "center", flexDirection: "row", alignItems: "center", gap: 12 },
  brandLogo: { width: 28, height: 28 },
  searchShell: { flex: 1, minWidth: 0, minHeight: 44, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, borderRadius: 24, borderWidth: 1, borderColor: "#CBD5E1", backgroundColor: "#F8FAFC" },
  searchIconWrap: { width: 17, height: 17, justifyContent: "center" },
  searchCircle: { width: 11, height: 11, borderWidth: 1.8, borderColor: "#64748B", borderRadius: 7 },
  searchHandle: { position: "absolute", width: 6, height: 1.8, backgroundColor: "#64748B", right: 0, bottom: 1, transform: [{ rotate: "45deg" }] },
  searchInput: { flex: 1, minWidth: 0, padding: 0, color: "#202124", fontSize: 14, backgroundColor: "transparent" },
  socialHeader: { minHeight: 52, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: "#FFFFFF" },
  socialTitle: { color: "#172B4D", fontSize: 18, fontWeight: "800" },
  socialBack: { minHeight: 38, justifyContent: "center", paddingHorizontal: 12, borderRadius: 9, borderWidth: 1, borderColor: "#1877F2", backgroundColor: "#FFFFFF" },
  socialBackText: { color: "#1765CC", fontSize: 12, fontWeight: "700" },
  tabsFrame: { width: "100%", maxWidth: 1024, alignSelf: "center", flexDirection: "row" },
  body: { flex: 1, width: "100%" },
  contentFrame: { flex: 1, width: "100%", maxWidth: 1024, alignSelf: "center" },
  bottomTabs: { backgroundColor: "#FFFFFF", paddingTop: 4, paddingBottom: 3, borderTopWidth: 1, borderTopColor: "#CBD5E1" },
  bottomTab: { flex: 1, minHeight: 58, alignItems: "center", justifyContent: "center", paddingVertical: 3, gap: 2 },
  bottomIconPill: { width: 58, height: 29, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  bottomIconPillActive: { backgroundColor: "#E8F0FE" },
  bottomText: { color: "#475569", fontSize: 11, fontWeight: "600" },
  bottomTextActive: { color: "#202124", fontWeight: "700" },
});

function BottomTabIcon({ tab, active }: { tab: StoreTab; active: boolean }) {
  const color = active ? "#1877F2" : "#64748B";
  if (tab === "apps") return <View style={iconStyles.grid}>{[0, 1, 2, 3].map((n) => <View key={n} style={[iconStyles.gridCell, { backgroundColor: color }]} />)}</View>;
  if (tab === "library") return <View style={[iconStyles.book, { borderColor: color }]}><View style={[iconStyles.bookLine, { backgroundColor: color }]} /><View style={[iconStyles.bookLineShort, { backgroundColor: color }]} /></View>;
  if (tab === "alerts") return <View style={iconStyles.bellWrap}><View style={[iconStyles.bell, { backgroundColor: color }]} /><View style={[iconStyles.bellBase, { backgroundColor: color }]} /><View style={[iconStyles.bellDot, { backgroundColor: color }]} /></View>;
  return <View style={iconStyles.userWrap}><View style={[iconStyles.userHead, { backgroundColor: color }]} /><View style={[iconStyles.userBody, { backgroundColor: color }]} /></View>;
}

const iconStyles = StyleSheet.create({
  grid: { width: 18, height: 18, flexDirection: "row", flexWrap: "wrap", gap: 3, alignContent: "center", justifyContent: "center" },
  gridCell: { width: 6.5, height: 6.5, borderRadius: 2 },
  book: { width: 15, height: 17, borderWidth: 2, borderRadius: 3, justifyContent: "center", alignItems: "center", gap: 3 },
  bookLine: { width: 8, height: 2, borderRadius: 1 },
  bookLineShort: { width: 6, height: 2, borderRadius: 1 },
  bellWrap: { width: 20, height: 20, alignItems: "center", justifyContent: "center" },
  bell: { width: 13, height: 13, borderTopLeftRadius: 7, borderTopRightRadius: 7, borderBottomLeftRadius: 3, borderBottomRightRadius: 3 },
  bellBase: { width: 17, height: 2, borderRadius: 1, marginTop: 1 },
  bellDot: { width: 3, height: 3, borderRadius: 2, position: "absolute", top: 1 },
  userWrap: { width: 20, height: 20, alignItems: "center", justifyContent: "center", gap: 2 },
  userHead: { width: 7, height: 7, borderRadius: 4 },
  userBody: { width: 15, height: 8, borderTopLeftRadius: 9, borderTopRightRadius: 9 },
});
