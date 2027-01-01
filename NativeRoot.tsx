import React, { useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { BackHandler, Image, Linking, Pressable, SafeAreaView, StatusBar, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import StoreScreen from "./src/screens/StoreScreen";
import LibraryScreen from "./src/screens/LibraryScreen";
import NotificationsScreen from "./src/screens/NotificationsScreen";
import AccountScreen from "./src/screens/AccountScreen";
import DeveloperScreen from "./src/screens/DeveloperScreen";
import SocialScreen from "./src/screens/SocialScreen";
import NativeCustomerMessagesScreen from "./src/screens/NativeCustomerMessagesScreen";
import { supabase } from "./src/lib/supabase";
import { MasAlertHost } from "./src/components/MasAlertHost";
import { maybeShowMasInterstitial } from "./src/components/MasAds";

type Space = "store" | "developer" | "social" | "inbox";
type StoreTab = "apps" | "library" | "alerts" | "account";

export default function NativeRoot() {
  const [space, setSpace] = useState<Space>("store");
  const [spaceRestored, setSpaceRestored] = useState(false);
  const [storeTab, setStoreTab] = useState<StoreTab>("apps");
  const [storeSearch, setStoreSearch] = useState("");
  const [pendingListingSlug, setPendingListingSlug] = useState<string | null>(null);
  const [pendingSocialProfileId, setPendingSocialProfileId] = useState<string | null>(null);
  const [authErrorMessage, setAuthErrorMessage] = useState<string | null>(null);
  const [listingDetailOpen, setListingDetailOpen] = useState(false);
  const [hasSession, setHasSession] = useState(false);

  useEffect(() => {
    let mounted = true;
    void AsyncStorage.getItem("mas.native.active-space").then((saved) => {
      if (!mounted) return;
      if (saved === "developer" || saved === "social" || saved === "store") setSpace(saved);
    }).catch((error) => {
      console.warn("MAS active section could not be restored.", error);
    }).finally(() => {
      if (mounted) setSpaceRestored(true);
    });
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    if (space !== "store" || storeTab === "apps") return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      setStoreTab("apps");
      return true;
    });
    return () => subscription.remove();
  }, [space, storeTab]);

  useEffect(() => {
    if (!spaceRestored || space === "inbox") return;
    void AsyncStorage.setItem("mas.native.active-space", space).catch((error) => {
      console.warn("MAS active section could not be saved.", error);
    });
  }, [space, spaceRestored]);

  useEffect(() => {
    let mounted = true;
    const attemptInvitationAcceptance = async (session: { user: { id: string } } | null) => {
      if (!session?.user.id) return;
      try {
        const { error } = await supabase.rpc("accept_team_invitation");
        if (error) throw error;
      } catch (error) {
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
    const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
      setHasSession(Boolean(session));
      setAuthErrorMessage(null);
      if (event === "SIGNED_IN" && session) {
        // Recheck even for the same user: a new invitation may have arrived
        // since the previous session check.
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

  if (!spaceRestored) return <View style={{ flex: 1, backgroundColor: "#FFFFFF" }} />;

  const current = space === "inbox" ? <NativeCustomerMessagesScreen onBack={() => { setSpace("store"); setStoreTab("account"); }} /> : space === "developer" ? <DeveloperScreen onExit={() => setSpace("store")} /> : space === "social" ? <SocialScreen initialProfileId={pendingSocialProfileId} onProfileOpened={() => setPendingSocialProfileId(null)} onOpenListing={(slug) => { setPendingListingSlug(slug); setStoreSearch(""); setStoreTab("apps"); setSpace("store"); }} onRequireAuth={() => { setStoreTab("account"); setSpace("store"); }} onExit={() => { setStoreTab("apps"); setSpace("store"); }} /> : storeTab === "apps" ? <StoreScreen search={storeSearch} onSearchChange={(value) => setStoreSearch(value.slice(0, 120))} onRequireAuth={() => setStoreTab("account")} initialListingSlug={pendingListingSlug} onListingOpened={() => { setPendingListingSlug(null); setListingDetailOpen(true); }} onListingClosed={() => { setListingDetailOpen(false); maybeShowMasInterstitial(); }} onDetailPageChange={setListingDetailOpen} /> : storeTab === "library" ? <LibraryScreen /> : storeTab === "alerts" ? <NotificationsScreen /> : <AccountScreen authErrorMessage={authErrorMessage} onOpenDeveloper={() => setSpace("developer")} onOpenSocial={() => setSpace("social")} onOpenInbox={() => setSpace("inbox")} />;

  return <>
    <SafeAreaView style={[styles.safeArea, space === "developer" && styles.developerSafeArea]}>
    <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />
    {space === "store" && storeTab === "apps" && !listingDetailOpen ? <View style={styles.header}>
      <View style={styles.headerFrame}>
        {storeTab === "apps" ? <View style={styles.searchShell}>
          <Image source={require("./assets/mas-logo-mark.png")} style={styles.brandLogo} resizeMode="contain" accessibilityLabel="Malawian App Store" />
          <Ionicons name="search" size={16} color="#5F6368" />
          <TextInput value={storeSearch} onChangeText={(value) => setStoreSearch(value.slice(0, 120))} maxLength={120} placeholder="Search apps & websites" placeholderTextColor="#5F6368" accessibilityLabel="Search apps and websites" returnKeyType="search" style={styles.searchInput} />
        </View> : null}
      </View>
    </View> : null}
    <View style={styles.body}>
      <View style={styles.contentFrame}>{current}</View>
    </View>
    {space === "store" && !(storeTab === "account" && !hasSession) ? <View style={styles.bottomTabs}><View style={styles.tabsFrame}>{(["apps", "library", "alerts", "account"] as StoreTab[]).map((item) => {
      const selected = storeTab === item;
      return <Pressable
        key={item}
        accessibilityRole="tab"
        accessibilityState={{ selected }}
        android_ripple={{ color: "transparent", borderless: false }}
        onPress={() => {
          setSpace("store");
          setStoreTab(item);
          setListingDetailOpen(false);
        }}
        style={styles.bottomTab}
      >
        <View pointerEvents="none" style={[styles.bottomIconPill, selected ? styles.bottomIconPillActive : styles.bottomIconPillInactive]}>
          <BottomTabIcon tab={item} active={selected} />
        </View>
        <Text pointerEvents="none" style={[styles.bottomText, selected && styles.bottomTextActive]}>{item === "apps" ? "Apps" : item === "library" ? "Library" : item === "alerts" ? "Alerts" : "Account"}</Text>
      </Pressable>;
    })}</View></View> : null}
    </SafeAreaView>
    <MasAlertHost />
  </>;
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#FFFFFF" },
  developerSafeArea: { backgroundColor: "#FFFFFF" },
  header: { flexShrink: 0, zIndex: 20, paddingHorizontal: 12, paddingTop: 12, paddingBottom: 8, backgroundColor: "#FFFFFF" },
  headerFrame: { width: "100%", maxWidth: 1024, minHeight: 56, alignSelf: "center", flexDirection: "row", alignItems: "center" },
  brandLogo: { width: 28, height: 28 },
  searchShell: { flex: 1, minWidth: 0, minHeight: 56, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 12, borderRadius: 999, borderWidth: 0, borderColor: "transparent", backgroundColor: "#F1F3F4", shadowColor: "#000000", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.08, shadowRadius: 8, elevation: 2 },
  searchInput: { flex: 1, minWidth: 0, padding: 0, color: "#202124", fontSize: 16, fontFamily: "Roboto", backgroundColor: "transparent" },
  socialHeader: { minHeight: 52, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: "#FFFFFF" },
  socialTitle: { color: "#202124", fontSize: 18, fontWeight: "800" },
  socialBack: { minHeight: 44, justifyContent: "center", paddingHorizontal: 16, borderRadius: 999, borderWidth: 1, borderColor: "#0B57D0", backgroundColor: "#FFFFFF" },
  socialBackText: { color: "#0B57D0", fontSize: 12, fontWeight: "700" },
  tabsFrame: { width: "100%", maxWidth: 1024, alignSelf: "center", flexDirection: "row" },
  body: { flex: 1, minHeight: 0, width: "100%" },
  contentFrame: { flex: 1, minHeight: 0, width: "100%", maxWidth: 1024, alignSelf: "center" },
  bottomTabs: { flexShrink: 0, zIndex: 30, elevation: 12, backgroundColor: "#FFFFFF", paddingTop: 4, paddingBottom: 3, borderTopWidth: 1, borderTopColor: "#DADCE0" },
  bottomTab: { flex: 1, minHeight: 56, alignItems: "center", justifyContent: "center", paddingVertical: 3, gap: 2 },
  bottomIconPill: { width: 64, height: 28, borderRadius: 999, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  bottomIconPillInactive: { backgroundColor: "transparent" },
  bottomIconPillActive: { backgroundColor: "#D2E3FC" },
  bottomText: { color: "#5F6368", fontSize: 11, fontWeight: "600" },
  bottomTextActive: { color: "#202124", fontWeight: "700" },
});

function BottomTabIcon({ tab, active }: { tab: StoreTab; active: boolean }) {
  const color = active ? "#1A73E8" : "#5F6368";
  const iconName =
    tab === "apps" ? "game-controller-outline" :
    tab === "library" ? "grid-outline" :
    tab === "alerts" ? "notifications-outline" :
    "person-outline";
  return <Ionicons name={iconName} size={20} color={color} />;
}
