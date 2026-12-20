import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Image, Linking, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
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

const socialLinks: Array<{ key: keyof DeveloperProfile; label: string }> = [
  { key: "website_url", label: "Website" },
  { key: "github_url", label: "GitHub" },
  { key: "portfolio_url", label: "Portfolio" },
  { key: "x_url", label: "X" },
  { key: "linkedin_url", label: "LinkedIn" },
  { key: "instagram_url", label: "Instagram" },
  { key: "youtube_url", label: "YouTube" },
];

export default function NativeDeveloperProfileScreen({
  developerId,
  onOpenListing,
}: {
  developerId: string;
  onOpenListing: (listing: ProfileListing) => void;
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
          .eq("developer_id", developerId).eq("status", "published").order("downloads", { ascending: false }),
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

  if (messageOpen) return <NativeDeveloperInboxScreen initialRecipientId={developerId} onBack={() => setMessageOpen(false)} />;

  return (
    <View style={styles.root}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        <View style={styles.coverStage}>
          {coverUrl ? <Image source={{ uri: coverUrl }} style={styles.cover} resizeMode="cover" /> : <View style={styles.coverFallback} />}
          <View style={styles.avatarShell}>
            {avatarUrl ? <Image source={{ uri: avatarUrl }} style={styles.avatar} /> : <Text style={styles.avatarLetter}>{displayName.slice(0, 1).toUpperCase()}</Text>}
          </View>
        </View>
        <View style={styles.identityCard}>
          <View style={styles.identityRow}>
            <View style={styles.identityCopy}>
              <View style={styles.nameRow}>
                <Text style={styles.name}>{displayName}</Text>
                {profile?.kyc_status === "approved" ? <MaterialCommunityIcons accessibilityLabel="Facebook-style verified badge" name="check-decagram" size={22} color="#0866FF" /> : null}
              </View>

            </View>
          </View>
          {profile?.bio ? <Text style={styles.bio}>{profile.bio}</Text> : null}
          <View style={styles.profileActions}>
            {currentUserId !== developerId ? <TouchableOpacity accessibilityRole="button" disabled={followBusy} onPress={() => void toggleFollow()} style={[styles.followButton, following && styles.followingButton]}><Text style={[styles.followButtonText, following && styles.followingButtonText]}>{followBusy ? "Please wait…" : following ? "Following" : "Follow"}</Text></TouchableOpacity> : null}
            {currentUserId !== developerId ? <TouchableOpacity accessibilityRole="button" onPress={() => setMessageOpen(true)} style={styles.messageButton}><Ionicons name="chatbubble-outline" size={16} color={BLUE} /><Text style={styles.messageButtonText}>Message</Text></TouchableOpacity> : null}
          </View>
          <Text style={styles.followerCount}>{followerCount.toLocaleString()} followers</Text>
          <View style={styles.socialRow}>
            {socialLinks.map((item) => {
              const value = profile?.[item.key];
              return typeof value === "string" && value.trim() ? (
                <TouchableOpacity key={item.key} accessibilityRole="link" onPress={() => void openExternal(value)} style={styles.socialLink}>
                  <Text style={styles.socialText}>{item.label}</Text>
                  <Ionicons name="open-outline" size={12} color={BLUE} />
                </TouchableOpacity>
              ) : null;
            })}
          </View>
        </View>

        {error ? <View style={styles.errorBox}><Text style={styles.errorText}>{error}</Text><TouchableOpacity onPress={() => void load()} style={styles.retry}><Text style={styles.retryText}>Retry</Text></TouchableOpacity></View> : null}
        {loading ? <ActivityIndicator color={BLUE} style={styles.loader} /> : null}

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Featured projects</Text>
          <Text style={styles.sectionSubtitle}>Projects published outside Malawian App Store.</Text>
          {projects.length ? projects.map((project) => (
            <View key={project.id} style={styles.projectCard}>
              {projectImages[project.id] ? <Image source={{ uri: projectImages[project.id] }} style={styles.projectImage} resizeMode="cover" /> : null}
              <View style={styles.projectCopy}>
                <Text style={styles.projectTitle}>{project.title}</Text>
                <Text style={styles.projectType}>{project.project_type.replace(/_/g, " ")}</Text>
                {project.description ? <Text style={styles.projectDescription}>{project.description}</Text> : null}
                <TouchableOpacity accessibilityRole="link" onPress={() => void openExternal(project.url)} style={styles.projectLink}>
                  <Text style={styles.projectLinkText}>Open project</Text><Ionicons name="open-outline" size={14} color={BLUE} />
                </TouchableOpacity>
              </View>
            </View>
          )) : !loading ? <Text style={styles.empty}>No featured projects yet.</Text> : null}
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Published listings</Text>
          {listings.length ? listings.map((item) => (
            <View key={item.id} style={styles.listingCard}>
              <TouchableOpacity accessibilityRole="button" onPress={() => onOpenListing(item)} style={styles.listingHeader}>
                {item.iconDisplayUrl ? <Image source={{ uri: item.iconDisplayUrl }} style={styles.listingIcon} /> : <View style={[styles.listingIcon, styles.iconFallback]}><Text style={styles.iconLetter}>{item.name.slice(0, 1).toUpperCase()}</Text></View>}
                <View style={styles.listingCopy}>
                  <Text numberOfLines={1} style={styles.listingName}>{item.name}</Text>
                  <Text numberOfLines={2} style={styles.listingTagline}>{item.tagline || item.category}</Text>
                  <Text style={styles.listingMeta}>{item.kind === "website" ? "Website" : "App"} · {Number(item.downloads ?? 0).toLocaleString()} {item.kind === "website" ? "visits" : "installs"}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color="#444746" />
              </TouchableOpacity>
              <NativeScreenshotGallery
                screenshots={item.screenshotDisplayUrls ?? []}
                title={item.name}
                showTitle={false}
                frameStyle={styles.previewFrame}
                imageStyle={styles.previewImage}
              />
            </View>
          )) : !loading ? <Text style={styles.empty}>No published listings yet.</Text> : null}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#FFFFFF" },
  content: { paddingBottom: 36 },
  coverStage: { width: "100%", height: 150, position: "relative", marginBottom: 42 },
  cover: { width: "100%", height: 150, backgroundColor: "#D3E3FD" },
  coverFallback: { width: "100%", height: 150, backgroundColor: "#D3E3FD" },
  identityCard:  { marginHorizontal: 16, marginTop: 0, padding: 0, borderRadius: 0, borderWidth: 0, backgroundColor: "transparent" },
  identityRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  avatarShell: { position: "absolute", left: 32, bottom: -44, width: 88, height: 88, borderRadius: 44, borderWidth: 4, borderColor: "#FFFFFF", backgroundColor: "#F1F6FD", overflow: "hidden", alignItems: "center", justifyContent: "center", elevation: 3, shadowColor: "#000000", shadowOpacity: 0.12, shadowRadius: 5, shadowOffset: { width: 0, height: 2 } },
  avatar: { width: 80, height: 80, borderRadius: 40 },
  avatarLetter: { color: BLUE, fontSize: 24, fontWeight: "800" },
  identityCopy: { flex: 1, minWidth: 0 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  name: { flexShrink: 1, color: "#1F1F1F", fontFamily: "Roboto", fontSize: 24, fontWeight: "700" },

  bio: { fontFamily: "Roboto", color: "#444746", fontSize: 14, lineHeight: 20, marginTop: 13 },
  profileActions: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 16 },
  followButton: { minHeight: 42, flex: 1, borderRadius: 999, alignItems: "center", justifyContent: "center", backgroundColor: "#D3E3FD" },
  followButtonText: { fontFamily: "Roboto", color: BLUE, fontSize: 14, fontWeight: "700" },
  followingButton: { backgroundColor: "#F1F3F4" },
  followingButtonText: { color: "#3C4043" },
  messageButton: { minHeight: 42, flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, borderRadius: 999, borderWidth: 1, borderColor: "#DADCE0", backgroundColor: "#FFFFFF" },
  messageButtonText: { fontFamily: "Roboto", color: BLUE, fontSize: 14, fontWeight: "700" },
  followerCount: { fontFamily: "Roboto", color: "#5F6368", fontSize: 12, marginTop: 8 },
  socialRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 },
  socialLink: { minHeight: 34, flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 10, borderRadius: 17, backgroundColor: "#D3E3FD" },
  socialText: { fontFamily: "Roboto", color: BLUE, fontSize: 11, fontWeight: "700" },
  section: { marginTop: 22, paddingHorizontal: 16 },
  sectionTitle: { color: "#1F1F1F", fontFamily: "Roboto", fontSize: 20, fontWeight: "700" },
  sectionSubtitle: { fontFamily: "Roboto", color: "#444746", fontSize: 12, marginTop: 4, marginBottom: 10 },
  projectCard:  { borderWidth: 0, borderRadius: 0, overflow: "visible", backgroundColor: "transparent", marginTop: 14, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: "#DADCE0" },
  projectImage: { width: "100%", height: 142, backgroundColor: "#F1F5F9" },
  projectCopy:  { paddingHorizontal: 0, paddingVertical: 10 },
  projectTitle: { fontFamily: "Roboto", color: "#1F1F1F", fontSize: 16, fontWeight: "700" },
  projectType: { fontFamily: "Roboto", color: "#444746", fontSize: 11, textTransform: "capitalize", marginTop: 4 },
  projectDescription: { fontFamily: "Roboto", color: "#444746", fontSize: 13, lineHeight: 19, marginTop: 7 },
  projectLink: { flexDirection: "row", alignItems: "center", gap: 5, alignSelf: "flex-start", marginTop: 10, minHeight: 36 },
  projectLinkText: { fontFamily: "Roboto", color: BLUE, fontSize: 13, fontWeight: "700" },
  listingCard: { backgroundColor: "transparent", paddingTop: 0, paddingBottom: 14, paddingHorizontal: 0, marginBottom: 12 },
  listingHeader: { paddingHorizontal: 2, flexDirection: "row", alignItems: "center", gap: 14, minHeight: 76 },
  listingIcon: { width: 64, height: 64, borderRadius: 16, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E8EDF4", shadowColor: "#0F2742", shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.16, shadowRadius: 5, elevation: 4 },
  iconFallback: { alignItems: "center", justifyContent: "center" },
  iconLetter: { color: BLUE, fontSize: 20, fontWeight: "800" },
  listingCopy: { flex: 1, minWidth: 0, justifyContent: "center" },
  listingName: { fontFamily: "Roboto", color: "#1F1F1F", fontSize: 16, fontWeight: "600" },
  listingTagline: { fontFamily: "Roboto", color: "#444746", fontSize: 13, marginTop: 3 },
  listingMeta: { fontFamily: "Roboto", color: "#444746", fontSize: 12, marginTop: 5 },
  previewFrame: { width: 136, height: 168, borderRadius: 12, overflow: "hidden", borderWidth: 1, borderColor: "#DADCE0", backgroundColor: "#F8F9FA", padding: 3 },
  previewImage: { width: "100%", height: "100%", borderRadius: 9, backgroundColor: "#EFF4FA" },
  empty:  { fontFamily: "Roboto", color: "#444746", fontSize: 14, paddingVertical: 12 },
  errorBox: { marginHorizontal: 16, marginTop: 12, padding: 12, borderRadius: 10, backgroundColor: "#FFF7ED" },
  errorText: { fontFamily: "Roboto", color: "#9A3412", fontSize: 13, lineHeight: 17 },
  retry: { alignSelf: "flex-start", paddingVertical: 9 },
  retryText: { fontFamily: "Roboto", color: BLUE, fontSize: 13, fontWeight: "700" },
  loader: { marginTop: 18 },
});
