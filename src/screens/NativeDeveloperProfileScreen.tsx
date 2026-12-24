import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, Image, Linking, ScrollView, Share, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { supabase } from "../lib/supabase";
import type { StoreListing } from "./StoreScreen";
import NativeScreenshotGallery from "../components/NativeScreenshotGallery";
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
  website_url: string | null;
  github_url: string | null;
  portfolio_url: string | null;
  facebook_url: string | null;
  x_url: string | null;
  linkedin_url: string | null;
  instagram_url: string | null;
  youtube_url: string | null;
};
type PortfolioProject = {
  id: string;
  title: string;
  description: string | null;
  project_type: string;
  url: string;
  image_url: string | null;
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
  const [projects, setProjects] = useState<PortfolioProject[]>([]);
  const [projectImages, setProjectImages] = useState<Record<string, string>>({});
  const [listings, setListings] = useState<ProfileListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [following, setFollowing] = useState(false);
  const [followerCount, setFollowerCount] = useState(0);
  const [followBusy, setFollowBusy] = useState(false);
  const [messageOpen, setMessageOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const authResult = await supabase.auth.getUser();
      const viewerId = authResult.data.user?.id ?? null;
      setCurrentUserId(viewerId);
      const [profileResult, listingResult, projectResult, followCountResult, followStateResult] = await Promise.all([
        supabase.from("public_profiles")
          .select("id,display_name,developer_name,avatar_url,kyc_status,bio,cover_image_url,website_url,github_url,portfolio_url,facebook_url,x_url,linkedin_url,instagram_url,youtube_url")
          .eq("id", developerId).maybeSingle(),
        supabase.from("listings")
          .select("id,developer_id,slug,name,tagline,description,category,kind,icon_url,screenshots,website_url,price_mwk,status,downloads,rating_avg,rating_count,created_at,updated_at,video_url,promo_images,tags,age_rating,contains_ads,has_in_app_purchases,permissions,data_safety_shared,data_safety_collected,data_safety_encrypted_in_transit,data_safety_deletion_available,data_safety_deletion_url,data_safety_updated_at,privacy_policy_url,support_email,support_address")
          .eq("developer_id", developerId).eq("status", "published").order("created_at", { ascending: false }),
        (supabase as any).from("developer_portfolio_projects")
          .select("id,title,description,project_type,url,image_url,created_at")
          .eq("developer_id", developerId).order("created_at", { ascending: false }),
        supabase.from("developer_follows").select("id", { count: "exact", head: true }).eq("developer_id", developerId),
        viewerId ? supabase.from("developer_follows").select("id").eq("developer_id", developerId).eq("follower_id", viewerId).maybeSingle() : Promise.resolve({ data: null, error: null }),
      ]);
      if (profileResult.error) throw profileResult.error;
      if (!profileResult.data) throw new Error("This developer profile could not be found.");
      const nextProfile = profileResult.data as DeveloperProfile;
      if (followCountResult.error) throw followCountResult.error;
      if (followStateResult.error) throw followStateResult.error;
      setFollowerCount(followCountResult.count ?? 0);
      setFollowing(Boolean(followStateResult.data));
      setProfile(nextProfile);

      if (listingResult.error) {
        setError("Published listings could not be loaded. " + listingResult.error.message);
      } else {
        const rows = await Promise.all((listingResult.data ?? []).map(async (row) => {
          const icon = await resolveProfileImage(row.icon_url);
          const screenshots = await Promise.all(((row.screenshots ?? []) as string[]).map(resolveProfileImage));
          return { ...(row as unknown as StoreListing), iconDisplayUrl: icon, screenshotDisplayUrls: screenshots };
        }));
        setListings(rows);
      }

      if (projectResult.error) {
        console.warn("MAS developer portfolio projects could not be loaded.", projectResult.error);
        setProjects([]);
      } else {
        const rows = (projectResult.data ?? []) as PortfolioProject[];
        setProjects(rows);
        const images = await Promise.all(rows.map(async (item) => [item.id, await resolveProfileImage(item.image_url)] as const));
        setProjectImages(Object.fromEntries(images.filter((item): item is readonly [string, string] => Boolean(item[1]))));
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
  const appListings = useMemo(() => listings.filter((item) => item.kind !== "website"), [listings]);
  const totalDownloads = appListings.reduce((sum, item) => sum + Math.max(0, Number(item.downloads ?? 0)), 0);
  const totalReviews = listings.reduce((sum, item) => sum + Math.max(0, Number(item.rating_count ?? 0)), 0);
  const weightedRating = totalReviews
    ? listings.reduce((sum, item) => sum + Number(item.rating_avg ?? 0) * Number(item.rating_count ?? 0), 0) / totalReviews
    : 0;

  const toggleFollow = async () => {
    if (!currentUserId) { setError("Sign in to follow this developer."); return; }
    if (currentUserId === developerId) { setError("You cannot follow your own developer profile."); return; }
    setFollowBusy(true); setError("");
    try {
      if (following) {
        const { error: deleteError } = await supabase.from("developer_follows").delete().eq("developer_id", developerId).eq("follower_id", currentUserId);
        if (deleteError) throw deleteError;
        setFollowing(false); setFollowerCount(value => Math.max(0, value - 1));
      } else {
        const { error: insertError } = await supabase.from("developer_follows").insert({ developer_id: developerId, follower_id: currentUserId });
        if (insertError) throw insertError;
        setFollowing(true); setFollowerCount(value => value + 1);
      }
    } catch (followError) { setError(followError instanceof Error ? followError.message : "Could not update your follow."); }
    finally { setFollowBusy(false); }
  };

  const openExternal = async (value: string) => {
    try {
      const url = new URL(value);
      if (url.protocol !== "https:") throw new Error("Only secure HTTPS links can be opened.");
      await Linking.openURL(url.toString());
    } catch (openError) {
      setError(openError instanceof Error ? openError.message : "Could not open this link.");
    }
  };

  const shareProfile = async () => {
    try {
      const website = profile?.website_url?.trim();
      await Share.share({ message: website ? `${displayName} — ${website}` : `${displayName} on Malawian App Store` });
    } catch (shareError) {
      setError(shareError instanceof Error ? shareError.message : "Could not share this developer profile.");
    }
  };

  const showMore = () => Alert.alert(displayName, "Developer profile", [
    { text: "Share profile", onPress: () => { void shareProfile(); } },
    { text: "Refresh", onPress: () => { void load(); } },
    { text: "Cancel", style: "cancel" },
  ]);

  if (messageOpen) return <NativeDeveloperInboxScreen initialRecipientId={developerId} onBack={() => setMessageOpen(false)} />;

  const socialItems = [
    { key: "facebook_url" as const, icon: "logo-facebook" as const, label: "Facebook" },
    { key: "instagram_url" as const, icon: "logo-instagram" as const, label: "Instagram" },
    { key: "youtube_url" as const, icon: "logo-youtube" as const, label: "YouTube" },
  ].filter((item) => Boolean(profile?.[item.key]?.trim()));

  return (
    <View style={styles.root}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        <View style={styles.topBar}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Back" onPress={onBack} style={styles.topAction}><Ionicons name="arrow-back" size={24} color="#202124" /></TouchableOpacity>
          <View style={styles.topRight}>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Share developer profile" onPress={() => void shareProfile()} style={styles.topAction}><Ionicons name="share-outline" size={22} color="#202124" /></TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="More options" onPress={showMore} style={styles.topAction}><Ionicons name="ellipsis-vertical" size={22} color="#202124" /></TouchableOpacity>
          </View>
        </View>

        <View style={styles.banner}>
          {coverUrl ? <Image source={{ uri: coverUrl }} style={styles.coverImage} resizeMode="cover" /> : null}
          <View style={styles.bannerOverlay}>
            <Text style={styles.bannerMark}>🌱 🪙</Text>
            <Text style={styles.bannerTitle}>{displayName}</Text>
            <Text style={styles.bannerTagline}>GROW • INVEST • THRIVE</Text>
          </View>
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
          {profile?.bio ? <Text style={styles.tagline}>{profile.bio}</Text> : null}
          <Text style={styles.meta}>Malawi</Text>
        </View>

        {currentUserId !== developerId ? <View style={styles.buttons}>
          <TouchableOpacity accessibilityRole="button" disabled={followBusy} onPress={() => void toggleFollow()} style={[styles.followButton, following && styles.followingButton]}>
            <Text style={[styles.followText, following && styles.followingText]}>{followBusy ? "Please wait…" : following ? "✓ Following" : "+ Follow"}</Text>
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" onPress={() => setMessageOpen(true)} style={styles.messageButton}>
            <Text style={styles.messageText}>Message</Text>
          </TouchableOpacity>
        </View> : null}

        <View style={styles.stats}>
          <View style={styles.stat}><Text style={styles.statValue}>{appListings.length}</Text><Text style={styles.statLabel}>Apps</Text></View>
          <View style={styles.stat}><Text style={styles.statValue}>{totalDownloads.toLocaleString()}</Text><Text style={styles.statLabel}>Downloads</Text></View>
          <View style={styles.stat}><Text style={styles.statValue}>{weightedRating.toFixed(1)}</Text><Text style={styles.statLabel}>Rating</Text></View>
          <View style={styles.stat}><Text style={styles.statValue}>{followerCount.toLocaleString()}</Text><Text style={styles.statLabel}>Followers</Text></View>
        </View>

        {profile?.bio ? <View style={styles.section}><Text style={styles.sectionTitle}>About</Text><Text style={styles.body}>{profile.bio}</Text></View> : null}

        {(profile?.website_url || profile?.facebook_url || profile?.instagram_url || profile?.youtube_url) ? <View style={styles.section}>
          <Text style={styles.sectionTitle}>Contact</Text>
          {profile.website_url ? <TouchableOpacity onPress={() => void openExternal(profile.website_url!)} style={styles.contactRow}><Ionicons name="globe-outline" size={19} color="#5F6368" /><Text style={styles.contactText}>Website</Text></TouchableOpacity> : null}
          {profile.facebook_url ? <TouchableOpacity onPress={() => void openExternal(profile.facebook_url!)} style={styles.contactRow}><Ionicons name="logo-facebook" size={19} color="#1877F2" /><Text style={styles.contactText}>Facebook</Text></TouchableOpacity> : null}
          {profile.instagram_url ? <TouchableOpacity onPress={() => void openExternal(profile.instagram_url!)} style={styles.contactRow}><Ionicons name="logo-instagram" size={19} color="#C13584" /><Text style={styles.contactText}>Instagram</Text></TouchableOpacity> : null}
          {profile.youtube_url ? <TouchableOpacity onPress={() => void openExternal(profile.youtube_url!)} style={styles.contactRow}><Ionicons name="logo-youtube" size={19} color="#EA4335" /><Text style={styles.contactText}>YouTube</Text></TouchableOpacity> : null}
        </View> : null}

        {socialItems.length ? <View style={styles.section}>
          <Text style={styles.sectionTitle}>Social links</Text>
          <View style={styles.socials}>{socialItems.map((item) => <TouchableOpacity key={item.key} accessibilityRole="link" accessibilityLabel={item.label} onPress={() => void openExternal(profile?.[item.key] || "")} style={styles.socialButton}><Ionicons name={item.icon} size={25} color={item.key === "facebook_url" ? "#1877F2" : item.key === "instagram_url" ? "#C13584" : "#EA4335"} /></TouchableOpacity>)}</View>
        </View> : null}

        {appListings.length ? <View style={styles.section}>
          <Text style={styles.sectionTitle}>All apps</Text>
          {appListings.map((item) => <TouchableOpacity key={item.id} accessibilityRole="button" onPress={() => onOpenListing(item)} style={styles.listingRow}>
            {item.iconDisplayUrl ? <Image source={{ uri: item.iconDisplayUrl }} style={styles.listingIcon} /> : <View style={[styles.listingIcon, styles.iconFallback]}><Text style={styles.iconLetter}>{item.name.slice(0, 1).toUpperCase()}</Text></View>}
            <View style={styles.listingCopy}><Text style={styles.listingName}>{item.name}</Text><Text style={styles.small}>{item.category} · ★ {Number(item.rating_avg ?? 0).toFixed(1)}</Text></View>
          </TouchableOpacity>)}
        </View> : null}

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Featured projects</Text>
          <Text style={styles.sectionSubtitle}>Projects published outside Malawian App Store.</Text>
          {projects.length ? projects.map((project) => <View key={project.id} style={styles.projectRow}>
            {projectImages[project.id] ? <Image source={{ uri: projectImages[project.id] }} style={styles.projectImage} resizeMode="cover" /> : null}
            <View style={styles.projectCopy}><Text style={styles.projectTitle}>{project.title}</Text><Text style={styles.small}>{project.project_type.replace(/_/g, " ")}</Text>
              {project.description ? <Text style={styles.body}>{project.description}</Text> : null}
              <TouchableOpacity accessibilityRole="link" onPress={() => void openExternal(project.url)}><Text style={styles.linkText}>Open project</Text></TouchableOpacity>
            </View>
          </View>) : !loading ? <Text style={styles.body}>No featured projects yet.</Text> : null}
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Published listings</Text>
          {listings.length ? listings.map((item) => <View key={item.id} style={styles.publishedListing}>
            <TouchableOpacity accessibilityRole="button" onPress={() => onOpenListing(item)} style={styles.listingRow}>
              {item.iconDisplayUrl ? <Image source={{ uri: item.iconDisplayUrl }} style={styles.listingIcon} /> : <View style={[styles.listingIcon, styles.iconFallback]}><Text style={styles.iconLetter}>{item.name.slice(0, 1).toUpperCase()}</Text></View>}
              <View style={styles.listingCopy}><Text style={styles.listingName}>{item.name}</Text><Text style={styles.small}>{item.tagline || item.category}</Text><Text style={styles.small}>{item.kind === "website" ? "Website" : "App"} · {Number(item.downloads ?? 0).toLocaleString()} {item.kind === "website" ? "visits" : "downloads"}</Text></View>
            </TouchableOpacity>
            <NativeScreenshotGallery screenshots={item.screenshotDisplayUrls ?? []} title={item.name} showTitle={false} frameStyle={styles.previewFrame} imageStyle={styles.previewImage} />
          </View>) : !loading ? <Text style={styles.body}>No published listings yet.</Text> : null}
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Reviews</Text>
          <Text style={styles.score}>{weightedRating.toFixed(1)}</Text>
          <Text style={styles.stars}>☆☆☆☆☆</Text>
          <Text style={styles.small}>{totalReviews.toLocaleString()} reviews</Text>
        </View>

        {error ? <View style={styles.errorBox}><Text style={styles.errorText}>{error}</Text><TouchableOpacity onPress={() => void load()}><Text style={styles.linkText}>Retry</Text></TouchableOpacity></View> : null}
        {loading ? <ActivityIndicator color={BLUE} style={styles.loader} /> : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#FFFFFF" },
  content: { paddingBottom: 36 },
  topBar: { height: 52, paddingHorizontal: 8, flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: "#FFFFFF" },
  topRight: { flexDirection: "row", alignItems: "center" },
  topAction: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  banner: { height: 180, backgroundColor: "#063D2A", alignItems: "center", justifyContent: "center", overflow: "hidden" },
  coverImage: { ...StyleSheet.absoluteFillObject, width: "100%", height: "100%" },
  bannerOverlay: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(3,45,30,0.58)" },
  bannerMark: { fontSize: 34, color: "#FFF5D6" },
  bannerTitle: { color: "#FFF5D6", fontSize: 34, fontFamily: "Roboto", fontWeight: "700", marginTop: 2 },
  bannerTagline: { color: "#FFF5D6", fontSize: 12, letterSpacing: 2.5, marginTop: 3 },
  avatarRow: { height: 47, marginTop: -46, marginBottom: 0, paddingLeft: 16, justifyContent: "flex-start" },
  avatarShell: { width: 92, height: 92, borderRadius: 46, borderWidth: 4, borderColor: "#FFFFFF", backgroundColor: "#063D2A", alignItems: "center", justifyContent: "center", overflow: "hidden" },
  avatar: { width: 84, height: 84, borderRadius: 42 },
  avatarLetter: { color: "#FFD54F", fontSize: 34, fontWeight: "700" },
  identity: { paddingHorizontal: 16, paddingTop: 5 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  name: { flexShrink: 1, color: "#202124", fontFamily: "Roboto", fontSize: 27, fontWeight: "600" },
  tagline: { color: "#3C4043", fontSize: 16, lineHeight: 23, marginTop: 5 },
  meta: { color: "#5F6368", fontSize: 14, marginTop: 4 },
  buttons: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, marginVertical: 20 },
  followButton: { minHeight: 48, minWidth: 138, paddingHorizontal: 28, borderRadius: 999, backgroundColor: BLUE, alignItems: "center", justifyContent: "center" },
  followText: { color: "#FFFFFF", fontSize: 16, fontWeight: "700" },
  followingButton: { backgroundColor: "#E8F0FE" },
  followingText: { color: BLUE },
  messageButton: { minHeight: 48, minWidth: 138, paddingHorizontal: 28, borderRadius: 999, borderWidth: 1, borderColor: "#DADCE0", backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center" },
  messageText: { color: BLUE, fontSize: 16, fontWeight: "700" },
  stats: { flexDirection: "row", justifyContent: "space-around", paddingHorizontal: 6, marginTop: 2, marginBottom: 6 },
  stat: { alignItems: "center", minWidth: 64 },
  statValue: { color: "#202124", fontSize: 18, fontWeight: "600" },
  statLabel: { color: "#5F6368", fontSize: 12, marginTop: 3 },
  section: { paddingHorizontal: 16, marginTop: 25 },
  sectionTitle: { color: "#202124", fontFamily: "Roboto", fontSize: 21, fontWeight: "500", marginBottom: 9 },
  sectionSubtitle: { color: "#5F6368", fontSize: 13, marginTop: -4, marginBottom: 8 },
  body: { color: "#3C4043", fontSize: 15, lineHeight: 23 },
  contactRow: { minHeight: 42, flexDirection: "row", alignItems: "center", gap: 13 },
  contactText: { color: "#3C4043", fontSize: 15 },
  socials: { flexDirection: "row", alignItems: "center", gap: 25, paddingVertical: 4 },
  socialButton: { width: 34, height: 38, alignItems: "center", justifyContent: "center" },
  listingRow: { minHeight: 78, flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 8 },
  listingIcon: { width: 60, height: 60, borderRadius: 14, borderWidth: 1, borderColor: "#E8EAED", backgroundColor: "#FFFFFF" },
  iconFallback: { alignItems: "center", justifyContent: "center", backgroundColor: "#E8F0FE" },
  iconLetter: { color: BLUE, fontSize: 22, fontWeight: "700" },
  listingCopy: { flex: 1, minWidth: 0 },
  listingName: { color: "#202124", fontSize: 16, fontWeight: "600" },
  small: { color: "#5F6368", fontSize: 13, marginTop: 4 },
  projectRow: { paddingVertical: 9 },
  projectImage: { width: "100%", height: 140, backgroundColor: "#F1F3F4" },
  projectCopy: { paddingTop: 9 },
  projectTitle: { color: "#202124", fontSize: 16, fontWeight: "600" },
  linkText: { color: BLUE, fontSize: 14, fontWeight: "600", paddingVertical: 8 },
  publishedListing: { marginBottom: 14 },
  previewFrame: { width: 140, height: 210, borderRadius: 12, overflow: "hidden", backgroundColor: "#FFFFFF" },
  previewImage: { width: "100%", height: "100%", borderRadius: 12, backgroundColor: "#FFFFFF" },
  score: { color: BLUE, fontSize: 48, fontWeight: "500", marginTop: 2 },
  stars: { color: "#F9AB00", fontSize: 22, letterSpacing: 2 },
  errorBox: { marginHorizontal: 16, marginTop: 12, padding: 12, backgroundColor: "#FCE8E6" },
  errorText: { color: "#B3261E", fontSize: 13, lineHeight: 18 },
  loader: { marginTop: 18 },
});
