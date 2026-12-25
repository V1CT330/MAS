import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Image, Linking, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { supabase } from "../lib/supabase";
import type { StoreListing } from "./StoreScreen";
import NativeDeveloperInboxScreen from "./NativeDeveloperInboxScreen";

const BLUE = "#0B57D0";

type DeveloperProfile = {
  id: string;
  display_name: string | null;
  developer_name: string | null;
  avatar_url: string | null;
  kyc_status: string | null;
  bio: string | null;
  cover_image_url: string | null;
  location: string | null;
  contact_email: string | null;
  contact_phone: string | null;
};
type ProfileListing = StoreListing;

async function resolveProfileImage(value: string | null): Promise<string | null> {
  if (!value?.trim()) return null;
  if (/^https?:\/\//i.test(value)) return value;
  const path = value.replace(/^\/+/, "").replace(/^app-assets\//i, "");
  const { data, error } = await supabase.storage.from("app-assets").createSignedUrl(path, 60 * 60);
  return error ? null : data?.signedUrl ?? null;
}

export default function NativeDeveloperProfileScreen({
  developerId,
  onOpenListing,
  onBack,
}: {
  developerId: string;
  onOpenListing: (listing: ProfileListing) => void;
  onBack: () => void;
}) {
  const [profile, setProfile] = useState<DeveloperProfile | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [coverUrl, setCoverUrl] = useState<string | null>(null);
  const [listings, setListings] = useState<ProfileListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [following, setFollowing] = useState(false);
  const [followBusy, setFollowBusy] = useState(false);
  const [messageOpen, setMessageOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const authResult = await supabase.auth.getUser();
      const viewerId = authResult.data.user?.id ?? null;
      setCurrentUserId(viewerId);
      const [profileResult, listingResult, followStateResult] = await Promise.all([
        supabase.from("public_profiles")
          .select("id,display_name,developer_name,avatar_url,kyc_status,bio,cover_image_url,location,contact_email,contact_phone")
          .eq("id", developerId).maybeSingle(),
        supabase.from("listings")
          .select("id,developer_id,slug,name,tagline,description,category,kind,icon_url,screenshots,website_url,price_mwk,status,downloads,rating_avg,rating_count,created_at,updated_at,video_url,promo_images,tags,age_rating,contains_ads,has_in_app_purchases,permissions,data_safety_shared,data_safety_collected,data_safety_encrypted_in_transit,data_safety_deletion_available,data_safety_deletion_url,data_safety_updated_at,privacy_policy_url,support_email,support_address")
          .eq("developer_id", developerId).eq("status", "published").order("created_at", { ascending: false }),
        viewerId
          ? supabase.from("developer_follows").select("id").eq("developer_id", developerId).eq("follower_id", viewerId).maybeSingle()
          : Promise.resolve({ data: null, error: null }),
      ]);
      if (profileResult.error) throw profileResult.error;
      if (!profileResult.data) throw new Error("This developer profile could not be found.");
      if (followStateResult.error) throw followStateResult.error;
      const nextProfile = profileResult.data as DeveloperProfile;
      setProfile(nextProfile);
      setFollowing(Boolean(followStateResult.data));

      if (listingResult.error) {
        setError("The developer's published items could not be loaded. " + listingResult.error.message);
        setListings([]);
      } else {
        const rows = await Promise.all((listingResult.data ?? []).map(async (row) => {
          const icon = await resolveProfileImage(row.icon_url);
          const screenshots = await Promise.all(((row.screenshots ?? []) as string[]).map(resolveProfileImage));
          return { ...(row as unknown as StoreListing), iconDisplayUrl: icon, screenshotDisplayUrls: screenshots };
        }));
        setListings(rows);
      }

      const [avatar, cover] = await Promise.all([
        resolveProfileImage(nextProfile.avatar_url),
        resolveProfileImage(nextProfile.cover_image_url),
      ]);
      setAvatarUrl(avatar);
      setCoverUrl(cover);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load this developer profile. Check your connection and retry.");
    } finally {
      setLoading(false);
    }
  }, [developerId]);

  useEffect(() => { void load(); }, [load]);

  const displayName = profile?.developer_name || profile?.display_name || "Developer";
  const contactEmail = profile?.contact_email?.trim() ?? "";
  const contactPhone = profile?.contact_phone?.trim() ?? "";

  const toggleFollow = async () => {
    if (!currentUserId) { setError("Sign in to follow this developer."); return; }
    if (currentUserId === developerId) { setError("You cannot follow your own developer profile."); return; }
    setFollowBusy(true);
    setError("");
    try {
      if (following) {
        const { error: deleteError } = await supabase.from("developer_follows").delete()
          .eq("developer_id", developerId).eq("follower_id", currentUserId);
        if (deleteError) throw deleteError;
        setFollowing(false);
      } else {
        const { error: insertError } = await supabase.from("developer_follows").insert({
          developer_id: developerId,
          follower_id: currentUserId,
        });
        if (insertError) throw insertError;
        setFollowing(true);
      }
    } catch (followError) {
      setError(followError instanceof Error ? followError.message : "Could not update your follow.");
    } finally {
      setFollowBusy(false);
    }
  };

  const openContact = async (kind: "email" | "phone", value: string) => {
    const target = value.trim();
    if (!target) return;
    try {
      await Linking.openURL(kind === "email" ? "mailto:" + target : "tel:" + target.replace(/[^\d+]/g, ""));
    } catch (contactError) {
      setError(contactError instanceof Error ? contactError.message : "Could not open this contact method.");
    }
  };

  if (messageOpen) {
    return <NativeDeveloperInboxScreen
      initialRecipientId={developerId}
      onBack={() => setMessageOpen(false)}
      audience="customer"
    />;
  }

  return (
    <View style={styles.root}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        <View style={styles.banner}>
          {coverUrl ? <Image source={{ uri: coverUrl }} style={styles.coverImage} resizeMode="cover" /> : <View style={styles.coverFallback} />}
          <View style={styles.coverShade} />
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Back" onPress={onBack} style={styles.backButton}>
            <Ionicons name="arrow-back" size={23} color="#FFFFFF" />
          </TouchableOpacity>
          {currentUserId !== developerId ? <View style={styles.coverActions}>
            <TouchableOpacity accessibilityRole="button" disabled={followBusy} onPress={() => void toggleFollow()} style={[styles.followButton, following && styles.followingButton]}>
              <Text style={[styles.followText, following && styles.followingText]}>
                {followBusy ? "Please wait…" : following ? "Following" : "Follow"}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" onPress={() => setMessageOpen(true)} style={styles.messageButton}>
              <Text style={styles.messageText}>Message</Text>
            </TouchableOpacity>
          </View> : null}
        </View>

        <View style={styles.avatarRow}>
          <View style={styles.avatarShell}>
            {avatarUrl ? <Image source={{ uri: avatarUrl }} style={styles.avatar} /> : <Text style={styles.avatarLetter}>{displayName.slice(0, 1).toUpperCase()}</Text>}
          </View>
        </View>

        <View style={styles.identity}>
          <View style={styles.nameRow}>
            <Text style={styles.name}>{displayName}</Text>
            {profile?.kyc_status === "approved" ? <MaterialCommunityIcons accessibilityLabel="Verified developer" name="check-decagram" size={22} color="#0866FF" /> : null}
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>About</Text>
          <Text style={styles.body}>{profile?.bio?.trim() || "No description provided."}</Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Location</Text>
          <Text style={styles.body}>{profile?.location?.trim() || "Location not provided."}</Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Contact</Text>
          {contactEmail ? <TouchableOpacity accessibilityRole="link" onPress={() => void openContact("email", contactEmail)} style={styles.contactRow}>
            <Ionicons name="mail-outline" size={19} color="#5F6368" />
            <Text style={styles.contactText}>{contactEmail}</Text>
          </TouchableOpacity> : null}
          {contactPhone ? <TouchableOpacity accessibilityRole="link" onPress={() => void openContact("phone", contactPhone)} style={styles.contactRow}>
            <Ionicons name="call-outline" size={19} color="#5F6368" />
            <Text style={styles.contactText}>{contactPhone}</Text>
          </TouchableOpacity> : null}
          {!contactEmail && !contactPhone ? <Text style={styles.body}>No public contact details provided.</Text> : null}
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Published Apps</Text>
          {listings.length ? listings.map((item) => <TouchableOpacity key={item.id} accessibilityRole="button" onPress={() => onOpenListing(item)} style={styles.listingRow}>
            {item.iconDisplayUrl ? <Image source={{ uri: item.iconDisplayUrl }} style={styles.listingIcon} /> : <View style={[styles.listingIcon, styles.iconFallback]}>
              <Text style={styles.iconLetter}>{item.name.slice(0, 1).toUpperCase()}</Text>
            </View>}
            <View style={styles.listingCopy}>
              <Text numberOfLines={2} style={styles.listingName}>{item.name}</Text>
              <Text style={styles.small}>{item.kind === "website" ? "Website" : item.kind === "app" ? "Android APK" : item.kind.replace(/_/g, " ")}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color="#5F6368" />
          </TouchableOpacity>) : !loading ? <Text style={styles.body}>No published apps yet.</Text> : null}
        </View>

        {error ? <View style={styles.errorBox}>
          <Text accessibilityRole="alert" style={styles.errorText}>{error}</Text>
          <TouchableOpacity onPress={() => void load()}><Text style={styles.linkText}>Retry</Text></TouchableOpacity>
        </View> : null}
        {loading ? <ActivityIndicator color={BLUE} style={styles.loader} /> : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, minHeight: 0, backgroundColor: "#FFFFFF" },
  content: { paddingBottom: 36 },
  banner: { width: "100%", height: 220, position: "relative", backgroundColor: "#D3E3FD", overflow: "hidden" },
  coverImage: { ...StyleSheet.absoluteFillObject, width: "100%", height: "100%" },
  coverFallback: { ...StyleSheet.absoluteFillObject, backgroundColor: "#D3E3FD" },
  coverShade: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.16)" },
  backButton: { position: "absolute", top: 8, left: 8, zIndex: 5, width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.35)" },
  coverActions: { position: "absolute", right: 14, bottom: 12, zIndex: 5, flexDirection: "row", alignItems: "center", gap: 8 },
  followButton: { minHeight: 40, minWidth: 86, paddingHorizontal: 16, borderRadius: 999, backgroundColor: "#D2E3FC", alignItems: "center", justifyContent: "center" },
  followText: { color: BLUE, fontSize: 13, fontWeight: "700" },
  followingButton: { backgroundColor: "#FFFFFF" },
  followingText: { color: BLUE },
  messageButton: { minHeight: 40, minWidth: 86, paddingHorizontal: 16, borderRadius: 999, borderWidth: 1, borderColor: "#FFFFFF", backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center" },
  messageText: { color: BLUE, fontSize: 13, fontWeight: "700" },
  avatarRow: { height: 47, marginTop: -46, paddingLeft: 16, justifyContent: "flex-start" },
  avatarShell: { width: 92, height: 92, borderRadius: 46, borderWidth: 4, borderColor: "#FFFFFF", backgroundColor: "#F1F6FD", alignItems: "center", justifyContent: "center", overflow: "hidden", elevation: 3 },
  avatar: { width: 84, height: 84, borderRadius: 42 },
  avatarLetter: { color: BLUE, fontSize: 30, fontWeight: "700" },
  identity: { paddingHorizontal: 16, paddingTop: 5 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  name: { flexShrink: 1, color: "#202124", fontFamily: "Roboto", fontSize: 24, fontWeight: "600" },
  section: { paddingHorizontal: 16, marginTop: 22, borderTopWidth: 0, borderBottomWidth: 0 },
  sectionTitle: { color: "#202124", fontFamily: "Roboto", fontSize: 20, fontWeight: "500", marginBottom: 9 },
  body: { color: "#3C4043", fontFamily: "Roboto", fontSize: 14, lineHeight: 21 },
  contactRow: { minHeight: 42, flexDirection: "row", alignItems: "center", gap: 12 },
  contactText: { color: "#3C4043", fontFamily: "Roboto", fontSize: 14 },
  listingRow: { minHeight: 76, flexDirection: "row", alignItems: "center", gap: 13, paddingVertical: 8 },
  listingIcon: { width: 60, height: 60, borderRadius: 14, borderWidth: 1, borderColor: "#E8EAED", backgroundColor: "#FFFFFF" },
  iconFallback: { alignItems: "center", justifyContent: "center", backgroundColor: "#E8F0FE" },
  iconLetter: { color: BLUE, fontSize: 22, fontWeight: "700" },
  listingCopy: { flex: 1, minWidth: 0 },
  listingName: { color: "#202124", fontFamily: "Roboto", fontSize: 16, fontWeight: "600" },
  small: { color: "#5F6368", fontFamily: "Roboto", fontSize: 12, marginTop: 4 },
  errorBox: { marginHorizontal: 16, marginTop: 16, padding: 12, backgroundColor: "#FCE8E6" },
  errorText: { color: "#B3261E", fontFamily: "Roboto", fontSize: 13, lineHeight: 18 },
  linkText: { color: BLUE, fontSize: 12, fontWeight: "700", marginTop: 6 },
  loader: { marginTop: 18 },
});
