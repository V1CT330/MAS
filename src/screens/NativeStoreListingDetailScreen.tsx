import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Linking,
  Share,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { supabase } from "../lib/supabase";
import type { StoreListing } from "./StoreScreen";
import NativeScreenshotGallery from "../components/NativeScreenshotGallery";
import { Alert } from "../components/MasAlertHost";

const BLUE = "#0B57D0";

function isSecureHttpsUrl(value: string | null | undefined): value is string {
  if (!value) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

async function openSecureUrl(value: string) {
  if (!isSecureHttpsUrl(value)) throw new Error("Only valid secure HTTPS links can be opened.");
  await Linking.openURL(value);
}

type VersionRow = {
  id: string;
  version: string;
  file_url: string | null;
  size_bytes: number | null;
  changelog: string | null;
  created_at: string;
};
type ReviewRow = {
  id: string;
  user_id: string;
  rating: number;
  body: string | null;
  created_at: string;
};
type DeveloperRow = {
  id: string;
  display_name: string | null;
  developer_name: string | null;
  kyc_status: string | null;
  website_url?: string | null;
  location?: string | null;
};

function formatBytes(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(Number(value)) || Number(value) < 0) return "Size unavailable";
  const bytes = Number(value);
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let size = bytes / 1024;
  let index = 0;
  while (size >= 1024 && index < units.length - 1) {
    size /= 1024;
    index += 1;
  }
  return `${size.toFixed(size >= 10 ? 0 : 1)} ${units[index]}`;
}
function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString();
}

export default function NativeStoreListingDetailScreen({
  listing,
  onBack,
  onRequireAuth,
  onOpenDeveloperProfile,
  similarListings = [],
  onOpenSimilar,
}: {
  listing: StoreListing;
  onBack: () => void;
  onRequireAuth: () => void;
  onOpenDeveloperProfile: (developerId: string) => void;
  similarListings?: StoreListing[];
  onOpenSimilar?: (item: StoreListing) => void;
}) {
  const [userId, setUserId] = useState<string | null>(null);
  const [versions, setVersions] = useState<VersionRow[]>([]);
  const [reviews, setReviews] = useState<ReviewRow[]>([]);
  const [developer, setDeveloper] = useState<DeveloperRow | null>(null);
  const [installedVersionId, setInstalledVersionId] = useState<string | null>(null);
  const [pendingInstallVersionId, setPendingInstallVersionId] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [rating, setRating] = useState(5);
  const [reviewBody, setReviewBody] = useState("");
  const [editingReviewId, setEditingReviewId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [reviewBusy, setReviewBusy] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [dataError, setDataError] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [aboutExpanded, setAboutExpanded] = useState(false);
  const [ratingExpanded, setRatingExpanded] = useState(false);

  const latest = versions[0] ?? null;
  const displayDeveloper = developer?.developer_name || developer?.display_name
    || listing.developer?.developer_name || listing.developer?.display_name || "MAS developer";
  const averageRating = reviews.length
    ? reviews.reduce((total, review) => total + Number(review.rating || 0), 0) / reviews.length
    : Number(listing.rating_avg ?? 0);
  const reviewCount = reviews.length || Number(listing.rating_count ?? 0);
  const ratingDistribution = [5, 4, 3, 2, 1].map((stars) => ({
    stars,
    count: reviews.filter((review) => Math.round(review.rating) === stars).length,
  }));
  const ratingTotal = ratingDistribution.reduce((total, item) => total + item.count, 0);
  const isWebsite = listing.kind === "website";
  const displayListingName = listing.name.replace(/\s+website$/i, "").trim();

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setDataError("");
    try {
      const authResult = await supabase.auth.getSession();
      if (authResult.error) throw authResult.error;
      const currentUserId = authResult.data.session?.user?.id ?? null;
      setUserId(currentUserId);
      const [versionResult, reviewResult, developerResult] = await Promise.all([
        supabase.from("listing_versions")
          .select("id,version,file_url,size_bytes,changelog,created_at")
          .eq("listing_id", listing.id)
          .in("status", ["released", "published"])
          .order("created_at", { ascending: false }),
        supabase.from("reviews")
          .select("id,user_id,rating,body,created_at,helpful_count,not_helpful_count")
          .eq("listing_id", listing.id)
          .order("created_at", { ascending: false }),
        supabase.from("public_profiles")
          .select("id,display_name,developer_name,kyc_status,website_url,location")
          .eq("id", listing.developer_id)
          .maybeSingle(),
      ]);
      if (versionResult.error) throw versionResult.error;
      if (reviewResult.error) throw reviewResult.error;
      if (developerResult.error) throw developerResult.error;
      const versionRows = (versionResult.data ?? []) as VersionRow[];
      setVersions(versionRows);
      const loadedReviews = (reviewResult.data ?? []) as ReviewRow[];
      setReviews(loadedReviews);
      const ownReview = currentUserId ? loadedReviews.find((review) => review.user_id === currentUserId) : null;
      setEditingReviewId(ownReview?.id ?? null);
      setRating(ownReview?.rating ?? 5);
      setReviewBody(ownReview?.body ?? "");
      setDeveloper((developerResult.data ?? null) as DeveloperRow | null);
      if (currentUserId) {
        const [installedResult, savedResult] = await Promise.all([
          listing.kind === "app"
            ? supabase.from("installed_apps").select("id,installed_version_id").eq("user_id", currentUserId).eq("listing_id", listing.id).maybeSingle()
            : Promise.resolve({ data: null, error: null }),
          supabase.from("wishlist").select("id").eq("user_id", currentUserId).eq("listing_id", listing.id).maybeSingle(),
        ]);
        if (installedResult.error) throw installedResult.error;
        if (savedResult.error) throw savedResult.error;
        setInstalledVersionId(installedResult.data?.installed_version_id ?? null);
        setSaved(Boolean(savedResult.data?.id));
      } else {
        setInstalledVersionId(null);
        setSaved(false);
      }
    } catch (error) {
      setDataError(error instanceof Error ? error.message : "Some listing details could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [listing.id, listing.developer_id, listing.kind]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  useEffect(() => {
    const refreshDetail = () => { void loadDetail(); };
    const channel = supabase.channel("mas-native-listing-detail-" + listing.id)
      .on("postgres_changes", { event: "*", schema: "public", table: "listing_versions", filter: "listing_id=eq." + listing.id }, refreshDetail)
      .on("postgres_changes", { event: "*", schema: "public", table: "reviews", filter: "listing_id=eq." + listing.id }, refreshDetail)
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [listing.id, loadDetail]);

  useEffect(() => {
    if (listing.status !== "published") return;
    let active = true;
    void (async () => {
      try {
        const { data, error: sessionError } = await supabase.auth.getSession();
        if (sessionError) throw sessionError;
        if (!active) return;
        const { error } = await supabase.from("view_events").insert({
          listing_id: listing.id,
          user_id: data.session?.user?.id ?? null,
          device: "Mobile",
          country: null,
        });
        if (error) console.warn("MAS listing detail view could not be recorded.", error);
      } catch (error) {
        console.warn("MAS listing detail view could not be recorded.", error);
      }
    })();
    return () => { active = false; };
  }, [listing.id, listing.status]);

  const handleGet = async () => {
    setNotice("");
    if (isWebsite) {
      if (!isSecureHttpsUrl(listing.website_url)) {
        throw new Error("This website does not have a valid secure HTTPS address.");
      }
      await openSecureUrl(listing.website_url);
      const { error } = await supabase.rpc("register_install", { _listing_id: listing.id, _device: "Mobile" });
      if (error) console.warn("MAS website visit could not be recorded.", error);
      setNotice("Website opened.");
      return;
    }
    if (!userId) {
      setNotice("Sign in to your MAS account to download this package.");
      onRequireAuth();
      return;
    }
    if (!latest?.file_url || !latest.version) {
      throw new Error("This listing does not have an approved, downloadable package yet.");
    }
    const filename = `${listing.name.replace(/[^a-z0-9-_]+/gi, "-")}-${latest.version}.${listing.kind === "app" ? "apk" : "zip"}`;
    const { data, error } = await supabase.storage.from("app-assets").createSignedUrl(latest.file_url, 3600, { download: filename });
    if (error || !data?.signedUrl) throw new Error("Could not prepare the secure download. Please try again.");
    await Linking.openURL(data.signedUrl);
    const { error: registerError } = await supabase.rpc("register_install", { _listing_id: listing.id, _device: "Android" });
    setPendingInstallVersionId(latest.id !== installedVersionId ? latest.id : null);
    setNotice(registerError
      ? "The download opened, but MAS could not record the download activity. After installing, confirm below to update your Installed library."
      : latest.id !== installedVersionId
        ? "Download started. Install the package from your downloads, then confirm below so it appears in your Installed library."
        : "Download started. Open the package from your downloads to install it.");
  };

  const confirmInstall = async () => {
    if (!userId || listing.kind !== "app" || !pendingInstallVersionId) return;
    const { error } = await supabase.from("installed_apps").upsert(
      { user_id: userId, listing_id: listing.id, installed_version_id: pendingInstallVersionId },
      { onConflict: "user_id,listing_id" },
    );
    if (error) throw error;
    setInstalledVersionId(pendingInstallVersionId);
    setPendingInstallVersionId(null);
    setNotice("Confirmed. This app is now in your Installed library.");
  };

  const toggleSave = async () => {
    if (!userId) {
      setNotice("Sign in to save this listing to your library.");
      onRequireAuth();
      return;
    }
    if (saved) {
      const { data, error } = await supabase.from("wishlist").select("id").eq("user_id", userId).eq("listing_id", listing.id).maybeSingle();
      if (error) throw error;
      if (data?.id) {
        const result = await supabase.from("wishlist").delete().eq("id", data.id);
        if (result.error) throw result.error;
      }
      setSaved(false);
      setNotice("Removed from saved listings.");
    } else {
      const { error } = await supabase.from("wishlist").insert({ user_id: userId, listing_id: listing.id });
      if (error) throw error;
      setSaved(true);
      setNotice("Saved to your library.");
    }
  };

  const submitReview = async () => {
    if (!userId) {
      setNotice("Sign in to leave a review.");
      onRequireAuth();
      return;
    }
    setReviewBusy(true);
    setNotice("");
    try {
      if (editingReviewId) {
        const { error } = await supabase.from("reviews")
          .update({ rating, body: reviewBody.trim() || null })
          .eq("id", editingReviewId)
          .eq("listing_id", listing.id)
          .eq("user_id", userId);
        if (error) throw error;
        setNotice("Review updated.");
      } else {
        const { error } = await supabase.from("reviews").insert({
          listing_id: listing.id, user_id: userId, rating, body: reviewBody.trim() || null,
        });
        if (error) throw error;
        setNotice("Review posted.");
      }
      await loadDetail();
      setRatingExpanded(false);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not post your review.");
    } finally {
      setReviewBusy(false);
    }
  };

  const shareListing = async () => {
    await Share.share({
      title: listing.name,
      message: listing.name + " on Malawian App Store" + (listing.tagline ? " — " + listing.tagline : "") + "\nhttps://malawian-app-store-j6pm.vercel.app/apps/" + encodeURIComponent(listing.slug),
    });
  };

  const submitReport = async () => {
    if (!userId) { onRequireAuth(); return; }
    const { error } = await supabase.from("reports").insert({
      listing_id: listing.id, user_id: userId, kind: "other", details: "Reported from native listing details",
    });
    if (error) throw error;
    setNotice("Report submitted for review.");
  };

  const reportListing = async () => {
    if (!userId) { onRequireAuth(); return; }
    setMenuOpen(false);
    Alert.alert("Report this listing?", "Send this listing to the MAS moderation team for review?", [
      { text: "Cancel", style: "cancel" },
      { text: "Report", style: "destructive", onPress: () => { void runAction(submitReport); } },
    ]);
  };

  const voteReview = async (reviewId: string, helpful: boolean) => {
    if (!userId) { onRequireAuth(); return; }
    const { data: existing, error: readError } = await supabase.from("review_votes")
      .select("id").eq("review_id", reviewId).eq("user_id", userId).maybeSingle();
    if (readError) throw readError;
    if (existing?.id) {
      const { error } = await supabase.from("review_votes").update({ is_helpful: helpful }).eq("id", existing.id);
      if (error) throw error;
    } else {
      const { error } = await supabase.from("review_votes").insert({ review_id: reviewId, user_id: userId, is_helpful: helpful });
      if (error) throw error;
    }
    await loadDetail();
  };

  const runAction = async (action: () => Promise<void>) => {
    setActionBusy(true);
    setNotice("");
    try {
      await action();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "That action could not be completed.");
    } finally {
      setActionBusy(false);
    }
  };

  const primaryLabel = isWebsite
    ? "Open website"
    : listing.kind === "app"
      ? installedVersionId && installedVersionId !== latest?.id ? "Download update" : installedVersionId ? "Download again" : "Install"
      : listing.kind === "ai_agent" ? "Download AI agent" : "Download extension";

  return (
    <View style={styles.root}>
      <View style={styles.topBar}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Back" onPress={onBack} style={styles.backButton}>
          <Ionicons name="arrow-back" size={24} color="#202124" />
        </TouchableOpacity>
        <TouchableOpacity onPress={() => setMenuOpen((value) => !value)} accessibilityRole="button" accessibilityLabel="More listing options" style={styles.topMenuButton}>
          <Ionicons name="ellipsis-vertical" size={22} color="#202124" />
        </TouchableOpacity>
      </View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        {dataError ? <Text accessibilityRole="alert" style={styles.error}>{dataError}</Text> : null}
        <View style={styles.headerCard}>
          {listing.iconDisplayUrl
            ? <Image source={{ uri: listing.iconDisplayUrl }} style={styles.appIcon} resizeMode="cover" />
            : <View style={[styles.appIcon, styles.iconFallback]}><Text style={styles.iconLetter}>{listing.name.slice(0, 1).toUpperCase()}</Text></View>}
          <View style={styles.headerCopy}>
            <View style={styles.titleBlock}>
              <View style={styles.titleLine}>
                <Text style={styles.appName} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.72}>{displayListingName}</Text>
                {["verified", "approved"].includes((developer?.kyc_status ?? "").toLowerCase()) ? <Ionicons name="checkmark-circle" size={18} color={BLUE} /> : null}
              </View>
            </View>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={`View ${displayDeveloper} developer profile`} onPress={() => onOpenDeveloperProfile(listing.developer_id)} style={styles.developerLink}>
              <Text style={styles.developerName}>{displayDeveloper}</Text>
            </TouchableOpacity>
            <View style={styles.badges}>
              <Text style={styles.badge}>{listing.kind === "app" ? "Android APK" : listing.kind.replace("_", " ")}</Text>
              <Text style={styles.badgeOutline}>{listing.category}</Text>
            </View>
          </View>
          {menuOpen ? <View style={styles.menu}>
            <TouchableOpacity onPress={() => { setMenuOpen(false); void runAction(shareListing); }} style={styles.menuItem}><Ionicons name="share-outline" size={18} color="#202124" /><Text style={styles.menuText}>Share</Text></TouchableOpacity>
            <TouchableOpacity onPress={() => { setMenuOpen(false); void runAction(toggleSave); }} style={styles.menuItem}><Ionicons name="bookmark-outline" size={18} color="#202124" /><Text style={styles.menuText}>{saved ? "Remove from wishlist" : "Add to wishlist"}</Text></TouchableOpacity>
            <TouchableOpacity onPress={() => void runAction(reportListing)} style={styles.menuItem}><Ionicons name="flag-outline" size={18} color="#202124" /><Text style={styles.menuText}>Flag</Text></TouchableOpacity>
          </View> : null}
        </View>

        <View style={styles.stats}>
          <View style={styles.stat}>
            <Text style={styles.statValue}>{averageRating.toFixed(1)}</Text>
            <Text style={styles.statStars}>★★★★★</Text>
            <Text style={styles.statLabel}>{reviewCount} reviews</Text>
          </View>
          <View style={styles.stat}>
            <Text style={styles.statValue}>{Number(listing.downloads ?? 0).toLocaleString()}</Text>
            <Text style={styles.statLabel}>{isWebsite ? "Visits" : "Installs"}</Text>
          </View>
          <View style={styles.stat}>
            <Text style={styles.statValue}>{latest?.version ?? "N/A"}</Text>
            <Text style={styles.statLabel}>Version</Text>
          </View>
          <View style={[styles.stat, styles.lastStat]}>
            <View style={styles.ageRatingIcon}><Ionicons name="people-outline" size={19} color="#5F6368" /></View>
            <Text style={styles.statValueSmall}>{listing.age_rating || "Not rated"}</Text>
            <Text style={styles.statLabel}>Age rating</Text>
          </View>
        </View>

        <View style={styles.actions}>
          <TouchableOpacity disabled={actionBusy || loading} accessibilityRole="button" onPress={() => void runAction(handleGet)} style={[styles.primaryButton, (actionBusy || loading) && styles.disabled]}>
            {actionBusy ? <ActivityIndicator color="#FFFFFF" /> : <Ionicons name={isWebsite ? "open-outline" : "download-outline"} size={18} color="#FFFFFF" />}
            <Text style={styles.primaryText}>{actionBusy ? "Please wait…" : primaryLabel}</Text>
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={saved ? "Remove from saved" : "Save listing"} disabled={actionBusy} onPress={() => void runAction(toggleSave)} style={styles.circleAction}>
            <Ionicons name={saved ? "bookmark" : "bookmark-outline"} size={23} color={BLUE} />
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Share listing" disabled={actionBusy} onPress={() => void runAction(shareListing)} style={styles.circleAction}>
            <Ionicons name="share-outline" size={23} color="#0F9D58" />
          </TouchableOpacity>
        </View>
        {userId && listing.kind === "app" && pendingInstallVersionId ? <TouchableOpacity disabled={actionBusy} onPress={() => void runAction(confirmInstall)} style={styles.secondaryButton}>
          <Ionicons name="checkmark-circle-outline" size={17} color={BLUE} />
          <Text style={styles.secondaryText}>I installed this app</Text>
        </TouchableOpacity> : null}
        {notice ? <Text accessibilityRole="alert" style={styles.notice}>{notice}</Text> : null}

        <NativeScreenshotGallery
          screenshots={listing.screenshotDisplayUrls ?? []}
          title={listing.name}
          frameStyle={[styles.screenshotFrame, isWebsite && styles.websiteScreenshotFrame]}
          imageStyle={styles.screenshot}
          showTitle={false}
        />

        {listing.description ? <View style={styles.panel}>
          <View style={styles.sectionHeader}><Text style={styles.sectionTitle}>About this app</Text><TouchableOpacity onPress={() => setAboutExpanded((value) => !value)}><Text style={styles.linkText}>{aboutExpanded ? "Show less" : "See more"}</Text></TouchableOpacity></View>
          <Text numberOfLines={aboutExpanded ? undefined : 5} style={styles.body}>{listing.description}</Text>
          {listing.permissions?.length ? <Text style={styles.muted}>Permissions: {listing.permissions.join(", ")}</Text> : <Text style={styles.muted}>Permissions not provided.</Text>}
          <View style={styles.tagRow}>{(listing.tags ?? []).map((tag) => <Text key={tag} style={styles.tag}>{tag}</Text>)}</View>
          <TouchableOpacity onPress={() => setAboutExpanded((value) => !value)} style={styles.detailsLink}><Text style={styles.detailsLinkText}>App details</Text><Ionicons name="chevron-forward" size={18} color="#5F6368" /></TouchableOpacity>
        </View> : null}

        <View style={[styles.panel, styles.whatsNewPanel]}>
          <Text style={[styles.sectionTitle, styles.whatsNewTitle]}>What's new</Text>
          {loading ? <ActivityIndicator color={BLUE} /> : versions.length ? versions.map((version) => <View key={version.id} style={styles.versionRow}>
            <Text style={styles.versionTitle}>Version {version.version}</Text>
            <Text style={styles.muted}>{formatDate(version.created_at)} · {formatBytes(version.size_bytes)}</Text>
            {version.changelog ? <Text style={styles.body}>{version.changelog}</Text> : null}
          </View>) : <Text style={styles.muted}>No versions published yet.</Text>}
        </View>

        <View style={styles.panel}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Data safety</Text>
            <Ionicons name="arrow-forward" size={20} color="#202124" />
          </View>
          <View style={styles.dataSafetyContent}>
            <View style={styles.dataSafetyIcon}><Ionicons name="shield-checkmark-outline" size={19} color={BLUE} /></View>
            <View style={styles.dataSafetyCopy}>
          {listing.data_safety_shared != null && listing.data_safety_collected != null && listing.data_safety_encrypted_in_transit != null ? <>
            <Text style={styles.body}>Data shared: {(listing.data_safety_shared ?? []).join(", ") || "None declared"}</Text>
            <Text style={styles.body}>Data collected: {(listing.data_safety_collected ?? []).join(", ") || "None declared"}</Text>
            <Text style={styles.body}>Encrypted in transit: {listing.data_safety_encrypted_in_transit ? "Yes" : "No"}</Text>
            {listing.data_safety_deletion_available != null ? <Text style={styles.body}>Data deletion requests: {listing.data_safety_deletion_available ? "Available" : "Not available"}</Text> : null}
            {isSecureHttpsUrl(listing.data_safety_deletion_url) ? <TouchableOpacity onPress={() => void runAction(() => openSecureUrl(listing.data_safety_deletion_url as string))}><Text style={styles.linkText}>Request data deletion</Text></TouchableOpacity> : null}
            <Text style={styles.muted}>Developer-provided declaration. Last updated {listing.data_safety_updated_at ? formatDate(listing.data_safety_updated_at) : "not recorded"}.</Text>
          </> : <Text style={styles.body}>The developer has not submitted a complete data safety declaration. MAS does not assume that no data is collected or shared.</Text>}
            {isSecureHttpsUrl(listing.privacy_policy_url) ? <TouchableOpacity onPress={() => void runAction(() => openSecureUrl(listing.privacy_policy_url as string))}><Text style={styles.linkText}>Privacy policy</Text></TouchableOpacity> : null}
            </View>
          </View>
        </View>

        <View style={styles.panel}>
          <Text style={styles.sectionTitle}>Reviews</Text>
          <View style={styles.ratingSummary}>
            <View style={styles.ratingScoreBlock}>
              <Text style={styles.ratingScore}>{averageRating.toFixed(1)}</Text>
              <View style={styles.reviewStars}>{[1, 2, 3, 4, 5].map((value) => <Ionicons key={value} name={value <= Math.round(averageRating) ? "star" : "star-outline"} size={15} color="#F9AB00" />)}</View>
              <Text style={styles.muted}>{reviewCount} reviews</Text>
            </View>
            <View style={styles.ratingBars}>
              {ratingDistribution.map((item) => <View key={item.stars} style={styles.ratingBarRow}>
                <Text style={styles.ratingBarLabel}>{item.stars}</Text>
                <View style={styles.ratingBarTrack}><View style={[styles.ratingBarFill, { width: `${ratingTotal ? (item.count / ratingTotal) * 100 : 0}%` }]} /></View>
              </View>)}
            </View>
          </View>
          {userId ? <View style={styles.reviewForm}>
            <View style={styles.ratingCompactRow}>
              <View style={styles.ratingAvatar}><Ionicons name="person" size={19} color="#FFFFFF" /></View>
              <TouchableOpacity style={styles.ratingPrompt} onPress={() => setRatingExpanded(true)}>
                <Text style={styles.ratingPromptText}>{editingReviewId ? "Edit your review" : "Tap a star to rate this app"}</Text>
              </TouchableOpacity>
              <View style={styles.stars}>
                {[1, 2, 3, 4, 5].map((value) => <TouchableOpacity key={value} accessibilityRole="button" accessibilityLabel={`Rate ${value} stars`} onPress={() => { setRating(value); setRatingExpanded(true); }} style={styles.starButton}>
                  <Ionicons name={ratingExpanded && value <= rating ? "star" : "star-outline"} size={22} color={ratingExpanded && value <= rating ? BLUE : "#9CA3AF"} />
                </TouchableOpacity>)}
              </View>
            </View>
            {ratingExpanded ? <>
            <TextInput value={reviewBody} onChangeText={setReviewBody} maxLength={600} multiline placeholder="Share how this app works for you" placeholderTextColor="#94A3B8" style={styles.reviewInput} />
            <TouchableOpacity disabled={reviewBusy} onPress={() => void submitReview()} style={[styles.reviewButton, reviewBusy && styles.disabled]}>
              {reviewBusy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.reviewButtonText}>{editingReviewId ? "Save changes" : "Post review"}</Text>}
            </TouchableOpacity>
            {editingReviewId ? <TouchableOpacity disabled={reviewBusy} onPress={() => {
              const ownReview = reviews.find((item) => item.id === editingReviewId);
              if (ownReview) {
                setRating(ownReview.rating);
                setReviewBody(ownReview.body ?? "");
              }
              setRatingExpanded(false);
            }} style={styles.cancelReviewButton}><Text style={styles.cancelReviewText}>Discard changes</Text></TouchableOpacity> : null}
            </> : null}
          </View> : <Text style={styles.body}>Sign in to leave a review.</Text>}
          {loading ? <ActivityIndicator color={BLUE} /> : reviews.length ? reviews.map((review) => <View key={review.id} style={styles.reviewRow}>
            <View style={styles.reviewStars}>{[1, 2, 3, 4, 5].map((value) => <Ionicons key={value} name={value <= Math.round(review.rating) ? "star" : "star-outline"} size={14} color={value <= Math.round(review.rating) ? "#3B82F6" : "#DADCE0"} />)}</View>
            {review.body ? <Text style={styles.body}>{review.body}</Text> : null}
            <View style={styles.reviewMetaRow}>
              <Text style={styles.muted}>{formatDate(review.created_at)}</Text>
              {userId === review.user_id ? <TouchableOpacity accessibilityRole="button" onPress={() => {
                setEditingReviewId(review.id);
                setRating(review.rating);
                setReviewBody(review.body ?? "");
                setRatingExpanded(true);
                setNotice("You are editing your review.");
              }} style={styles.editReviewButton}><Ionicons name="create-outline" size={15} color={BLUE} /><Text style={styles.editReviewText}>Edit</Text></TouchableOpacity> : null}
            </View>
            <View style={styles.voteRow}>
              <Text style={styles.muted}>Was this helpful?</Text>
              <TouchableOpacity onPress={() => void runAction(() => voteReview(review.id, true))} style={styles.voteButton}><Text style={styles.voteText}>Yes · {(review as any).helpful_count ?? 0}</Text></TouchableOpacity>
              <TouchableOpacity onPress={() => void runAction(() => voteReview(review.id, false))} style={styles.voteButton}><Text style={styles.voteText}>No · {(review as any).not_helpful_count ?? 0}</Text></TouchableOpacity>
            </View>
          </View>) : <Text style={styles.muted}>No reviews yet.</Text>}
        </View>

        {similarListings.filter((item) => item.id !== listing.id && item.status === "published" && item.category === listing.category).slice(0, 8).length ? <View style={styles.panel}>
          <Text style={styles.sectionTitle}>Similar apps</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.similarRow}>
            {similarListings.filter((item) => item.id !== listing.id && item.status === "published" && item.category === listing.category).slice(0, 8).map((item) => <TouchableOpacity key={item.id} onPress={() => onOpenSimilar?.(item)} style={styles.similarCard}>
              {item.iconDisplayUrl ? <Image source={{ uri: item.iconDisplayUrl }} style={styles.similarIcon} /> : <View style={[styles.similarIcon, styles.iconFallback]}><Text style={styles.iconLetter}>{item.name.slice(0, 1).toUpperCase()}</Text></View>}
              <Text numberOfLines={2} style={styles.similarName}>{item.name}</Text>
              <Text style={styles.muted}>{Number(item.rating_count ?? 0) ? Number(item.rating_avg ?? 0).toFixed(1) + " ★" : "New"}</Text>
            </TouchableOpacity>)}
          </ScrollView>
        </View> : null}

        <View style={styles.trust}>
          <Ionicons name="shield-checkmark" size={17} color="#16A34A" />
          <Text style={styles.trustText}>Listings are published by KYC verified Malawian developers.</Text>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, minHeight: 0, backgroundColor: "#FFFFFF" },
  contentMenuButton: { width: 36, height: 40, alignItems: "center", justifyContent: "center", borderRadius: 999 },
  topBar: { width: "100%", height: 56, flexShrink: 0, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, backgroundColor: "#FFFFFF", borderBottomWidth: 1, borderBottomColor: "#F1F3F4", zIndex: 10 },
  topMenuButton: { width: 40, height: 40, alignItems: "center", justifyContent: "center", borderRadius: 999 },
  menu: { position: "absolute", top: 48, right: 8, width: 190, paddingVertical: 5, borderRadius: 12, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E8EAED", elevation: 8, zIndex: 20 },
  menuItem: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 13 },
  menuText: { color: "#202124", fontSize: 13, fontWeight: "600" },
  sectionHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  linkText: { color: BLUE, fontSize: 12, fontWeight: "700", marginTop: 6 },
  detailsLink: { minHeight: 40, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderTopWidth: 1, borderTopColor: "#E8EAED", marginTop: 10 },
  detailsLinkText: { color: "#202124", fontSize: 13, fontWeight: "700" },
  tagRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 },
  tag: { color: "#3C4043", backgroundColor: "#FFFFFF", paddingHorizontal: 11, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: "#DADCE0", fontSize: 12, fontWeight: "500" },
  voteRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 7, marginTop: 7 },
  voteButton: { paddingHorizontal: 9, paddingVertical: 5, borderWidth: 1, borderColor: "#DADCE0", borderRadius: 999 },
  voteText: { color: "#3C4043", fontSize: 10, fontWeight: "600" },
  similarRow: { gap: 12, paddingVertical: 8 },
  similarCard: { width: 104, alignItems: "flex-start" },
  similarIcon: { width: 96, height: 96, borderRadius: 20, backgroundColor: "#F1F3F4" },
  similarName: { color: "#202124", fontSize: 12, fontWeight: "700", marginTop: 6 },

  backButton: { width: 40, height: 40, alignItems: "center", justifyContent: "center", borderRadius: 999 },
  content: { width: "100%", maxWidth: 360, alignSelf: "center", paddingHorizontal: 16, paddingTop: 12, paddingBottom: 80 },
  headerCard: { width: "100%", flexDirection: "row", alignItems: "center", gap: 14, padding: 0, borderRadius: 0, borderWidth: 0, borderColor: "transparent", backgroundColor: "#FFFFFF" },
  appIcon: { width: 68, height: 68, borderRadius: 16, backgroundColor: "#EFF4FA", borderWidth: 1, borderColor: "#E5E7EB" },
  iconFallback: { alignItems: "center", justifyContent: "center" },
  iconLetter: { fontSize: 26, fontWeight: "800", color: BLUE },
  headerCopy: { flex: 1, minWidth: 0 },
  titleBlock: { flex: 1, minWidth: 0, flexDirection: "column", alignItems: "flex-start" },
  titleLine: { width: "100%", flexDirection: "row", alignItems: "center", flexWrap: "nowrap", gap: 5 },
  appName: { flexShrink: 1, fontFamily: "Roboto", fontSize: 22, lineHeight: 28, fontWeight: "600", color: "#202124" },
  developerLink: { alignSelf: "flex-start", marginTop: 4 },
  developerName: { fontFamily: "Roboto", fontSize: 15, color: "#1A73E8", fontWeight: "600" },
  badges: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 7, marginTop: 8 },
  badge: { overflow: "hidden", height: 28, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: "#E8F0FE", color: BLUE, fontSize: 12, lineHeight: 16, fontWeight: "500", textTransform: "capitalize" },
  badgeOutline: { overflow: "hidden", height: 28, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 0, borderColor: "transparent", backgroundColor: "#F1F3F4", color: "#444746", fontSize: 12, lineHeight: 16, fontWeight: "500" },
  stats: { flexDirection: "row", gap: 0, marginTop: 24, marginBottom: 18 },
  stat: { flex: 1, minWidth: 0, alignItems: "center", justifyContent: "center", paddingVertical: 3, paddingHorizontal: 3, borderRightWidth: 1, borderRightColor: "#DADCE0" },
  statValue: { fontFamily: "Roboto", fontSize: 18, fontWeight: "500", color: "#202124" },
  statValueSmall: { fontFamily: "Roboto", fontSize: 12, lineHeight: 16, fontWeight: "600", color: "#202124", textAlign: "center" },
  ageRatingIcon: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: "#F1F3F4", marginBottom: 3 },
  lastStat: { borderRightWidth: 0 },
  statStars: { color: "#C4C7C5", fontSize: 10, letterSpacing: 1, marginTop: 1 },
  statLabel: { fontFamily: "Roboto", fontSize: 12, lineHeight: 16, color: "#5F6368", marginTop: 3, textAlign: "center" },
  actions: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 8 },
  primaryButton: { flex: 1, height: 44, minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 9, paddingHorizontal: 12, marginTop: 0, borderRadius: 999, backgroundColor: BLUE },
  primaryText: { fontFamily: "Roboto", color: "#FFFFFF", fontSize: 15, fontWeight: "700" },
  circleAction: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "#D1D5DB", borderRadius: 999, backgroundColor: "#F8FAFC" },
  secondaryButton: { minHeight: 46, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, marginTop: 9, borderRadius: 999, borderWidth: 1, borderColor: "#D7E3F5", backgroundColor: "#FFFFFF" },
  secondaryText: { color: BLUE, fontSize: 14, fontWeight: "700" },
  disabled: { opacity: 0.55 },
  notice: { marginTop: 10, padding: 11, borderRadius: 9, backgroundColor: "#D3E3FD", color: "#1D4ED8", fontSize: 12, lineHeight: 17 },
  error: { marginBottom: 10, padding: 10, borderRadius: 8, backgroundColor: "#E7F3FF", color: "#0866FF", fontSize: 12 },
  section: { marginTop: 20 },
  sectionTitle: { fontFamily: "Roboto", fontSize: 18, lineHeight: 24, fontWeight: "600", color: "#202124", marginBottom: 12 },
  screenshots: { gap: 12, paddingVertical: 4, paddingRight: 8 },
  screenshotFrame: { width: 104, height: 185, borderRadius: 12, borderWidth: 1, borderColor: "#E5E7EB", padding: 0, backgroundColor: "#F8FAFC", overflow: "hidden" },
  websiteScreenshotFrame: { width: 104, height: 185, borderRadius: 12 },
  screenshot: { width: "100%", height: "100%", borderRadius: 10, backgroundColor: "#EFF4FA" },
  panel: { marginTop: 24, padding: 0, borderWidth: 0, borderRadius: 0, backgroundColor: "#FFFFFF" },
  whatsNewPanel: { marginTop: 24, padding: 16, borderRadius: 16, backgroundColor: "#EDF3FD" },
  whatsNewTitle: { marginBottom: 12, fontSize: 18, lineHeight: 24, fontWeight: "600" },
  body: { fontFamily: "Roboto", fontSize: 14, lineHeight: 20, fontWeight: "400", color: "#4B5563" },
  muted: { fontFamily: "Roboto", fontSize: 11, lineHeight: 17, color: "#444746", marginTop: 4 },
  versionRow: { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: "#DADCE0" },
  versionTitle: { alignSelf: "flex-start", fontSize: 12, fontWeight: "600", color: BLUE, backgroundColor: "#DCE8FA", paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, overflow: "hidden" },
  ratingSummary: { flexDirection: "row", alignItems: "center", gap: 24, marginTop: 4, marginBottom: 24 },
  ratingScoreBlock: { minWidth: 92, alignItems: "center" },
  ratingScore: { fontFamily: "Roboto", fontSize: 44, lineHeight: 52, fontWeight: "700", color: BLUE },
  ratingBars: { flex: 1, gap: 5 },
  ratingBarRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  ratingBarLabel: { width: 10, color: "#5F6368", fontSize: 12, textAlign: "right" },
  ratingBarTrack: { flex: 1, height: 8, overflow: "hidden", borderRadius: 99, backgroundColor: "#E8EAED" },
  ratingBarFill: { height: 8, borderRadius: 99, backgroundColor: "#F9AB00" },
  yourRatingTitle: { fontFamily: "Roboto", fontSize: 18, lineHeight: 24, fontWeight: "500", color: "#202124", marginBottom: 10 },
  reviewForm: { padding: 12, marginBottom: 16, borderRadius: 14, backgroundColor: "#EFF6FF" },
  ratingCompactRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  ratingAvatar: { width: 32, height: 32, borderRadius: 16, backgroundColor: "#CBD5E1", alignItems: "center", justifyContent: "center" },
  ratingPrompt: { flex: 1, minWidth: 0 },
  ratingPromptText: { color: "#4B5563", fontSize: 12, lineHeight: 16 },
  dataSafetyContent: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  dataSafetyIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: "#E4EEFC", alignItems: "center", justifyContent: "center" },
  dataSafetyCopy: { flex: 1, minWidth: 0 },
  stars: { flexDirection: "row", alignItems: "center", gap: 0, marginTop: 0 },
  starButton: { minWidth: 20, minHeight: 32, alignItems: "center", justifyContent: "center" },
  reviewInput: { minHeight: 88, maxHeight: 150, marginTop: 10, padding: 12, borderRadius: 9, borderWidth: 1, borderColor: "#DADCE0", backgroundColor: "#FFFFFF", color: "#1F1F1F", textAlignVertical: "top", fontSize: 14 },
  reviewButton: { minHeight: 40, alignSelf: "flex-start", alignItems: "center", justifyContent: "center", paddingHorizontal: 16, marginTop: 9, borderRadius: 999, backgroundColor: BLUE },
  reviewButtonText: { color: "#FFFFFF", fontSize: 13, fontWeight: "800" },
  cancelReviewButton: { minHeight: 40, alignSelf: "flex-start", justifyContent: "center", paddingHorizontal: 12, marginTop: 7 },
  cancelReviewText: { color: "#5F6368", fontSize: 13, fontWeight: "600" },
  reviewMetaRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  editReviewButton: { minHeight: 32, flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8 },
  editReviewText: { color: BLUE, fontSize: 12, fontWeight: "700" },
  reviewRow: { paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: "#DADCE0" },
  reviewStars: { flexDirection: "row", alignItems: "center", gap: 2 },
  trust: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 18, paddingHorizontal: 2 },
  trustText: { flex: 1, fontSize: 11, lineHeight: 16, color: "#444746" },
});
