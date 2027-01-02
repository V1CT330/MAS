import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { ActivityIndicator, Animated, AppState, BackHandler, ToastAndroid, Dimensions, Image, KeyboardAvoidingView, Linking, Modal, PanResponder, Platform, ScrollView, FlatList, Share, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { File as ExpoFile } from "expo-file-system";
import * as DocumentPicker from "expo-document-picker";
import { AudioModule, RecordingPresets, setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus, useAudioRecorder } from "expo-audio";
import { VideoView, useVideoPlayer } from "expo-video";
import { supabase } from "../lib/supabase";
import { Alert } from "../components/MasAlertHost";
import { MasBannerAd, MasNativeAd } from "../components/MasAds";
import { masDeveloperUrl, masSocialPostUrl } from "../shared/mas-links";

type Profile = { id: string; display_name: string | null; developer_name: string | null; bio?: string | null; avatar_url?: string | null; cover_image_url?: string | null; kyc_status?: string | null };
type Post = { id: string; author_id: string; body: string; created_at: string; media_url?: string | null; media_type?: string | null };
type Reel = { id:string; creator_id:string; video_url:string; caption:string; created_at:string };
type ReelComment = { id:string; reel_id:string; author_id:string; parent_comment_id:string|null; body:string; created_at:string };
type Comment = { id: string; post_id: string; author_id: string; body: string; created_at: string; parent_comment_id?: string | null; media_url?: string | null; media_type?: string | null };
type Connection = { id: string; requester_id: string; recipient_id: string; status: "pending" | "accepted" | "declined"; created_at: string };
type Message = { id: string; sender_id: string; recipient_id: string; body: string; created_at: string; read_at: string | null };
type InvestmentProfile = { user_id:string; role:"founder"|"investor"|"both"; organization_name:string|null; headline:string|null; bio:string|null; location:string|null; visibility:"public"|"connections" };
type Opportunity = { id:string; founder_id:string; title:string; description:string; industry:string; stage:string; funding_goal:number|null; currency:string; use_of_funds:string|null; status:"open"|"paused"|"closed"; created_at:string };
type Sponsored = { id:string; headline:string; body:string|null; image_url:string|null; destination_url:string; placements:string[]; starts_at:string|null; ends_at:string|null };
type SearchListing = { id:string; slug:string; name:string; tagline:string|null; kind:string|null; website_url:string|null; icon_url:string|null; icon_display_url?:string|null; developer_id:string };
type RecentSearch = { id:string; label:string; kind:"query"|"person"|"app"; value:string; subtitle?:string; createdAt:number };
type PortfolioProject = { id:string; developer_id:string; title:string; description:string|null; project_type:string; url:string; image_url:string|null; created_at:string };

type SocialCollab = {id:string;creator_id:string;title:string;category:"App Dev"|"Design"|"Content"|"Marketing";skills_needed:string[];description:string;status:"open"|"closed";created_at:string};
type SocialGrant = {id:string;creator_id:string;title:string;sponsor:string;category:"Tech & Apps"|"Startups"|"Creative"|"Community";amount:number|null;currency:"MWK"|"USD";deadline:string|null;eligibility:string;description:string;application_url:string|null;application_method:"in_app"|"external";status:"pending"|"active"|"closed";created_at:string};
type SocialCampaign = {id:string;creator_id:string;title:string;cover_image_url:string|null;category:"Apps & Software"|"Hardware"|"Community"|"Creative";goal_mwk:number;story:string;status:"active"|"closed";supporter_count:number;created_at:string};

type PickedMedia = { uri: string; mimeType: string; fileName: string; mediaType: "image" | "video" };
type Story = { id:string; user_id:string; media_url:string; media_type:"image"|"video"; caption:string|null; created_at:string; expires_at:string; preview_url?:string };
type StoryGroup = { userId:string; stories:Story[] };
const BLUE = "#0B57D0";
const socialDb = supabase as any;
const MAX_MEDIA = 50 * 1024 * 1024;
const BUCKET = "social-media";

async function resolveSocialListingIcon(value: string | null | undefined): Promise<string | null> {
  const raw = value?.trim();
  if (!raw) return null;
  if (/^https?:\/\//i.test(raw)) return raw;
  const objectPath = raw.replace(/^\/+/, "").replace(/^app-assets\//i, "");
  const { data, error } = await supabase.storage.from("app-assets").createSignedUrl(objectPath, 24 * 60 * 60);
  if (error || !data?.signedUrl) {
    console.warn("MAS Social listing icon could not be resolved.", { value: raw, error });
    return null;
  }
  return data.signedUrl;
}

export default function SocialScreen({ onOpenListing, onRequireAuth, onExit, exitLabel = "App Store", onProfilePageChange, initialProfileId, onProfileOpened }: { onOpenListing: (slug: string) => void; onRequireAuth: () => void; onExit: () => void; exitLabel?: string; onProfilePageChange?: (open: boolean) => void; initialProfileId?: string | null; onProfileOpened?: () => void }) {
  const [userId, setUserId] = useState<string | null>(null);
  const [profiles, setProfiles] = useState<Record<string, Profile>>({});
  const [ownAvatarUrl, setOwnAvatarUrl] = useState<string | null>(null);
  const [storyAvatarFailed, setStoryAvatarFailed] = useState(false);
  const [profileAvatarUrls, setProfileAvatarUrls] = useState<Record<string, string>>({});
  const [profileCoverUrls, setProfileCoverUrls] = useState<Record<string, string>>({});
  const [posts, setPosts] = useState<Post[]>([]);
  const [stories, setStories] = useState<Story[]>([]);
  const [storyCreateOpen, setStoryCreateOpen] = useState(false);
  const [storyPicked, setStoryPicked] = useState<PickedMedia | null>(null);
  const [storyCaption, setStoryCaption] = useState("");
  const [storySubmitting, setStorySubmitting] = useState(false);
  const [activeStoryUserId, setActiveStoryUserId] = useState<string | null>(null);
  const [activeStoryIndex, setActiveStoryIndex] = useState(0);
  const storyProgress = useRef(new Animated.Value(0)).current;
  const [likedPostIds, setLikedPostIds] = useState<string[]>([]);
  const [reactionCounts, setReactionCounts] = useState<Record<string, number>>({});
  const [comments, setComments] = useState<Comment[]>([]);
  const [connections, setConnections] = useState<Connection[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(() => new Set());
  const [socialAlerts, setSocialAlerts] = useState<{id:string;title:string;body:string;read:boolean;created_at:string;target_type?:string|null;actor_id?:string|null;post_id?:string|null;comment_id?:string|null;connection_id?:string|null}[]>([]);
  const [investorDirectory,setInvestorDirectory] = useState<InvestmentProfile[]>([]);
  const [opportunities,setOpportunities] = useState<Opportunity[]>([]);
  const [sponsored,setSponsored] = useState<Sponsored[]>([]);
  const [searchAdIndex,setSearchAdIndex] = useState(0);
  const searchAdScroll = useRef<ScrollView | null>(null);
  const [searchListings,setSearchListings] = useState<SearchListing[]>([]);
  const [searchInstallId,setSearchInstallId] = useState<string|null>(null);
  const [searchProjects,setSearchProjects] = useState<PortfolioProject[]>([]);
  const [draft, setDraft] = useState("");
  const [picked, setPicked] = useState<PickedMedia | null>(null);
  const [commentDraft, setCommentDraft] = useState("");
  const [commentTarget, setCommentTarget] = useState<{ postId: string; parentId: string | null } | null>(null);
  const [commentAudio, setCommentAudio] = useState<DocumentPicker.DocumentPickerAsset | null>(null);
  const [commentImage, setCommentImage] = useState<PickedMedia | null>(null);
  const [isRecordingComment, setIsRecordingComment] = useState(false);
  const [commentVoiceMode, setCommentVoiceMode] = useState(false);
  const commentComposerShift = useRef(new Animated.Value(0)).current;
  const commentRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [messageDraft, setMessageDraft] = useState("");
  const [selectedPerson, setSelectedPerson] = useState<string | null>(null);
  const [messageSearchOpen, setMessageSearchOpen] = useState(false);
  const [messageSearchTerm, setMessageSearchTerm] = useState("");
  const [newMessageMode, setNewMessageMode] = useState(false);
  const [notificationSearchOpen, setNotificationSearchOpen] = useState(false);
  const [notificationSearchTerm, setNotificationSearchTerm] = useState("");
  const [dismissedFriendIds, setDismissedFriendIds] = useState<Set<string>>(() => new Set());
  const [friendFilter, setFriendFilter] = useState<"Suggestions"|"Requests"|"All Friends">("Suggestions");
  const [profilePage, setProfilePage] = useState<string | null>(null);
  const [profileTab, setProfileTab] = useState<"Posts"|"Photos"|"Listings"|"About">("Posts");
  const [profileEditorOpen, setProfileEditorOpen] = useState(false);
  const [profileEditorName, setProfileEditorName] = useState("");
  const [profileEditorBio, setProfileEditorBio] = useState("");
  const [profileSaveBusy, setProfileSaveBusy] = useState(false);
  const [profileMediaBusy, setProfileMediaBusy] = useState<"avatar"|"cover"|null>(null);
  const [profileStats, setProfileStats] = useState<Record<string,{posts:number|null;friends:number|null;listings:number|null;apps:number|null}>>({});
  const [focusedPostId, setFocusedPostId] = useState<string | null>(null);
  const [reelsOpen, setReelsOpen] = useState(false);
  const [reels, setReels] = useState<Reel[]>([]);
  const [activeReelIndex, setActiveReelIndex] = useState(0);
  const [likedReelIds, setLikedReelIds] = useState<string[]>([]);
  const [reelLikeCounts, setReelLikeCounts] = useState<Record<string,number>>({});
  const [reelComments, setReelComments] = useState<ReelComment[]>([]);
  const [reelCommentOpen, setReelCommentOpen] = useState(false);
  const [reelCommentTarget, setReelCommentTarget] = useState<string|null>(null);
  const [reelCommentDraft, setReelCommentDraft] = useState("");
  const [reelCommentBusy, setReelCommentBusy] = useState(false);
  const [reelUploadOpen, setReelUploadOpen] = useState(false);
  const [reelPicked, setReelPicked] = useState<PickedMedia|null>(null);
  const [reelCaption, setReelCaption] = useState("");
  const [reelSubmitting, setReelSubmitting] = useState(false);
  const [focusedCommentId, setFocusedCommentId] = useState<string | null>(null);
  const [section, setSection] = useState<"Feed" | "Friends" | "Messages" | "Notifications" | "Search" | "Find Investors" | "Monetization" | "My profile" | "Collabo" | "Grants" | "Crowdfund">("Feed");
  const [collaboFilter,setCollaboFilter] = useState("All");
  const [grantFilter,setGrantFilter] = useState("All");
  const [crowdfundFilter,setCrowdfundFilter] = useState("All");
  const [collabs,setCollabs] = useState<SocialCollab[]>([]);
  const [collabInterests,setCollabInterests] = useState<string[]>([]);
  const [grants,setGrants] = useState<SocialGrant[]>([]);
  const [isSocialAdmin,setIsSocialAdmin] = useState(false);
  const [grantApplications,setGrantApplications] = useState<string[]>([]);
  const [campaigns,setCampaigns] = useState<SocialCampaign[]>([]);
  const [campaignBackings,setCampaignBackings] = useState<string[]>([]);
  const [collabModalOpen,setCollabModalOpen] = useState(false);
  const [collabTitle,setCollabTitle] = useState("");
  const [collabCategory,setCollabCategory] = useState<SocialCollab["category"]>("App Dev");
  const [collabSkills,setCollabSkills] = useState("");
  const [collabDescription,setCollabDescription] = useState("");
  const [grantModalOpen,setGrantModalOpen] = useState(false);
  const [grantTitle,setGrantTitle] = useState("");
  const [grantSponsor,setGrantSponsor] = useState("");
  const [grantCategory,setGrantCategory] = useState<SocialGrant["category"]>("Tech & Apps");
  const [grantAmount,setGrantAmount] = useState("");
  const [grantCurrency,setGrantCurrency] = useState<"MWK"|"USD">("MWK");
  const [grantDeadline,setGrantDeadline] = useState("");
  const [grantEligibility,setGrantEligibility] = useState("");
  const [grantDescription,setGrantDescription] = useState("");
  const [grantApplicationUrl,setGrantApplicationUrl] = useState("");
  const [grantApplicationMethod,setGrantApplicationMethod] = useState<"in_app"|"external">("in_app");
  const [selectedGrant,setSelectedGrant] = useState<SocialGrant|null>(null);
  const [grantApplicationMessage,setGrantApplicationMessage] = useState("");
  const [campaignModalOpen,setCampaignModalOpen] = useState(false);
  const [campaignTitle,setCampaignTitle] = useState("");
  const [campaignCategory,setCampaignCategory] = useState<SocialCampaign["category"]>("Apps & Software");
  const [campaignGoal,setCampaignGoal] = useState("");
  const [campaignStory,setCampaignStory] = useState("");
  const [campaignCover,setCampaignCover] = useState<ImagePicker.ImagePickerAsset|null>(null);

  const [menuOpen,setMenuOpen] = useState(false);
  const [composerOpen,setComposerOpen] = useState(false);
  const [activePostMenu,setActivePostMenu] = useState<string|null>(null);
  const [hiddenPostIds,setHiddenPostIds] = useState<Set<string>>(() => new Set());
  const [editingPostId,setEditingPostId] = useState<string|null>(null);
  const [searchTerm,setSearchTerm] = useState("");
  const [recentSearches,setRecentSearches] = useState<RecentSearch[]>([]);
  const [showAllRecent,setShowAllRecent] = useState(false);
  const [showAllSearchAds,setShowAllSearchAds] = useState(false);
  const [selectedMonetizationTool,setSelectedMonetizationTool] = useState<{title:string;description:string;eligibility:string[]}|null>(null);
  const [hiddenSearchAdIds,setHiddenSearchAdIds] = useState<Set<string>>(() => new Set());
  const [investmentProfile,setInvestmentProfile] = useState<InvestmentProfile|null>(null);
  const [investRole,setInvestRole] = useState<"founder"|"investor"|"both">("both");
  const [investorTab,setInvestorTab] = useState<"Opportunities"|"Investors"|"My Profile">("Opportunities");
  const [publishOpportunityOpen,setPublishOpportunityOpen] = useState(false);
  const [investOrg,setInvestOrg] = useState("");
  const [investHeadline,setInvestHeadline] = useState("");
  const [investBio,setInvestBio] = useState("");
  const [investLocation,setInvestLocation] = useState("");
  const [opportunityTitle,setOpportunityTitle] = useState("");
  const [opportunityDescription,setOpportunityDescription] = useState("");
  const [opportunityIndustry,setOpportunityIndustry] = useState("");
  const [opportunityStage,setOpportunityStage] = useState("idea");
  const [opportunityGoal,setOpportunityGoal] = useState("");
  const [opportunityCurrency,setOpportunityCurrency] = useState("MWK");
  const [opportunityFunds,setOpportunityFunds] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [alertActionBusy, setAlertActionBusy] = useState(false);
  const [error, setError] = useState("");
  const loadGeneration = useRef(0);
  const activeUserId = useRef<string | null>(null);

  const animateCommentVoiceMode = useCallback((voiceMode: boolean) => {
    setCommentVoiceMode(voiceMode);
    Animated.timing(commentComposerShift, { toValue: voiceMode ? 12 : 0, duration: 190, useNativeDriver: true }).start();
  }, [commentComposerShift]);
  const commentComposerPanResponder = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_event, gesture) =>
      Math.abs(gesture.dx) > 12 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.2,
    onPanResponderRelease: (_event, gesture) => {
      if (gesture.dx > 48) animateCommentVoiceMode(true);
      else if (gesture.dx < -36) animateCommentVoiceMode(false);
    },
  }), [animateCommentVoiceMode]);
  useEffect(() => { if (focusedPostId) animateCommentVoiceMode(false); }, [focusedPostId, animateCommentVoiceMode]);
  const previousAppState = useRef(AppState.currentState);
  const isProfilePage = !!profilePage || section === "My profile";
  const isStandalonePage = isProfilePage || !!focusedPostId || composerOpen;
  const lastRootBackPress = useRef(0);

  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      if (menuOpen) {
        lastRootBackPress.current = 0; setMenuOpen(false); return true; }
      if (storyCreateOpen) {
        lastRootBackPress.current = 0; setStoryCreateOpen(false); setStoryPicked(null); return true; }
      if (profileEditorOpen) {
        lastRootBackPress.current = 0; setProfileEditorOpen(false); return true; }
      if (composerOpen) {
        lastRootBackPress.current = 0; setComposerOpen(false); setPicked(null); setDraft(""); return true; }
      if (focusedPostId) {
        lastRootBackPress.current = 0;
        if (focusedCommentId) setFocusedCommentId(null);
        else setFocusedPostId(null);
        return true;
      }
      if (profilePage) {
        lastRootBackPress.current = 0; setProfilePage(null); setSection("Feed"); return true; }
      if (section !== "Feed") {
        lastRootBackPress.current = 0; setSection("Feed"); setFocusedCommentId(null); return true; }
      // In Developer Mode this Social view is a nested workspace page, not a
      // top-level section switch. Return to the Developer dashboard.
      if (exitLabel === "Developer Mode") { onExit(); return true; }
      const now = Date.now();
      if (now - lastRootBackPress.current < 2000) {
        BackHandler.exitApp();
      } else {
        lastRootBackPress.current = now;
        ToastAndroid.show("Press back again to exit", ToastAndroid.SHORT);
      }
      return true;
    });
    return () => subscription.remove();
  }, [composerOpen, exitLabel, focusedCommentId, focusedPostId, menuOpen, onExit, profileEditorOpen, profilePage, section, storyCreateOpen]);

  useEffect(() => { onProfilePageChange?.(isStandalonePage); }, [isStandalonePage, onProfilePageChange]);

  useEffect(() => {
    if (!initialProfileId) return;
    setSection("Feed");
    setFocusedPostId(null);
    setFocusedCommentId(null);
    setProfilePage(initialProfileId);
    setMenuOpen(false);
    if (!profiles[initialProfileId]) {
      void (async () => {
        const { data, error: profileError } = await supabase
          .from("public_profiles")
          .select("id,display_name,developer_name,bio,avatar_url,cover_image_url,kyc_status")
          .eq("id", initialProfileId)
          .maybeSingle();
        if (profileError) {
          setError(profileError.message);
          return;
        }
        if (!data) {
          setError("This developer profile is no longer available.");
          return;
        }
        const profile = data as Profile;
        setProfiles(current => ({ ...current, [initialProfileId]: profile }));
        const [avatar, cover] = await Promise.all([
          resolveSocialListingIcon(profile.avatar_url),
          resolveSocialListingIcon(profile.cover_image_url),
        ]);
        if (avatar) setProfileAvatarUrls(current => ({ ...current, [initialProfileId]: avatar }));
        if (cover) setProfileCoverUrls(current => ({ ...current, [initialProfileId]: cover }));
      })();
    }
    onProfileOpened?.();
  }, [initialProfileId]);

  // Clear account-scoped Social data before showing another account or when
  // authentication can no longer be confirmed.
  const clearSocialState = useCallback(() => {
    activeUserId.current = null;
    setUserId(null);
    setProfiles({});
    setOwnAvatarUrl(null);
    setProfileAvatarUrls({});
    setProfileCoverUrls({});
    setPosts([]);
    setReels([]); setLikedReelIds([]); setReelLikeCounts({}); setReelComments([]);
    setReelCommentOpen(false); setReelCommentTarget(null); setReelCommentDraft("");
    setReelUploadOpen(false); setReelPicked(null); setReelCaption("");
    setStories([]);
    setStoryCreateOpen(false);
    setStoryPicked(null);
    setStoryCaption("");
    setActiveStoryUserId(null);
    setActiveStoryIndex(0);
    setLikedPostIds([]);
    setReactionCounts({});
    setComments([]);
    setConnections([]);
    setMessages([]);
    setDismissedFriendIds(new Set());
    setSocialAlerts([]);
    setInvestorDirectory([]);
    setOpportunities([]);
    setSponsored([]);
    setSearchListings([]);
    setSearchProjects([]);
    setDraft("");
    setPicked(null);
    setCommentDraft("");
    setCommentTarget(null);
    setCommentAudio(null);
    setMessageDraft("");
    setSelectedPerson(null);
    setMessageSearchOpen(false);
    setMessageSearchTerm("");
    setNewMessageMode(false);
    setProfilePage(null);
    setFocusedPostId(null);
    setFocusedCommentId(null);
    setSection("Feed");
    setSearchTerm("");
    setInvestmentProfile(null);
    setInvestRole("both");
    setInvestOrg("");
    setInvestHeadline("");
    setInvestBio("");
    setInvestLocation("");
    setOpportunityTitle("");
    setOpportunityDescription("");
    setOpportunityIndustry("");
    setOpportunityStage("idea");
    setOpportunityGoal("");
    setOpportunityCurrency("MWK");
    setOpportunityFunds("");
    setCollabs([]); setCollabInterests([]); setGrants([]); setIsSocialAdmin(false); setGrantApplications([]); setCampaigns([]); setCampaignBackings([]);
    setCollabModalOpen(false); setGrantModalOpen(false); setCampaignModalOpen(false); setSelectedGrant(null);

  }, []);

  const load = useCallback(async (options: { silent?: boolean } = {}) => {
    const requestId = ++loadGeneration.current;
    const silent = options.silent === true;
    if (!silent) setLoading(true);
    setError("");
    try {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (requestId !== loadGeneration.current) return;
      if (authError || !auth.user) {
        clearSocialState();
        setLoading(false);
        setError(authError?.message || "Sign in to use MAS Social.");
        return;
      }
      const me = auth.user.id;
      if (activeUserId.current !== me) {
        clearSocialState();
        setLoading(true);
        activeUserId.current = me;
      }
      setUserId(me);
      const [postRes, connectionRes, messageRes, meRes, peopleRes, alertRes, investRes, directoryRes, opportunitiesRes, adsRes, listingsRes, projectsRes, storyRes, collabRes, collabInterestRes, grantRes, grantApplicationRes, campaignRes, campaignBackingRes, roleRes, reelRes] = await Promise.all([
        supabase.from("social_posts").select("id,author_id,body,created_at,media_url,media_type").order("created_at", { ascending: false }).limit(50),
        supabase.from("social_connections").select("id,requester_id,recipient_id,status,created_at").or("requester_id.eq."+me+",recipient_id.eq."+me).order("created_at", { ascending: false }),
        supabase.from("social_messages").select("id,sender_id,recipient_id,body,created_at,read_at").or("sender_id.eq."+me+",recipient_id.eq."+me).order("created_at", { ascending: false }).limit(300),
        supabase.from("public_profiles").select("id,display_name,developer_name,bio,avatar_url,cover_image_url,kyc_status").eq("id", me).maybeSingle(),
        supabase.from("public_profiles").select("id,display_name,developer_name,bio,avatar_url,cover_image_url,kyc_status").order("display_name",{ascending:true}).limit(100),
        supabase.from("social_notifications").select("id,title,body,read,created_at,target_type,actor_id,post_id,comment_id,connection_id").eq("user_id",me).order("created_at",{ascending:false}).limit(50),
        socialDb.from("social_investment_profiles").select("*").eq("user_id",me).maybeSingle(),
        socialDb.from("social_investment_profiles").select("*").order("updated_at",{ascending:false}).limit(100),
        socialDb.from("social_investment_opportunities").select("*").order("created_at",{ascending:false}).limit(100),
        socialDb.from("ad_campaigns").select("id,headline,body,image_url,destination_url,placements,starts_at,ends_at,status").eq("status","approved").overlaps("placements",["social_feed","social_search"]).order("created_at",{ascending:false}).limit(20),
        supabase.from("listings").select("id,slug,name,tagline,kind,website_url,icon_url,developer_id").eq("status","published").order("updated_at",{ascending:false}).limit(100),
        socialDb.from("developer_portfolio_projects").select("id,developer_id,title,description,project_type,url,image_url,created_at").order("created_at",{ascending:false}).limit(100),
        supabase.from("social_stories").select("id,user_id,media_url,media_type,caption,created_at,expires_at").gt("expires_at",new Date().toISOString()).order("created_at",{ascending:true}).limit(200),
        socialDb.from("social_collabs").select("*").order("created_at",{ascending:false}).limit(100),
        socialDb.from("social_collab_interests").select("collab_id").eq("user_id",me),
        socialDb.from("social_grants").select("*").order("created_at",{ascending:false}).limit(100),
        socialDb.from("social_grant_applications").select("grant_id").eq("applicant_id",me),
        socialDb.from("social_crowdfund_campaigns").select("*").order("created_at",{ascending:false}).limit(100),
        socialDb.from("social_crowdfund_backers").select("campaign_id").eq("user_id",me),
        socialDb.from("user_roles").select("role").eq("user_id",me).maybeSingle(),
        supabase.from("social_reels").select("id,creator_id,video_url,caption,created_at").order("created_at",{ascending:false}).limit(100),

      ]);
      if (requestId !== loadGeneration.current) return;
      if (postRes.error) setError(postRes.error.message);
      if (reelRes.error) setError(reelRes.error.message);
      if (storyRes.error) setError(storyRes.error.message);
      if (connectionRes.error) setError(connectionRes.error.message);
      if (messageRes.error) setError(messageRes.error.message);
      if (alertRes.error) setError(alertRes.error.message);
      setSocialAlerts((alertRes.data ?? []) as {id:string;title:string;body:string;read:boolean;created_at:string;target_type?:string|null;actor_id?:string|null;post_id?:string|null;comment_id?:string|null;connection_id?:string|null}[]);
      if (investRes.data) { const saved=investRes.data as InvestmentProfile; setInvestmentProfile(saved); setInvestRole(saved.role); setInvestOrg(saved.organization_name||""); setInvestHeadline(saved.headline||""); setInvestBio(saved.bio||""); setInvestLocation(saved.location||""); }
      if (directoryRes.error) setError(directoryRes.error.message); else setInvestorDirectory((directoryRes.data??[]) as InvestmentProfile[]);
      if (opportunitiesRes.error) setError(opportunitiesRes.error.message); else setOpportunities((opportunitiesRes.data??[]) as Opportunity[]);
      if (collabRes.error) setError(collabRes.error.message); else setCollabs((collabRes.data??[]) as SocialCollab[]);
      if (collabInterestRes.error) setError(collabInterestRes.error.message); else setCollabInterests((collabInterestRes.data??[]).map((row:any)=>row.collab_id));
      if (grantRes.error) setError(grantRes.error.message); else setGrants((grantRes.data??[]) as SocialGrant[]);
      setIsSocialAdmin(!roleRes.error && ["admin","moderator"].includes(roleRes.data?.role||""));
      if (grantApplicationRes.error) setError(grantApplicationRes.error.message); else setGrantApplications((grantApplicationRes.data??[]).map((row:any)=>row.grant_id));
      if (campaignRes.error) setError(campaignRes.error.message); else setCampaigns((campaignRes.data??[]) as SocialCampaign[]);
      if (campaignBackingRes.error) setError(campaignBackingRes.error.message); else setCampaignBackings((campaignBackingRes.data??[]).map((row:any)=>row.campaign_id));

      if (adsRes.error) setError(adsRes.error.message); else { const now=Date.now(); setSponsored(((adsRes.data??[]) as Sponsored[]).filter(ad=>(ad.placements??[]).some(placement=>placement==="social_feed"||placement==="social_search")&&(!ad.starts_at||new Date(ad.starts_at).getTime()<=now)&&(!ad.ends_at||new Date(ad.ends_at).getTime()>now))); }
      if (listingsRes.error) { setSearchListings([]); setError(listingsRes.error.message); } else {
        const listingRows = (listingsRes.data ?? []) as SearchListing[];
        const listingsWithIcons = await Promise.all(listingRows.map(async listing => ({
          ...listing,
          icon_display_url: await resolveSocialListingIcon(listing.icon_url),
        })));
        if (requestId !== loadGeneration.current) return;
        setSearchListings(listingsWithIcons);
      }
      if (projectsRes.error) { setSearchProjects([]); setError(projectsRes.error.message); } else setSearchProjects((projectsRes.data ?? []) as PortfolioProject[]);
      const postRows = (postRes.data ?? []) as Post[];
      const reelRows = (reelRes.data ?? []) as Reel[];
      const storyRows = (storyRes.data ?? []) as Story[];
      setPosts(postRows); setReels(reelRows); setStories([]); setConnections((connectionRes.data ?? []) as Connection[]); setMessages((messageRes.data ?? []) as Message[]);
      const projectRows = (projectsRes.data ?? []) as PortfolioProject[];
      const ids = [...new Set([me, ...postRows.map(p => p.author_id), ...reelRows.map(reel => reel.creator_id), ...storyRows.map(story => story.user_id), ...projectRows.map(project => project.developer_id), ...(listingsRes.data ?? []).map((listing: SearchListing) => listing.developer_id), ...(connectionRes.data ?? []).flatMap((x: Connection) => [x.requester_id,x.recipient_id]), ...(messageRes.data ?? []).flatMap((x: Message) => [x.sender_id,x.recipient_id]), ...((collabRes.data??[]) as SocialCollab[]).map(x=>x.creator_id), ...((grantRes.data??[]) as SocialGrant[]).map(x=>x.creator_id), ...((campaignRes.data??[]) as SocialCampaign[]).map(x=>x.creator_id)])];
      const [profileRes, commentRes, reactionRes, reelLikeRes, reelCommentRes] = await Promise.all([
        supabase.from("public_profiles").select("id,display_name,developer_name,bio,avatar_url,cover_image_url,kyc_status").in("id", ids),
        postRows.length ? supabase.from("social_post_comments").select("id,post_id,author_id,body,created_at,parent_comment_id,media_url,media_type").in("post_id", postRows.map(p => p.id)).order("created_at", { ascending: true }).limit(500) : Promise.resolve({ data: [], error: null }),
        postRows.length ? supabase.from("social_post_reactions").select("post_id,user_id").in("post_id", postRows.map(p => p.id)) : Promise.resolve({ data: [] as { post_id: string; user_id: string }[], error: null }),
        reelRows.length ? supabase.from("social_reel_likes").select("reel_id,user_id").in("reel_id",reelRows.map(reel=>reel.id)) : Promise.resolve({data:[],error:null}),
        reelRows.length ? supabase.from("social_reel_comments").select("id,reel_id,author_id,parent_comment_id,body,created_at").in("reel_id",reelRows.map(reel=>reel.id)).order("created_at",{ascending:true}).limit(1000) : Promise.resolve({data:[],error:null}),
      ]);
      if (requestId !== loadGeneration.current) return;
      const map: Record<string, Profile> = {};
      for (const p of (peopleRes.data ?? []) as Profile[]) map[p.id] = p;
      for (const p of (profileRes.data ?? []) as Profile[]) map[p.id] = p;
      if (meRes.data) map[me] = meRes.data as Profile;

      // public_profiles is the preferred public directory, but older accounts
      // may not yet have a matching profile_cards row. Fill only missing post
      // authors from the public-facing fields on profiles.
      const missingPostAuthorIds = [...new Set([...postRows.map(post => post.author_id), ...reelRows.map(reel => reel.creator_id)])]
        .filter(id => !!id && !map[id]);
      if (missingPostAuthorIds.length) {
        const { data: fallbackProfiles, error: fallbackProfileError } = await supabase
          .from("profiles")
          .select("id,display_name,developer_name,bio,avatar_url,cover_image_url,kyc_status")
          .in("id", missingPostAuthorIds);
        if (requestId !== loadGeneration.current) return;
        if (fallbackProfileError) {
          console.warn("MAS Social could not load missing post author profiles.", fallbackProfileError);
        } else {
          for (const profile of (fallbackProfiles ?? []) as Profile[]) {
            if (!map[profile.id]) map[profile.id] = profile;
          }
        }
      }
      const ownAvatarPath = (meRes.data as Profile | null)?.avatar_url ?? ((profileRes.data ?? []) as Profile[]).find(profile => profile.id === me)?.avatar_url ?? null;
      const resolvedOwnAvatar = await resolveSocialListingIcon(ownAvatarPath);
      if (requestId !== loadGeneration.current) return;
      setOwnAvatarUrl(resolvedOwnAvatar);
      setProfiles(map);
      const resolvedProfileImages = await Promise.all(
        ids.map(id => map[id]).filter((profile): profile is Profile => !!profile).map(async profile => [
          profile.id,
          await resolveSocialListingIcon(profile.avatar_url),
          await resolveSocialListingIcon(profile.cover_image_url),
        ] as const),
      );
      if (requestId !== loadGeneration.current) return;
      setProfileAvatarUrls(Object.fromEntries(
        resolvedProfileImages.filter((entry): entry is readonly [string, string, string | null] => !!entry[1]).map(([id, avatar]) => [id, avatar]),
      ));
      setProfileCoverUrls(Object.fromEntries(
        resolvedProfileImages.filter((entry): entry is readonly [string, string | null, string] => !!entry[2]).map(([id, , cover]) => [id, cover]),
      ));
      const signedStories = await Promise.all(storyRows.map(async story => {
        const { data, error: signedError } = await supabase.storage.from("social-stories").createSignedUrl(story.media_url, 60 * 60);
        return { ...story, preview_url: signedError ? undefined : data?.signedUrl };
      }));
      if (requestId !== loadGeneration.current) return;
      setStories(signedStories.filter(story => !!story.preview_url));
      if (commentRes.error) setError(commentRes.error.message);
      if (reactionRes.error) setError(reactionRes.error.message);
      setComments((commentRes.data ?? []) as Comment[]);
      const reactionRows = (reactionRes.data ?? []) as { post_id: string; user_id: string }[];
      setLikedPostIds(reactionRows.filter((reaction) => reaction.user_id === me).map((reaction) => reaction.post_id));
      const counts: Record<string, number> = {};
      for (const reaction of reactionRows) counts[reaction.post_id] = (counts[reaction.post_id] ?? 0) + 1;
      setReactionCounts(counts);
      if (reelLikeRes.error) setError(reelLikeRes.error.message);
      if (reelCommentRes.error) setError(reelCommentRes.error.message);
      const reelLikeRows = (reelLikeRes.data ?? []) as {reel_id:string;user_id:string}[];
      setLikedReelIds(reelLikeRows.filter(row=>row.user_id===me).map(row=>row.reel_id));
      const reelCounts:Record<string,number> = {};
      for (const row of reelLikeRows) reelCounts[row.reel_id]=(reelCounts[row.reel_id]??0)+1;
      setReelLikeCounts(reelCounts);
      setReelComments((reelCommentRes.data??[]) as ReelComment[]);
      setLoading(false);
    } catch (loadError) {
      if (requestId !== loadGeneration.current) return;
      if (!silent) clearSocialState();
      setLoading(false);
      setError(loadError instanceof Error ? loadError.message : "Could not load MAS Social. Check your connection and try again.");
    }
  }, [clearSocialState]);

  useEffect(() => {
    void load();
    // Coalesce bursts of Realtime events (for example, several reactions or
    // comments arriving together) into one silent data sync. This keeps live
    // updates responsive without launching a full Social reload per event.
    let refreshTimer: ReturnType<typeof setTimeout> | null = null;
    const refreshSocial = () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => {
        refreshTimer = null;
        void load({ silent: true });
      }, 350);
    };
    const refreshPostComments = async (payload: any) => {
      const postId = payload?.new?.post_id ?? payload?.old?.post_id;
      if (!postId) return;
      const { data, error: commentError } = await supabase.from("social_post_comments")
        .select("id,post_id,author_id,body,created_at,parent_comment_id,media_url,media_type")
        .eq("post_id", postId).order("created_at", { ascending: true });
      if (commentError || !data) return;
      setComments(current => [...current.filter(item => item.post_id !== postId), ...(data as Comment[])]);
    };
    const channel = supabase.channel("mas-native-social")
      .on("postgres_changes", { event: "*", schema: "public", table: "social_posts" }, refreshSocial)
      .on("postgres_changes", { event: "*", schema: "public", table: "social_post_comments" }, refreshPostComments)
      .on("postgres_changes", { event: "*", schema: "public", table: "social_post_reactions" }, refreshSocial)
      .on("postgres_changes", { event: "*", schema: "public", table: "social_connections" }, refreshSocial)
      .on("postgres_changes", { event: "*", schema: "public", table: "social_messages" }, refreshSocial)
      .on("postgres_changes", { event: "*", schema: "public", table: "social_notifications" }, refreshSocial)
      .on("postgres_changes", { event: "*", schema: "public", table: "social_stories" }, refreshSocial)
      .on("postgres_changes", { event: "*", schema: "public", table: "social_reels" }, refreshSocial)
      .on("postgres_changes", { event: "*", schema: "public", table: "social_reel_likes" }, refreshSocial)
      .on("postgres_changes", { event: "*", schema: "public", table: "social_reel_comments" }, refreshSocial)
      .on("postgres_changes", { event: "*", schema: "public", table: "listings" }, refreshSocial)
      .subscribe();
    const appStateSubscription = AppState.addEventListener("change", (nextState) => {
      const wasInactive = previousAppState.current === "background" || previousAppState.current === "inactive";
      previousAppState.current = nextState;
      if (wasInactive && nextState === "active") void load({ silent: true });
    });
    return () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = null;
      loadGeneration.current += 1;
      appStateSubscription.remove();
      void supabase.removeChannel(channel);
    };
  }, [load]);

  useEffect(() => { if (focusedPostId && (!commentTarget || commentTarget.postId !== focusedPostId)) setCommentTarget({postId:focusedPostId,parentId:null}); }, [focusedPostId, commentTarget]);

  const acceptedIds = useMemo(() => new Set(connections.filter(c => c.status === "accepted").map(c => c.requester_id === userId ? c.recipient_id : c.requester_id)), [connections,userId]);
  useEffect(() => {
    if (!userId) { setOnlineUserIds(new Set()); return; }
    const channel = supabase.channel("mas-social-online", { config: { presence: { key: userId } } });
    const syncOnlineUsers = () => {
      const state = channel.presenceState() as Record<string, Array<{ user_id?: string }>>;
      const ids = new Set(Object.values(state).flatMap(entries => entries.map(entry => entry.user_id).filter((id): id is string => typeof id === "string")));
      setOnlineUserIds(ids);
    };
    channel
      .on("presence", { event: "sync" }, syncOnlineUsers)
      .on("presence", { event: "join" }, syncOnlineUsers)
      .on("presence", { event: "leave" }, syncOnlineUsers)
      .subscribe(status => {
        if (status === "SUBSCRIBED" && AppState.currentState === "active") {
          void channel.track({ user_id: userId, online_at: new Date().toISOString() });
        }
      });
    const appStateSubscription = AppState.addEventListener("change", nextState => {
      if (nextState === "active") void channel.track({ user_id: userId, online_at: new Date().toISOString() });
      else void channel.untrack();
    });
    return () => {
      appStateSubscription.remove();
      void channel.untrack();
      void supabase.removeChannel(channel);
    };
  }, [userId]);
  const visibleProfileId = profilePage || (section === "My profile" ? userId : null);
  useEffect(() => {
    if (!visibleProfileId) return;
    let cancelled = false;
    const loadExactProfileStats = async () => {
      setProfileStats(current => ({...current,[visibleProfileId]:{posts:null,friends:null,listings:null,apps:null}}));
      const [postCount,friendCount,listingCount,appCount] = await Promise.all([
        supabase.from("social_posts").select("id",{count:"exact",head:true}).eq("author_id",visibleProfileId),
        supabase.from("social_connections").select("id",{count:"exact",head:true}).eq("status","accepted").or("requester_id.eq."+visibleProfileId+",recipient_id.eq."+visibleProfileId),
        supabase.from("listings").select("id",{count:"exact",head:true}).eq("developer_id",visibleProfileId).eq("status","published"),
        supabase.from("listings").select("id",{count:"exact",head:true}).eq("developer_id",visibleProfileId).eq("status","published").eq("kind","app"),
      ]);
      if (cancelled) return;
      const failures = [postCount.error,friendCount.error,listingCount.error,appCount.error].filter(Boolean);
      if (failures.length) setError(failures.map(item=>item?.message).join(" "));
      setProfileStats(current => ({...current,[visibleProfileId]:{
        posts:postCount.error?null:(postCount.count??0),
        friends:friendCount.error?null:(friendCount.count??0),
        listings:listingCount.error?null:(listingCount.count??0),
        apps:appCount.error?null:(appCount.count??0),
      }}));
    };
    void loadExactProfileStats();
    return () => { cancelled = true; };
  }, [visibleProfileId]);
  const people = useMemo(() => Object.values(profiles).filter(p => p.id !== userId), [profiles,userId]);
  const storyGroups = useMemo(() => {
    const grouped: Record<string,Story[]> = {};
    for (const story of stories) (grouped[story.user_id] ??= []).push(story);
    return Object.entries(grouped).map(([storyUserId,items]) => ({userId:storyUserId,stories:items}));
  }, [stories]);
  const activeStoryGroup = storyGroups.find(group => group.userId === activeStoryUserId) ?? null;
  const activeStory = activeStoryGroup?.stories[activeStoryIndex] ?? null;
  const closeStoryViewer = () => { setActiveStoryUserId(null); setActiveStoryIndex(0); };
  const advanceStory = (direction: 1 | -1 = 1) => {
    if (!activeStoryGroup) { closeStoryViewer(); return; }
    const nextIndex = activeStoryIndex + direction;
    if (nextIndex >= 0 && nextIndex < activeStoryGroup.stories.length) { setActiveStoryIndex(nextIndex); return; }
    const groupIndex = storyGroups.findIndex(group => group.userId === activeStoryGroup.userId);
    const nextGroup = storyGroups[groupIndex + direction];
    if (nextGroup) { setActiveStoryUserId(nextGroup.userId); setActiveStoryIndex(direction > 0 ? 0 : nextGroup.stories.length - 1); }
    else closeStoryViewer();
  };
  useEffect(() => {
    if (!activeStory) { storyProgress.setValue(0); return; }
    const duration = activeStory.media_type === "video" ? 15000 : 5000;
    storyProgress.setValue(0);
    Animated.timing(storyProgress,{toValue:1,duration,useNativeDriver:false}).start();
    const timer = setTimeout(() => advanceStory(1),duration);
    return () => { clearTimeout(timer); storyProgress.stopAnimation(); };
  }, [activeStory?.id, activeStoryIndex, activeStoryUserId, stories]);
  const commentsByPost = useMemo(() => { const out: Record<string, Comment[]> = {}; for (const c of comments) (out[c.post_id] ??= []).push(c); return out; }, [comments]);
  const threadMessages = messages.filter(m => selectedPerson && ((m.sender_id === userId && m.recipient_id === selectedPerson) || (m.sender_id === selectedPerson && m.recipient_id === userId))).sort((a,b)=>new Date(a.created_at).getTime()-new Date(b.created_at).getTime());
  const nameForSearch = (profile: Profile) => profile.display_name || profile.developer_name || "MAS member";
  const conversationPeople = useMemo(() => {
    const term = messageSearchTerm.trim().toLocaleLowerCase();
    return people
      .filter(person => newMessageMode || acceptedIds.has(person.id) || messages.some(message => message.sender_id === person.id || message.recipient_id === person.id))
      .filter(person => !term || nameForSearch(person).toLocaleLowerCase().includes(term))
      .sort((a,b) => {
        const aLast = messages.find(message => message.sender_id===a.id || message.recipient_id===a.id);
        const bLast = messages.find(message => message.sender_id===b.id || message.recipient_id===b.id);
        return new Date(bLast?.created_at ?? 0).getTime() - new Date(aLast?.created_at ?? 0).getTime();
      });
  }, [people,acceptedIds,messages,messageSearchTerm,newMessageMode,nameForSearch]);
  const activeMessageFriends = useMemo(() => people.filter(person => acceptedIds.has(person.id)).sort((a,b) => nameForSearch(a).localeCompare(nameForSearch(b))), [people,acceptedIds,nameForSearch]);
  const friendsForSelectedFilter = useMemo(() => people.filter(person => {
    const relation = connections.find(item =>
      (item.requester_id === person.id && item.recipient_id === userId) ||
      (item.recipient_id === person.id && item.requester_id === userId)
    );
    if (friendFilter === "All Friends") return acceptedIds.has(person.id);
    if (friendFilter === "Requests") return relation?.status === "pending";
    return !dismissedFriendIds.has(person.id) && !acceptedIds.has(person.id) && relation?.status !== "pending";
  }), [people,connections,userId,friendFilter,acceptedIds,dismissedFriendIds]);
  const name = (id: string) => profiles[id]?.display_name || profiles[id]?.developer_name || "MAS member";
  const normalizedSearch = searchTerm.trim().toLocaleLowerCase();
  const searchSponsored = sponsored.filter(ad => ad.placements?.includes("social_search") && !hiddenSearchAdIds.has(ad.id));
  const searchAdCardWidth = 232;
  const visibleSearchAds = showAllSearchAds ? searchSponsored : searchSponsored.slice(0, 8);
  const recommendedApps = useMemo(() => searchListings.filter(listing => listing.kind === "app").slice(0, 12), [searchListings]);

  const persistRecentSearches = useCallback(async (items: RecentSearch[]) => {
    setRecentSearches(items);
    try { await AsyncStorage.setItem(`mas:social:recent-searches:${userId ?? "guest"}`, JSON.stringify(items.slice(0, 30))); }
    catch (storageError) { console.warn("Could not save Social search history.", storageError); }
  }, [userId]);
  const recordRecentSearch = useCallback((item: Omit<RecentSearch,"id"|"createdAt">) => {
    const entry: RecentSearch = { ...item, id:`${item.kind}:${item.value}`, createdAt:Date.now() };
    void persistRecentSearches([entry, ...recentSearches.filter(existing => existing.id !== entry.id)].slice(0,30));
  }, [persistRecentSearches,recentSearches]);
  useEffect(() => {
    let cancelled = false;
    const loadHistory = async () => {
      try {
        const raw = await AsyncStorage.getItem(`mas:social:recent-searches:${userId ?? "guest"}`);
        const parsed = raw ? JSON.parse(raw) : [];
        if (!cancelled) setRecentSearches(Array.isArray(parsed) ? parsed.filter(item => item && typeof item.id === "string" && typeof item.label === "string" && typeof item.value === "string").slice(0,30) : []);
      } catch (storageError) { console.warn("Could not load Social search history.", storageError); if (!cancelled) setRecentSearches([]); }
    };
    void loadHistory();
    return () => { cancelled = true; };
  }, [userId]);
  useEffect(() => { if (searchAdIndex >= visibleSearchAds.length) setSearchAdIndex(0); }, [searchAdIndex, visibleSearchAds.length]);

  useEffect(() => {
    if (section !== "Friends") return;
    let cancelled = false;
    const resolveAvatars = async () => {
      const entries = await Promise.all(people.filter(person => !!person.avatar_url).map(async person => [person.id, await resolveSocialListingIcon(person.avatar_url)] as const));
      if (cancelled) return;
      setProfileAvatarUrls(current => ({ ...current, ...Object.fromEntries(entries.filter((entry): entry is readonly [string, string] => !!entry[1])) }));
    };
    void resolveAvatars();
    return () => { cancelled = true; };
  }, [section, people]);
  const searchedPeople = normalizedSearch ? people.filter(person => `${name(person.id)} ${person.bio ?? ""}`.toLocaleLowerCase().includes(normalizedSearch)) : [];
  const searchedPosts = normalizedSearch ? posts.filter(post => `${post.body} ${name(post.author_id)} ${profiles[post.author_id]?.bio ?? ""}`.toLocaleLowerCase().includes(normalizedSearch)) : [];
  const searchedListings = normalizedSearch ? searchListings.filter(listing => `${listing.name} ${listing.tagline ?? ""} ${listing.kind ?? ""}`.toLocaleLowerCase().includes(normalizedSearch)) : [];
  const searchedApps = searchedListings.filter(listing => listing.kind === "app");
  const searchedOtherListings = searchedListings.filter(listing => listing.kind !== "app");
  const searchedProjects = normalizedSearch ? searchProjects.filter(project => `${project.title} ${project.description ?? ""} ${project.project_type} ${name(project.developer_id)}`.toLocaleLowerCase().includes(normalizedSearch)) : [];
  const openProject = async (value: string) => {
    try {
      const url = new URL(value);
      if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("Unsupported project URL.");
      await Linking.openURL(url.toString());
    } catch {
      setError("This project link is invalid or could not be opened.");
    }
  };
  const openListing = (slug: string) => {
    onOpenListing(slug);
  };

  const installSearchListing = async (item: SearchListing) => {
    // Keep every install path on the same listing-detail flow so the user can
    // confirm an actual app installation before it is added to Library.
    setSearchInstallId(item.id);
    try {
      openListing(item.slug);
    } finally {
      setSearchInstallId(null);
    }
  };

  const openProfileEditor = () => {
    if (!userId) { onRequireAuth(); return; }
    const profile = profiles[userId];
    if (!profile) { Alert.alert("Profile unavailable","Your profile could not be loaded. Try again."); return; }
    setProfileEditorName(profile.display_name || profile.developer_name || "");
    setProfileEditorBio(profile.bio || "");
    setProfileEditorOpen(true);
  };

  const saveProfileEditor = async () => {
    if (!userId || profileSaveBusy) return;
    const displayName = profileEditorName.trim();
    const bio = profileEditorBio.trim();
    if (displayName.length > 80 || bio.length > 300) {
      Alert.alert("Check your details","Display name must be 80 characters or fewer and bio 300 characters or fewer.");
      return;
    }
    setProfileSaveBusy(true);
    try {
      const {data,error:updateError} = await supabase.from("profiles").update({display_name:displayName||null,bio:bio||null}).eq("id",userId).select("id,display_name,developer_name,bio,avatar_url,cover_image_url,kyc_status").maybeSingle();
      if (updateError) throw updateError;
      if (!data) throw new Error("Your profile was not updated. Check your account permissions and try again.");
      setProfiles(current=>({...current,[userId]:{...current[userId],...(data as Profile)}}));
      setProfileEditorOpen(false);
    } catch(e) {
      Alert.alert("Could not save profile",e instanceof Error?e.message:"Please try again.");
    } finally { setProfileSaveBusy(false); }
  };

  const pickProfileImage = async (target:"avatar"|"cover") => {
    if (!userId || profileMediaBusy) return;
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) { Alert.alert("Photo access needed","Allow photo library access to update your profile image."); return; }
    const result = await ImagePicker.launchImageLibraryAsync({mediaTypes:["images"],allowsEditing:true,aspect:target==="avatar"?[1,1]:[16,5],quality:0.82});
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    const mimeType = asset.mimeType || "image/jpeg";
    if (!["image/jpeg","image/png","image/webp"].includes(mimeType)) { Alert.alert("Unsupported image","Choose a JPG, PNG or WebP image."); return; }
    if (asset.fileSize && asset.fileSize > 10*1024*1024) { Alert.alert("Image too large","Choose an image smaller than 10 MB."); return; }
    setProfileMediaBusy(target);
    try {
      const publicUrl = await uploadFile(asset.uri,asset.fileName||(target+"-"+Date.now()+".jpg"),mimeType,userId);
      const column = target==="avatar"?"avatar_url":"cover_image_url";
      const {error:updateError} = await supabase.from("profiles").update({[column]:publicUrl}).eq("id",userId);
      if (updateError) throw updateError;
      setProfiles(current=>({...current,[userId]:{...current[userId],[column]:publicUrl}}));
      if (target==="avatar") {
        setOwnAvatarUrl(publicUrl);
        setProfileAvatarUrls(current=>({...current,[userId]:publicUrl}));
      } else setProfileCoverUrls(current=>({...current,[userId]:publicUrl}));
    } catch(e) {
      Alert.alert("Upload failed",e instanceof Error?e.message:"Could not update your profile image.");
    } finally { setProfileMediaBusy(null); }
  };

  const shareProfile = async (id:string) => {
    const message = name(id)+" on MAS\n"+masDeveloperUrl(id);
    try { await Share.share({message,title:"MAS profile"}); }
    catch(e) { Alert.alert("Could not share profile",e instanceof Error?e.message:"Please try again."); }
  };
  const showProfileOptions = (id:string,isOwner:boolean) => {
    const actions = isOwner
      ? [{text:"Edit profile",onPress:openProfileEditor},{text:"Share profile",onPress:()=>void shareProfile(id)},{text:"Cancel",style:"cancel" as const}]
      : [{text:"Share profile",onPress:()=>void shareProfile(id)},{text:"Cancel",style:"cancel" as const}];
    Alert.alert("Profile options",name(id),actions);
  };

  const hidePost = (postId:string) => { setHiddenPostIds(current => new Set([...current,postId])); setActivePostMenu(null); if (focusedPostId === postId) { setFocusedPostId(null); setCommentTarget(null); } };

  const openPostOptions = (post:Post) => {
    setActivePostMenu(current => current === post.id ? null : post.id);
  };

  const runPostMenuAction = async (post:Post, action:"save"|"share"|"hide"|"report"|"edit"|"delete") => {
    setActivePostMenu(null);
    if (action === "save") {
      try {
        const key = `mas:social:saved-posts:${userId ?? "guest"}`;
        const raw = await AsyncStorage.getItem(key);
        const ids:string[] = raw ? JSON.parse(raw) : [];
        if (!ids.includes(post.id)) await AsyncStorage.setItem(key,JSON.stringify([...ids,post.id]));
        Alert.alert("Post saved","Saved on this device.");
      } catch(e) { Alert.alert("Could not save post",e instanceof Error?e.message:"Please try again."); }
      return;
    }
    if (action === "share") { await sharePost(post); return; }
    if (action === "hide") { hidePost(post.id); return; }
    if (action === "report") {
      Alert.alert("Report post","Choose a reason",[
        ...(["Spam","Harassment","Misinformation","Inappropriate content"] as const).map(reason=>({text:reason,onPress:()=>{hidePost(post.id);Alert.alert("Report noted","No moderation submission system is connected. This post is now hidden locally.");}})),
        {text:"Cancel",style:"cancel"}
      ]);
      return;
    }
    if (action === "edit") {
      setFocusedPostId(null); setCommentTarget(null); setSection("Feed"); setEditingPostId(post.id); setDraft(post.body); setPicked(null); setComposerOpen(true);
      return;
    }
    if (action === "delete") {
      Alert.alert("Delete post?","This permanently deletes your post.",[
        {text:"Cancel",style:"cancel"},
        {text:"Delete",style:"destructive",onPress:async()=>{
          setBusy(true);
          const {error:e}=await supabase.from("social_posts").delete().eq("id",post.id).eq("author_id",userId);
          if(e) Alert.alert("Could not delete post",e.message);
          else { setPosts(current=>current.filter(item=>item.id!==post.id)); setComments(current=>current.filter(item=>item.post_id!==post.id)); if(focusedPostId===post.id){setFocusedPostId(null);setCommentTarget(null);} }
          setBusy(false);
        }}
      ]);
    }
  };

  const sharePost = async (post: Post) => {
    const postUrl = masSocialPostUrl(post.id);
    const message = [post.body.trim(), postUrl].filter(Boolean).join("\n\n");
    try {
      await Share.share({ message, title: "MAS post" });
    } catch (shareError) {
      Alert.alert("Could not share post", shareError instanceof Error ? shareError.message : "Please try again.");
    }
  };

  const pickReelVideo = async () => {
    if (!userId) { onRequireAuth(); return; }
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) { setError("Allow video access to upload a Reel."); return; }
    const result = await ImagePicker.launchImageLibraryAsync({mediaTypes:["videos"],quality:0.85,allowsEditing:false,videoMaxDuration:180});
    if (result.canceled || !result.assets[0]) return;
    const asset=result.assets[0]; const mimeType=asset.mimeType || "video/mp4";
    if (!["video/mp4","video/webm","video/quicktime"].includes(mimeType)) { setError("Reels support MP4, WebM and QuickTime videos."); return; }
    if (asset.fileSize && asset.fileSize>MAX_MEDIA) { setError("Reels must be 50 MB or smaller."); return; }
    setReelPicked({uri:asset.uri,mimeType,fileName:asset.fileName||"reel.mp4",mediaType:"video"});
    setReelCaption(""); setReelUploadOpen(true);
  };

  const publishReel = async () => {
    if (!userId || !reelPicked || reelSubmitting) return;
    if (reelCaption.trim().length>500) { setError("Reel captions are limited to 500 characters."); return; }
    setReelSubmitting(true); setError("");
    try {
      const videoUrl=await uploadFile(reelPicked.uri,reelPicked.fileName,reelPicked.mimeType,userId+"/reels");
      const {error:insertError}=await supabase.from("social_reels").insert({creator_id:userId,video_url:videoUrl,caption:reelCaption.trim()});
      if(insertError) throw insertError;
      setReelUploadOpen(false); setReelPicked(null); setReelCaption("");
      await load({silent:true}); setActiveReelIndex(0);
    } catch(e) { setError(e instanceof Error?e.message:"Could not publish Reel."); }
    finally { setReelSubmitting(false); }
  };

  const toggleReelLike = async (reelId:string) => {
    if(!userId) return;
    const wasLiked=likedReelIds.includes(reelId);
    setLikedReelIds(current=>wasLiked?current.filter(id=>id!==reelId):[...current,reelId]);
    setReelLikeCounts(current=>({...current,[reelId]:Math.max(0,(current[reelId]??0)+(wasLiked?-1:1))}));
    const result=wasLiked ? await supabase.from("social_reel_likes").delete().eq("reel_id",reelId).eq("user_id",userId) : await supabase.from("social_reel_likes").insert({reel_id:reelId,user_id:userId});
    if(result.error){setLikedReelIds(current=>wasLiked?[...new Set([...current,reelId])]:current.filter(id=>id!==reelId));setReelLikeCounts(current=>({...current,[reelId]:Math.max(0,(current[reelId]??0)+(wasLiked?1:-1))}));setError(result.error.message);}
  };

  const openReelComments = async (reelId:string) => {
    setReelCommentTarget(reelId); setReelCommentDraft(""); setReelCommentOpen(true);
    const {data,error:readError}=await supabase.from("social_reel_comments").select("id,reel_id,author_id,parent_comment_id,body,created_at").eq("reel_id",reelId).order("created_at",{ascending:true}).limit(500);
    if(readError) setError(readError.message); else setReelComments(current=>[...current.filter(row=>row.reel_id!==reelId),...((data??[]) as ReelComment[])]);
  };

  const submitReelComment = async () => {
    if(!userId||!reelCommentTarget||!reelCommentDraft.trim()||reelCommentBusy) return;
    const body=reelCommentDraft.trim(); if(body.length>1000){setError("Comments are limited to 1,000 characters.");return;}
    setReelCommentBusy(true);
    const {data,error:insertError}=await supabase.from("social_reel_comments").insert({reel_id:reelCommentTarget,author_id:userId,body}).select("id,reel_id,author_id,parent_comment_id,body,created_at").single();
    if(insertError) setError(insertError.message); else {setReelComments(current=>[...current,data as ReelComment]);setReelCommentDraft("");}
    setReelCommentBusy(false);
  };

  const shareReel = async (reel:Reel) => {
    const message=[reel.caption.trim(),reel.video_url].filter(Boolean).join("\n\n");
    try { await Share.share({message,title:"MAS Reel"}); } catch(e){Alert.alert("Could not share Reel",e instanceof Error?e.message:"Please try again.");}
  };

  const pickStoryMedia = async () => {
    if (!userId) { onRequireAuth(); return; }
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) { setError("Allow photo and video access to add a story."); return; }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images","videos"], quality: 0.85, allowsEditing: false, videoMaxDuration: 15 });
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    const mimeType = asset.mimeType || (asset.type === "video" ? "video/mp4" : "image/jpeg");
    if (!["image/jpeg","image/png","image/webp","image/gif","video/mp4","video/webm","video/quicktime"].includes(mimeType)) { setError("Unsupported story format."); return; }
    if (asset.fileSize && asset.fileSize > MAX_MEDIA) { setError("Stories must be 50 MB or smaller."); return; }
    if (asset.type === "video" && typeof asset.duration === "number" && asset.duration > 15000) { setError("Story videos must be 15 seconds or shorter."); return; }
    setStoryPicked({ uri:asset.uri, mimeType, fileName:asset.fileName || "story."+mimeType.split("/")[1], mediaType:asset.type === "video" ? "video" : "image" });
    setStoryCaption("");
    setStoryCreateOpen(true);
  };

  const deleteStory = async (story:Story) => {
    if (!userId || story.user_id !== userId) return;
    Alert.alert("Delete story?", "This story will no longer be visible.", [
      {text:"Cancel",style:"cancel"},
      {text:"Delete",style:"destructive",onPress:() => {
        void (async () => {
          const { error: deleteError } = await supabase.from("social_stories").delete().eq("id",story.id).eq("user_id",userId);
          if (deleteError) { setError(deleteError.message); return; }
          const { error: storageError } = await supabase.storage.from("social-stories").remove([story.media_url]);
          const remainingStories = stories.filter(item => item.id !== story.id);
          const remainingOwnStories = remainingStories.filter(item => item.user_id === userId);
          setStories(remainingStories);
          if (remainingOwnStories.length === 0) closeStoryViewer();
          else setActiveStoryIndex(index => Math.min(index,remainingOwnStories.length-1));
          if (storageError) setError("Story deleted, but its media file could not be cleaned up.");
        })();
      }},
    ]);
  };

  const publishStory = async () => {
    if (!userId || !storyPicked || storySubmitting) return;
    if (storyCaption.trim().length > 500) { setError("Story captions are limited to 500 characters."); return; }
    setStorySubmitting(true); setError("");
    let uploadedPath: string | null = null;
    let storyInserted = false;
    try {
      const mediaFile = new ExpoFile(storyPicked.uri);
      const mediaBytes = await mediaFile.bytes();
      if (!mediaBytes.byteLength || mediaBytes.byteLength > MAX_MEDIA) throw new Error("Story media must be larger than 0 bytes and no larger than 50 MB.");
      const extension = storyPicked.fileName.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g,"") || (storyPicked.mediaType === "video" ? "mp4" : "jpg");
      uploadedPath = userId+"/"+Date.now()+"-"+Math.random().toString(36).slice(2,8)+"."+extension;
      const { error: uploadError } = await supabase.storage.from("social-stories").upload(uploadedPath,mediaBytes,{contentType:storyPicked.mimeType,upsert:false,cacheControl:"3600"});
      if (uploadError) throw uploadError;
      const { data: insertedStory, error: insertError } = await supabase.from("social_stories").insert({
        user_id:userId, media_url:uploadedPath, media_type:storyPicked.mediaType,
        caption:storyCaption.trim() || null,
      }).select("id,user_id,media_url,media_type,caption,created_at,expires_at").single();
      if (insertError) throw insertError;
      if (!insertedStory) throw new Error("The story could not be confirmed after upload.");
      storyInserted = true;

      // Confirm the story itself before refreshing the wider Social feed. A failure in
      // an unrelated feed query must not turn a successfully published story into a
      // false upload failure or cause its uploaded media to be deleted.
      const { data: signedMedia, error: signedMediaError } = await supabase.storage
        .from("social-stories")
        .createSignedUrl(insertedStory.media_url,60 * 60);
      if (!signedMediaError && signedMedia?.signedUrl) {
        const publishedStory: Story = { ...insertedStory, preview_url:signedMedia.signedUrl };
        setStories(current => [...current.filter(item => item.id !== publishedStory.id),publishedStory]
          .sort((a,b) => a.created_at.localeCompare(b.created_at)));
      }
      setStoryCreateOpen(false); setStoryPicked(null); setStoryCaption("");
      if (signedMediaError || !signedMedia?.signedUrl) {
        // The database insert succeeded. Leave the story saved and let the normal
        // Social refresh retry signing its media instead of reporting publication failure.
        void load({silent:true});
      }
    } catch (storyError) {
      if (uploadedPath && !storyInserted) {
        await supabase.storage.from("social-stories").remove([uploadedPath]);
      }
      setError(storyError instanceof Error ? storyError.message : "Could not publish story.");
    } finally {
      setStorySubmitting(false);
    }
  };

  const pickMedia = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) { setError("Allow photo and video access to attach media."); return; }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images","videos"], quality: 0.85, allowsEditing: false });
    if (result.canceled || !result.assets[0]) return;
    const a = result.assets[0]; const mime = a.mimeType || (a.type === "video" ? "video/mp4" : "image/jpeg");
    if (!["image/jpeg","image/png","image/webp","image/gif","video/mp4","video/webm","video/quicktime"].includes(mime)) { setError("Unsupported media format."); return; }
    if (a.fileSize && a.fileSize > MAX_MEDIA) { setError("Media must be 50 MB or smaller."); return; }
    setPicked({ uri: a.uri, mimeType: mime, fileName: a.fileName || "upload."+mime.split("/")[1], mediaType: a.type === "video" ? "video" : "image" });
  };

  const uploadFile = async (uri: string, fileName: string, mimeType: string, owner: string) => {
    const response = await fetch(uri); if (!response.ok) throw new Error("Could not read the selected file.");
    const blob = await response.blob(); if (!blob.size || blob.size > MAX_MEDIA) throw new Error("File must be larger than 0 bytes and no larger than 50 MB.");
    const ext = fileName.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g,"") || "bin";
    const path = owner+"/"+Date.now()+"-"+Math.random().toString(36).slice(2,8)+"."+ext;
    const { error: uploadError } = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: mimeType, upsert: false, cacheControl: "3600" });
    if (uploadError) throw uploadError;
    return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
  };


  const submitCollab = async () => {
    if (!userId) return;
    if (collabTitle.trim().length < 3 || collabDescription.trim().length < 10) { Alert.alert("Complete the request","Add a project title and a description of at least 10 characters."); return; }
    const skills = [...new Set(collabSkills.split(",").map(value=>value.trim()).filter(Boolean))].slice(0,12);
    setBusy(true); setError("");
    try {
      const {error:insertError} = await socialDb.from("social_collabs").insert({creator_id:userId,title:collabTitle.trim(),category:collabCategory,skills_needed:skills,description:collabDescription.trim(),status:"open"});
      if (insertError) throw insertError;
      setCollabTitle(""); setCollabSkills(""); setCollabDescription(""); setCollabCategory("App Dev"); setCollabModalOpen(false);
      await load({silent:true});
    } catch(e) { Alert.alert("Could not post collaboration",e instanceof Error?e.message:"Please try again."); }
    finally { setBusy(false); }
  };

  const toggleCollabInterest = async (collab:SocialCollab) => {
    if (!userId || collab.creator_id===userId) return;
    setBusy(true);
    try {
      if (collabInterests.includes(collab.id)) {
        const {error:e}=await socialDb.from("social_collab_interests").delete().eq("collab_id",collab.id).eq("user_id",userId);
        if(e) throw e;
        setCollabInterests(current=>current.filter(id=>id!==collab.id));
      } else {
        const {error:e}=await socialDb.from("social_collab_interests").insert({collab_id:collab.id,user_id:userId});
        if(e && e.code!=="23505") throw e;
        setCollabInterests(current=>current.includes(collab.id)?current:[...current,collab.id]);
      }
    } catch(e) { Alert.alert("Could not update interest",e instanceof Error?e.message:"Please try again."); }
    finally { setBusy(false); }
  };

  const closeCollab = async (collab:SocialCollab) => {
    Alert.alert("Close collaboration?","This request will no longer appear in the open board.",[
      {text:"Cancel",style:"cancel"},
      {text:"Close request",style:"destructive",onPress:async()=>{
        setBusy(true);
        const {error:e}=await socialDb.from("social_collabs").update({status:"closed"}).eq("id",collab.id).eq("creator_id",userId);
        if(e) Alert.alert("Could not close request",e.message); else {setCollabs(current=>current.map(row=>row.id===collab.id?{...row,status:"closed"}:row));}
        setBusy(false);
      }}
    ]);
  };

  const submitGrant = async () => {
    if (!userId) return;
    const amount = grantAmount.trim()?Number(grantAmount.replace(/,/g,"")):null;
    if (grantTitle.trim().length<3 || grantSponsor.trim().length<2 || grantEligibility.trim().length<10 || grantDescription.trim().length<20) { Alert.alert("Complete the grant listing","Add a title, sponsor, eligibility summary and description. The description must be at least 20 characters."); return; }
    if (grantAmount.trim() && (!Number.isFinite(amount) || amount!<=0)) { Alert.alert("Invalid amount","Enter a valid positive grant amount."); return; }
    if (grantDeadline.trim() && !/^\d{4}-\d{2}-\d{2}$/.test(grantDeadline.trim())) { Alert.alert("Invalid deadline","Use YYYY-MM-DD format."); return; }
    let safeUrl:string|null=null;
    if (grantApplicationUrl.trim()) {
      try { const parsed=new URL(grantApplicationUrl.trim()); if(parsed.protocol!=="https:") throw new Error(); safeUrl=parsed.toString(); }
      catch { Alert.alert("Invalid application URL","Enter a valid HTTPS link."); return; }
    }
    if (grantApplicationMethod==="external" && !safeUrl) { Alert.alert("Application link required","External applications need a valid HTTPS URL."); return; }
    setBusy(true); setError("");
    try {
      const {error:e}=await socialDb.from("social_grants").insert({creator_id:userId,title:grantTitle.trim(),sponsor:grantSponsor.trim(),category:grantCategory,amount,currency:grantCurrency,deadline:grantDeadline.trim()||null,eligibility:grantEligibility.trim(),description:grantDescription.trim(),application_url:safeUrl,application_method:grantApplicationMethod,status:"pending"});
      if(e) throw e;
      setGrantTitle("");setGrantSponsor("");setGrantAmount("");setGrantDeadline("");setGrantEligibility("");setGrantDescription("");setGrantApplicationUrl("");setGrantApplicationMethod("in_app");setGrantCategory("Tech & Apps");setGrantCurrency("MWK");setGrantModalOpen(false);
      await load({silent:true});
      Alert.alert("Grant submitted","Your grant listing is pending admin review. It will become visible after approval.");
    } catch(e) { Alert.alert("Could not submit grant",e instanceof Error?e.message:"Please try again."); }
    finally { setBusy(false); }
  };


  const publishGrant = async (grant:SocialGrant) => {
    if(!isSocialAdmin)return;
    Alert.alert("Publish grant listing?","This will make the opportunity visible to all signed-in MAS users.",[
      {text:"Cancel",style:"cancel"},
      {text:"Publish",onPress:async()=>{
        setBusy(true);
        const {error:e}=await socialDb.from("social_grants").update({status:"active"}).eq("id",grant.id);
        if(e)Alert.alert("Could not publish grant",e.message);
        else {setGrants(current=>current.map(row=>row.id===grant.id?{...row,status:"active"}:row));}
        setBusy(false);
      }}
    ]);
  };

  const applyForGrant = async (grant:SocialGrant) => {
    if (!userId) return;
    if (grant.application_method==="external" && grant.application_url) {
      try { await Linking.openURL(grant.application_url); } catch { Alert.alert("Could not open application","The external application link could not be opened."); }
      return;
    }
    setBusy(true);
    try {
      const {error:e}=await socialDb.from("social_grant_applications").upsert({grant_id:grant.id,applicant_id:userId,message:grantApplicationMessage.trim()||null,status:"interest"},{onConflict:"grant_id,applicant_id"});
      if(e) throw e;
      setGrantApplications(current=>current.includes(grant.id)?current:[...current,grant.id]);
      setSelectedGrant(null);setGrantApplicationMessage("");
      Alert.alert("Interest submitted","Your interest has been sent to the grant listing creator. MAS does not submit an official grant application on your behalf.");
      if(grant.creator_id!==userId) await openConversation(grant.creator_id);
    } catch(e) { Alert.alert("Could not submit interest",e instanceof Error?e.message:"Please try again."); }
    finally { setBusy(false); }
  };

  const pickCampaignCover = async () => {
    const permission=await ImagePicker.requestMediaLibraryPermissionsAsync();
    if(!permission.granted){Alert.alert("Photo access needed","Allow photo library access to choose a campaign cover.");return;}
    const result=await ImagePicker.launchImageLibraryAsync({mediaTypes:["images"],allowsEditing:true,aspect:[16,9],quality:0.82});
    if(result.canceled||!result.assets[0])return;
    const asset=result.assets[0]; const mime=asset.mimeType||"image/jpeg";
    if(!["image/jpeg","image/png","image/webp"].includes(mime)){Alert.alert("Unsupported image","Choose a JPG, PNG or WebP image.");return;}
    if(asset.fileSize&&asset.fileSize>10*1024*1024){Alert.alert("Image too large","Choose an image under 10 MB.");return;}
    setCampaignCover(asset);
  };

  const submitCampaign = async () => {
    if(!userId)return;
    const goal=Number(campaignGoal.replace(/,/g,""));
    if(campaignTitle.trim().length<3||campaignStory.trim().length<30||!Number.isFinite(goal)||goal<=0){Alert.alert("Complete the campaign","Add a title, story of at least 30 characters and a valid MWK goal.");return;}
    setBusy(true);
    try{
      let coverUrl:string|null=null;
      if(campaignCover) coverUrl=await uploadFile(campaignCover.uri,campaignCover.fileName||("campaign-"+Date.now()+".jpg"),campaignCover.mimeType||"image/jpeg",userId);
      const {error:e}=await socialDb.from("social_crowdfund_campaigns").insert({creator_id:userId,title:campaignTitle.trim(),cover_image_url:coverUrl,category:campaignCategory,goal_mwk:goal,story:campaignStory.trim(),status:"active"});
      if(e)throw e;
      setCampaignTitle("");setCampaignGoal("");setCampaignStory("");setCampaignCover(null);setCampaignCategory("Apps & Software");setCampaignModalOpen(false);
      await load({silent:true});
    }catch(e){Alert.alert("Could not start campaign",e instanceof Error?e.message:"Please try again.");}
    finally{setBusy(false);}
  };

  const toggleCampaignBacking = async (campaign:SocialCampaign) => {
    if(!userId||campaign.creator_id===userId)return;
    setBusy(true);
    try{
      if(campaignBackings.includes(campaign.id)){
        const {error:e}=await socialDb.from("social_crowdfund_backers").delete().eq("campaign_id",campaign.id).eq("user_id",userId);
        if(e)throw e;
        setCampaignBackings(current=>current.filter(id=>id!==campaign.id));
        setCampaigns(current=>current.map(row=>row.id===campaign.id?{...row,supporter_count:Math.max(0,row.supporter_count-1)}:row));
      }else{
        const {error:e}=await socialDb.from("social_crowdfund_backers").insert({campaign_id:campaign.id,user_id:userId});
        if(e&&e.code!=="23505")throw e;
        setCampaignBackings(current=>current.includes(campaign.id)?current:[...current,campaign.id]);
        if(!e)setCampaigns(current=>current.map(row=>row.id===campaign.id?{...row,supporter_count:row.supporter_count+1}:row));
      }
    }catch(e){Alert.alert("Could not update support",e instanceof Error?e.message:"Please try again.");}
    finally{setBusy(false);}
  };

  const closeCampaign = async (campaign:SocialCampaign) => {
    Alert.alert("Close campaign?","This stops new pledge-interest entries. Existing supporter records remain.",[
      {text:"Cancel",style:"cancel"},
      {text:"Close campaign",style:"destructive",onPress:async()=>{
        setBusy(true);
        const {error:e}=await socialDb.from("social_crowdfund_campaigns").update({status:"closed"}).eq("id",campaign.id).eq("creator_id",userId);
        if(e)Alert.alert("Could not close campaign",e.message);else setCampaigns(current=>current.map(row=>row.id===campaign.id?{...row,status:"closed"}:row));
        setBusy(false);
      }}
    ]);
  };

  const submitPost = async () => {
    if (!userId || !draft.trim()) { setError("Write a message to accompany your post media."); return; }
    if (draft.trim().length > 2000) { setError("Posts are limited to 2,000 characters."); return; }
    setBusy(true); setError("");
    try {
      if(editingPostId){
        const {error:updateError}=await supabase.from("social_posts").update({body:draft.trim()}).eq("id",editingPostId).eq("author_id",userId);
        if(updateError)throw updateError;
        setEditingPostId(null);
      } else {
        const mediaUrl = picked ? await uploadFile(picked.uri,picked.fileName,picked.mimeType,userId) : null;
        const { error: insertError } = await supabase.from("social_posts").insert({ author_id:userId, body:draft.trim(), media_url:mediaUrl, media_type:picked?.mediaType ?? null });
        if (insertError) throw insertError;
      }
      setDraft(""); setPicked(null); setComposerOpen(false); await load({ silent: true });
    } catch(e) { setError(e instanceof Error ? e.message : "Could not publish post."); }
    finally { setBusy(false); }
  };

  const submitComment = async () => {
    if (!userId || !commentTarget || busy) return;
    const body = commentDraft.trim();
    if (!body && !commentAudio && !commentImage) { setError("Write a reply or attach an image or voice recording."); return; }
    if (body.length > 1000) { setError("Replies are limited to 1,000 characters."); return; }
    const target = commentTarget;
    setBusy(true); setError("");
    try {
      const attachment = commentImage || commentAudio;
      const mediaUrl = attachment ? await uploadFile(attachment.uri,"fileName" in attachment ? attachment.fileName : attachment.name,attachment.mimeType || (commentImage ? "image/jpeg" : "audio/mp4"),userId) : null;
      const { data, error: e } = await supabase.from("social_post_comments")
        .insert({ post_id:target.postId, parent_comment_id:target.parentId, author_id:userId, body, media_url:mediaUrl, media_type:mediaUrl ? (commentImage ? "image" : "audio") : null })
        .select("id,post_id,author_id,body,created_at,parent_comment_id,media_url,media_type")
        .single();
      if (e) throw e;
      if (data) setComments(current => current.some(item => item.id === data.id) ? current : [...current, data as Comment]);
      setCommentDraft(""); setCommentAudio(null); setCommentImage(null);
      setCommentTarget(focusedPostId ? {postId:focusedPostId,parentId:null} : null);
    } catch(e) { setError(e instanceof Error ? e.message : "Could not send reply."); }
    finally { setBusy(false); }
  };

  const recordCommentVoice = async () => {
    try {
      if (isRecordingComment) {
        await commentRecorder.stop();
        setIsRecordingComment(false);
        const uri = commentRecorder.uri;
        if (!uri) throw new Error("The recording could not be saved.");
        const asset = { uri, name: `comment-voice-${Date.now()}.m4a`, mimeType: "audio/mp4", size: 1 } as DocumentPicker.DocumentPickerAsset;
        setCommentAudio(asset);
        await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
        setError("");
        return;
      }
      const permission = await AudioModule.requestRecordingPermissionsAsync();
      if (!permission.granted) { setError("Microphone permission is required to record a voice note."); return; }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await commentRecorder.prepareToRecordAsync();
      commentRecorder.record();
      setIsRecordingComment(true);
      setCommentAudio(null);
      setCommentImage(null);
      setError("");
    } catch (e) {
      setIsRecordingComment(false);
      setError(e instanceof Error ? e.message : "Could not record a voice note.");
      try { await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }); } catch {}
    }
  };

  const chooseCommentImage = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) { setError("Allow photo library access to attach an image to your comment."); return; }
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes:["images"], quality:0.85, allowsEditing:false });
      if (result.canceled || !result.assets[0]) return;
      const asset = result.assets[0];
      const mimeType = asset.mimeType || "image/jpeg";
      if (!["image/jpeg","image/png","image/webp","image/gif"].includes(mimeType)) { setError("Choose a JPG, PNG, WebP or GIF image."); return; }
      if (asset.fileSize && asset.fileSize > MAX_MEDIA) { setError("Comment images must be 50 MB or smaller."); return; }
      setCommentImage({uri:asset.uri,mimeType,fileName:asset.fileName || "comment-image."+mimeType.split("/")[1],mediaType:"image"});
      setCommentAudio(null);
      setError("");
    } catch(e) { setError(e instanceof Error ? e.message : "Could not select a comment image."); }
  };

  const toggleLike = async (postId: string) => {
    if (!userId) return;
    const wasLiked = likedPostIds.includes(postId);
    setLikedPostIds((current) => wasLiked ? current.filter((id) => id !== postId) : [...current, postId]);
    setBusy(true);
    try {
      const { data: existing, error: readError } = await supabase.from("social_post_reactions").select("id").eq("post_id",postId).eq("user_id",userId).maybeSingle();
      if (readError) throw readError;
      const result = existing
        ? await supabase.from("social_post_reactions").delete().eq("id",existing.id)
        : await supabase.from("social_post_reactions").insert({ post_id:postId,user_id:userId });
      if (result.error) throw result.error;
      await load({ silent: true });
    } catch (error) {
      setLikedPostIds((current) => wasLiked ? [...new Set([...current, postId])] : current.filter((id) => id !== postId));
      setError(error instanceof Error ? error.message : "Could not update the reaction.");
    } finally {
      setBusy(false);
    }
  };

  const saveInvestmentProfile = async () => { if(!userId)return; setBusy(true); const {error:e}=await socialDb.from("social_investment_profiles").upsert({user_id:userId,role:investRole,organization_name:investOrg.trim()||null,headline:investHeadline.trim()||null,bio:investBio.trim()||null,location:investLocation.trim()||null,visibility:"public"},{onConflict:"user_id"}); if(e)setError(e.message); else await load({ silent: true }); setBusy(false); };
  const publishOpportunity = async (): Promise<boolean> => { if(!userId)return false; if(!["idea","prototype","early_revenue","growth","established"].includes(opportunityStage)){setError("Choose a valid opportunity stage.");return false;} if(!["MWK","USD","ZAR","GBP","EUR"].includes(opportunityCurrency)){setError("Choose a supported funding currency.");return false;} if(opportunityTitle.trim().length<3||opportunityDescription.trim().length<20||opportunityIndustry.trim().length<2){setError("Add a title, a description of at least 20 characters and an industry.");return false;} const goal=opportunityGoal.trim()?Number(opportunityGoal):null; if(goal!==null&&(!Number.isFinite(goal)||goal<=0)){setError("Funding target must be a positive number.");return false;} setBusy(true); const {error:e}=await socialDb.from("social_investment_opportunities").insert({founder_id:userId,title:opportunityTitle.trim(),description:opportunityDescription.trim(),industry:opportunityIndustry.trim(),stage:opportunityStage,funding_goal:goal,currency:opportunityCurrency,use_of_funds:opportunityFunds.trim()||null}); if(e)setError(e.message); else {setOpportunityTitle("");setOpportunityDescription("");setOpportunityIndustry("");setOpportunityGoal("");setOpportunityFunds("");await load({ silent: true });} setBusy(false); return !e; };
  const updateOpportunity = async (item:Opportunity,status:"open"|"paused"|"closed") => {setBusy(true);const {error:e}=await socialDb.from("social_investment_opportunities").update({status}).eq("id",item.id).eq("founder_id",userId);if(e)setError(e.message);else await load({ silent: true });setBusy(false);};
  const sendConnection = async (personId: string) => {
    if (!userId) return; setBusy(true);
    const { error: e } = await supabase.from("social_connections").insert({ requester_id:userId,recipient_id:personId,status:"pending" });
    if (e) setError(e.message);
    else {
      setDismissedFriendIds(current => new Set(current).add(personId));
      await load({ silent: true });
    }
    setBusy(false);
  };
  const respondConnection = async (connection: Connection, status: "accepted" | "declined") => {
    setBusy(true); const { error: e } = await supabase.from("social_connections").update({ status }).eq("id",connection.id);
    if (e) setError(e.message); else await load({ silent: true }); setBusy(false);
  };
  const cancelConnection = async (connection: Connection) => {
    if (!userId || connection.requester_id !== userId || connection.status !== "pending") return;
    setBusy(true);
    const { error: cancelError } = await supabase.from("social_connections").delete().eq("id",connection.id).eq("requester_id",userId).eq("status","pending");
    if (cancelError) setError(cancelError.message);
    else {
      setDismissedFriendIds(current => new Set(current).add(connection.recipient_id));
      await load({ silent: true });
    }
    setBusy(false);
  };
  const visibleSocialAlerts = socialAlerts.filter(alert => !alert.title.startsWith("New message from "));
  const unreadVisibleAlerts = visibleSocialAlerts.filter(alert => !alert.read);
  const filteredSocialAlerts = visibleSocialAlerts.filter(alert => {
    if (!notificationSearchTerm.trim()) return true;
    const actorName = alert.actor_id ? (profiles[alert.actor_id]?.developer_name || profiles[alert.actor_id]?.display_name || "") : "";
    return [alert.title,alert.body,actorName].join(" ").toLocaleLowerCase().includes(notificationSearchTerm.trim().toLocaleLowerCase());
  });
  const notificationToday = new Date().toDateString();
  const notificationGroups = [
    { title:"New", rows:filteredSocialAlerts.filter(alert => !alert.read) },
    { title:"Today", rows:filteredSocialAlerts.filter(alert => alert.read && new Date(alert.created_at).toDateString() === notificationToday) },
    { title:"Earlier", rows:filteredSocialAlerts.filter(alert => alert.read && new Date(alert.created_at).toDateString() !== notificationToday) },
  ].filter(group => group.rows.length > 0);

  const markAlertRead = async (id: string) => {
    if (!userId) return;
    const { error: e } = await supabase.from("social_notifications").update({ read: true }).eq("id", id).eq("user_id", userId);
    if (e) setError(e.message);
    else setSocialAlerts(rows => rows.map(row => row.id === id ? { ...row, read: true } : row));
  };

  const markAllAlertsRead = async () => {
    if (!userId || !unreadVisibleAlerts.length || alertActionBusy) return;
    setAlertActionBusy(true);
    const ids = unreadVisibleAlerts.map(alert => alert.id);
    const { error: e } = await supabase.from("social_notifications").update({ read: true }).in("id", ids).eq("user_id", userId);
    if (e) setError(e.message);
    else setSocialAlerts(rows => rows.map(row => ids.includes(row.id) ? { ...row, read: true } : row));
    setAlertActionBusy(false);
  };

  const deleteSocialAlert = async (id: string) => {
    if (!userId || alertActionBusy) return;
    setAlertActionBusy(true);
    const { error: e } = await supabase.from("social_notifications").delete().eq("id", id).eq("user_id", userId);
    if (e) setError(e.message);
    else setSocialAlerts(rows => rows.filter(row => row.id !== id));
    setAlertActionBusy(false);
  };

  const openSocialNotification = async (alert: {id:string;title:string;target_type?:string|null;actor_id?:string|null;post_id?:string|null;comment_id?:string|null;connection_id?:string|null}) => {
    await markAlertRead(alert.id);
    const target = alert.target_type;
    if (target === "post" || target === "comment") {
      if (!alert.post_id) { setError("This notification no longer has a linked post."); return; }
      let post = posts.find(item => item.id === alert.post_id);
      if (!post) {
        const { data, error: postError } = await supabase.from("social_posts").select("id,author_id,body,created_at,media_url,media_type").eq("id", alert.post_id).maybeSingle();
        if (postError || !data) { setError(postError?.message || "The linked post is no longer available."); return; }
        post = data as Post;
        setPosts(rows => [post!, ...rows]);
        const { data: commentRows, error: commentError } = await supabase.from("social_post_comments").select("id,post_id,author_id,body,created_at,parent_comment_id,media_url,media_type").eq("post_id", alert.post_id).order("created_at", { ascending: true }).limit(500);
        if (commentError) setError(commentError.message);
        else setComments(rows => [...rows.filter(row => row.post_id !== alert.post_id), ...((commentRows ?? []) as Comment[])]);
      }
      setSection("Feed");
      setProfilePage(null);
      setFocusedPostId(alert.post_id);
      setFocusedCommentId(target === "comment" ? alert.comment_id ?? null : null);
      setCommentTarget(null);
      return;
    }
    if (target === "connection") {
      setSection("Friends");
      setProfilePage(null);
      setFocusedPostId(null);
      setFocusedCommentId(null);
      if (alert.actor_id && !profiles[alert.actor_id]) {
        const { data } = await supabase.from("public_profiles").select("id,display_name,developer_name,bio,avatar_url,cover_image_url,kyc_status").eq("id", alert.actor_id).maybeSingle();
        if (data) setProfiles(rows => ({...rows,[alert.actor_id!]:data as Profile}));
      }
      return;
    }
    if (target === "profile" && alert.actor_id) {
      setSection("Feed");
      setFocusedPostId(null);
      setFocusedCommentId(null);
      setProfilePage(alert.actor_id);
      if (!profiles[alert.actor_id]) {
        const { data, error: profileError } = await supabase.from("public_profiles").select("id,display_name,developer_name,bio,avatar_url,cover_image_url,kyc_status").eq("id", alert.actor_id).maybeSingle();
        if (profileError) setError(profileError.message);
        else if (data) setProfiles(rows => ({...rows,[alert.actor_id!]:data as Profile}));
      }
      return;
    }
    if (target === "message" && alert.actor_id) {
      setFocusedPostId(null);
      setFocusedCommentId(null);
      await openConversation(alert.actor_id);
      setSection("Messages");
      return;
    }
    // Older notifications have no target metadata. Use a safe section fallback.
    setSection(alert.title.toLowerCase().includes("friend request") ? "Friends" : "Feed");
    setProfilePage(null);
    setFocusedPostId(null);
    setFocusedCommentId(null);
  };
  const sendMessage = async () => {
    if (!userId || !selectedPerson || !messageDraft.trim()) return;
    if (messageDraft.trim().length > 4000) { setError("Messages are limited to 4,000 characters."); return; }
    setBusy(true); const { error: e } = await supabase.from("social_messages").insert({ sender_id:userId,recipient_id:selectedPerson,body:messageDraft.trim() });
    if (e) setError(e.message); else { setMessageDraft(""); await load({ silent: true }); } setBusy(false);
  };
  const openConversation = async (id: string) => {
    setSelectedPerson(id);
    setSection("Messages");
    if (!userId) return;

    const unreadIds = messages
      .filter((message) => message.sender_id === id && message.recipient_id === userId && !message.read_at)
      .map((message) => message.id);
    if (!unreadIds.length) return;

    const readAt = new Date().toISOString();
    const { error: readError } = await supabase
      .from("social_messages")
      .update({ read_at: readAt })
      .in("id", unreadIds)
      .eq("recipient_id", userId);

    if (readError) {
      setError("Could not mark messages as read. Please try again.");
      return;
    }

    setMessages((current) =>
      current.map((message) =>
        unreadIds.includes(message.id) ? { ...message, read_at: readAt } : message,
      ),
    );
  };
  const renderProfile = (id: string) => {
    const p = profiles[id]; if (!p) return null;
    const isOwner = id === userId;
    const listingsForProfile = searchListings.filter(listing=>listing.developer_id===id);
    const photosForProfile = posts.filter(post=>post.author_id===id && post.media_url && post.media_type==="image");
    return <View style={s.profilePage}>
      <View style={s.profileCoverWrap}>
        {profileCoverUrls[id] ? <Image source={{uri:profileCoverUrls[id]}} style={s.cover} resizeMode="cover" onError={() => setProfileCoverUrls(current => { const next = {...current}; delete next[id]; return next; })} /> : <View style={s.coverPlaceholder}><MaterialCommunityIcons name="image-outline" size={38} color="#FFFFFF" /></View>}
        {isOwner ? <TouchableOpacity accessibilityRole="button" accessibilityLabel="Update cover photo" disabled={!!profileMediaBusy} onPress={()=>void pickProfileImage("cover")} style={s.coverCamera}>{profileMediaBusy==="cover"?<ActivityIndicator size="small" color="#FFFFFF"/>:<MaterialCommunityIcons name="camera" size={17} color="#FFFFFF"/>}</TouchableOpacity> : null}
      </View>
      <View style={s.profileIdentity}>
        <View style={s.profileAvatarOverlap}>
          {profileAvatarUrls[id] ? <Image source={{uri:profileAvatarUrls[id]}} style={s.avatarLarge} resizeMode="cover" onError={() => setProfileAvatarUrls(current => { const next = {...current}; delete next[id]; return next; })} /> : <View style={s.avatarLarge}><Text style={s.avatarText}>{name(id).slice(0,1).toUpperCase()}</Text></View>}
          {isOwner ? <TouchableOpacity accessibilityRole="button" accessibilityLabel="Update profile photo" disabled={!!profileMediaBusy} onPress={()=>void pickProfileImage("avatar")} style={s.avatarCamera}>{profileMediaBusy==="avatar"?<ActivityIndicator size="small" color="#FFFFFF"/>:<MaterialCommunityIcons name="camera" size={14} color="#FFFFFF"/>}</TouchableOpacity> : null}
        </View>
        <View style={s.profileNameBlock}><View style={s.verifiedNameRow}><Text style={s.profileDisplayName}>{name(id)}</Text>{p.kyc_status === "approved" ? <MaterialCommunityIcons accessibilityLabel="Verified developer" name="check-decagram" size={18} color="#0866FF" /> : null}</View>{p.kyc_status === "approved" ? <Text style={s.verifiedLabel}>Verified developer</Text> : null}</View>
      </View>
      {p.bio ? <TouchableOpacity accessibilityRole="button" onPress={openProfileEditor}><Text style={s.profileBio}>{p.bio}</Text></TouchableOpacity> : isOwner ? <TouchableOpacity accessibilityRole="button" onPress={openProfileEditor} style={s.addBioLink}><Text style={s.addBioText}>Add a bio...</Text></TouchableOpacity> : null}
      <View style={s.profileActionRow}>
        {isOwner ? <>
          <TouchableOpacity accessibilityRole="button" onPress={()=>setStoryCreateOpen(true)} style={s.profilePrimaryAction}><MaterialCommunityIcons name="plus" size={18} color="#FFFFFF"/><Text style={s.profilePrimaryActionText}>Add to story</Text></TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" onPress={openProfileEditor} style={s.profileSecondaryAction}><MaterialCommunityIcons name="pencil" size={16} color="#1F1F1F"/><Text style={s.profileSecondaryActionText}>Edit profile</Text></TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="More profile options" onPress={()=>showProfileOptions(id,true)} style={s.profileMoreAction}><MaterialCommunityIcons name="dots-horizontal" size={21} color="#1F1F1F"/></TouchableOpacity>
        </> : <>
          {acceptedIds.has(id) ? <TouchableOpacity accessibilityRole="button" onPress={()=>void openConversation(id)} style={s.profilePrimaryAction}><MaterialCommunityIcons name="message" size={17} color="#FFFFFF"/><Text style={s.profilePrimaryActionText}>Message</Text></TouchableOpacity> : <View style={s.profilePrimaryAction}><FriendAction onPress={() => void sendConnection(id)} /></View>}
          <TouchableOpacity accessibilityRole="button" onPress={()=>showProfileOptions(id,false)} style={s.profileMoreAction}><MaterialCommunityIcons name="dots-horizontal" size={21} color="#1F1F1F"/></TouchableOpacity>
        </>}
      </View>
      <View style={s.profileStats}>
        <View style={s.profileStat}><Text style={s.profileStatValue}>{profileStats[id]?.posts ?? "—"}</Text><Text style={s.profileStatLabel}>Posts</Text></View>
        <View style={s.profileStat}><Text style={s.profileStatValue}>{profileStats[id]?.friends ?? "—"}</Text><Text style={s.profileStatLabel}>Friends</Text></View>
        <View style={s.profileStat}><Text style={s.profileStatValue}>{profileStats[id]?.apps ?? "—"}</Text><Text style={s.profileStatLabel}>Published apps</Text></View>
        <View style={s.profileStat}><Text style={s.profileStatValue}>{profileStats[id]?.listings ?? "—"}</Text><Text style={s.profileStatLabel}>Published listings</Text></View>
      </View>
      <View style={s.profileTabs}>
        {(["Posts","Photos","Listings","About"] as const).map(tab=><TouchableOpacity key={tab} accessibilityRole="button" onPress={()=>setProfileTab(tab)} style={[s.profileTab,profileTab===tab&&s.profileTabActive]}><Text style={[s.profileTabText,profileTab===tab&&s.profileTabTextActive]}>{tab}</Text>{profileTab===tab?<View style={s.profileTabIndicator}/>:null}</TouchableOpacity>)}
      </View>
      {profileTab==="Listings" && listingsForProfile.length ? <View style={s.profileListings}>
        <Text style={s.section}>Published apps and websites</Text>
        {searchListings.filter(listing=>listing.developer_id===id).map(listing=><TouchableOpacity key={listing.id} accessibilityRole="button" onPress={()=>openListing(listing.slug)} style={s.profileListing}>
          <View style={s.profileListingIcon}>
            {listing.icon_display_url
              ? <Image source={{uri:listing.icon_display_url}} resizeMode="cover" style={s.profileListingImage}/>
              : <Text style={s.profileListingFallback}>{listing.name.slice(0,2).toUpperCase()}</Text>}
          </View>
          <View style={{flex:1,minWidth:0}}><Text style={s.authorName}>{listing.name}</Text><Text style={s.muted}>{listing.tagline||listing.kind||"Published MAS listing"}</Text></View>
          <MaterialCommunityIcons name="chevron-right" size={22} color="#444746"/>
        </TouchableOpacity>)}
      </View> : null}
      {profileTab==="Listings" && searchProjects.some(project=>project.developer_id===id) ? <>
        <Text style={s.section}>Featured projects</Text>
        {searchProjects.filter(project=>project.developer_id===id).map(project=><TouchableOpacity key={project.id} accessibilityRole="button" onPress={()=>void openProject(project.url)} style={s.profileProject}>
          <Text style={s.authorName}>{project.title}</Text><Text style={s.muted}>{project.project_type}</Text>{project.description?<Text style={s.copy}>{project.description}</Text>:null}
        </TouchableOpacity>)}
      </> : null}
      {profileTab==="Posts" ? <><View style={s.profileSectionDivider}/><Text style={s.profileSectionTitle}>Posts</Text>
      {posts.filter(post => post.author_id === id && !hiddenPostIds.has(post.id)).map(post => {
        const list = commentsByPost[post.id] ?? [];
        const liked = likedPostIds.includes(post.id);
        return <View key={post.id} style={s.feedPost}>
          <View style={s.postHeader}>
            <View style={s.postAuthorTap}>
              {profileAvatarUrls[id] ? <Image source={{uri:profileAvatarUrls[id]}} style={s.postAvatar} onError={() => setProfileAvatarUrls(current => { const next = {...current}; delete next[id]; return next; })} /> : <View style={s.postAvatarFallback}><Text style={s.postAvatarText}>{name(id).slice(0,1).toUpperCase()}</Text></View>}
              <View style={s.postAuthorMeta}>
                <View style={s.verifiedNameRow}><Text style={s.postAuthorName}>{name(id)}</Text>{p.kyc_status === "approved" ? <MaterialCommunityIcons accessibilityLabel="Verified developer" name="check-decagram" size={18} color="#0866FF" /> : null}</View>
                <Text style={s.postTimestamp}>{postRelativeTime(post.created_at)}</Text>
              </View>
            </View>
            <View style={{flexDirection:"row",alignItems:"center"}}><TouchableOpacity accessibilityRole="button" accessibilityLabel="Hide post" onPress={()=>hidePost(post.id)} style={s.postMore}><MaterialCommunityIcons name="close" size={21} color="#65676B" /></TouchableOpacity><TouchableOpacity accessibilityRole="button" accessibilityLabel="Post options" onPress={()=>openPostOptions(post)} style={s.postMore}><MaterialCommunityIcons name="dots-horizontal" size={25} color="#666666" /></TouchableOpacity></View>
          </View>
          {activePostMenu===post.id?<View style={s.postMenu}><TouchableOpacity onPress={()=>setActivePostMenu(null)}><Text style={s.postMenuText}>Close</Text></TouchableOpacity></View>:null}
          {post.body ? <TouchableOpacity activeOpacity={0.85} disabled={!!focusedPostId} onPress={() => {setProfilePage(null);setSection("Feed");setFocusedPostId(post.id);setCommentTarget({postId:post.id,parentId:null});}}><Text style={[s.postBody,!post.media_url && (post.body.length <= 100 ? s.postTextOnlyShort : post.body.length <= 280 ? s.postTextOnlyMedium : s.postTextOnlyLong)]}>{post.body}</Text></TouchableOpacity> : null}
          {post.media_url && post.media_type === "image" ? <TouchableOpacity activeOpacity={0.9} disabled={!!focusedPostId} onPress={() => {setProfilePage(null);setSection("Feed");setFocusedPostId(post.id);setCommentTarget({postId:post.id,parentId:null});}}><Image source={{uri:post.media_url}} style={[s.postImage,s.profilePostImage]} resizeMode="cover" /></TouchableOpacity> : null}
          {post.media_url && post.media_type === "video" ? <NativeVideoPlayer uri={post.media_url} /> : null}
          <View style={s.reactionBar}>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={liked ? "Unlike post" : "Like post"} disabled={busy} onPress={()=>void toggleLike(post.id)} style={s.reactionButton}><MaterialCommunityIcons name="thumb-up-outline" size={19} color={liked?BLUE:"#65676B"} /></TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={"Open comments for " + name(post.author_id) + "'s post"} onPress={()=>{setProfilePage(null);setSection("Feed");setFocusedPostId(post.id);setCommentTarget({postId:post.id,parentId:null});}} style={s.reactionButton}><MaterialCommunityIcons name="comment-account-outline" size={20} color="#65676B" /></TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Share post" onPress={()=>void sharePost(post)} style={s.reactionButton}><MaterialCommunityIcons name="share-outline" size={19} color="#65676B" /></TouchableOpacity>
          </View>
          {focusedPostId === post.id ? <View style={s.focusedCommentsArea}>{list.map(comment => <View key={comment.id} style={[s.commentRow,comment.author_id === userId && s.commentRowOutgoing,comment.parent_comment_id ? s.reply : null,focusedCommentId === comment.id && s.notificationFocusedComment]}>
            <TouchableOpacity accessibilityRole="button" onPress={()=>setProfilePage(comment.author_id)} style={s.commentAvatarWrap}>
              {profileAvatarUrls[comment.author_id] ? <Image source={{uri:profileAvatarUrls[comment.author_id]}} style={s.commentAvatar}/> : <View style={s.commentAvatarFallback}><Text style={s.commentAvatarInitial}>{name(comment.author_id).trim().slice(0,1).toUpperCase()}</Text></View>}
            </TouchableOpacity>
            <View style={[s.commentContent,comment.author_id === userId && s.commentContentOutgoing]}>
              <View style={[s.commentBubble,comment.author_id === userId && s.commentBubbleOutgoing]}>
                <Text style={[s.commentAuthor,comment.author_id === userId && s.commentAuthorOutgoing]}>{name(comment.author_id)}</Text>
                {comment.body ? <Text style={[s.commentText,comment.author_id === userId && s.commentTextOutgoing]}>{comment.body}</Text> : null}
                {comment.media_url && comment.media_type === "audio" ? <VoiceReplyPlayer uri={comment.media_url} outgoing={comment.author_id === userId} /> : null}
              </View>
              <View style={[s.commentMetaRow,comment.author_id === userId && s.commentMetaRowOutgoing]}>
                <Text style={s.commentMetaText}>Like</Text>
                <Text style={s.commentMetaDot}>·</Text>
                <TouchableOpacity accessibilityRole="button" onPress={() => setCommentTarget({postId:post.id,parentId:comment.id})}><Text style={s.commentMetaText}>Reply</Text></TouchableOpacity>
                <Text style={s.commentTimestamp}>{notificationRelativeTime(comment.created_at)}</Text>
              </View>
            </View>
          </View>) }{!list.length ? <View style={s.focusedCommentsEmpty}><Text style={s.focusedCommentsEmptyText}>No comments yet. Be the first to comment.</Text></View> : null}</View> : null}
          {!focusedPostId && commentTarget?.postId === post.id             ? <>
              {commentTarget.parentId ? <View style={s.commentReplyingStrip}>
                <Text style={s.commentReplyingText}>Replying to {name(comments.find(item => item.id === commentTarget.parentId)?.author_id ?? "")}</Text>
                <TouchableOpacity accessibilityRole="button" accessibilityLabel="Cancel reply" onPress={() => setCommentTarget({postId:post.id,parentId:null})} style={s.commentReplyingDismiss}><MaterialCommunityIcons name="close" size={15} color="#65676B"/></TouchableOpacity>
              </View> : null}
              <View style={s.commentComposer}>
                <TouchableOpacity accessibilityRole="button" accessibilityLabel={commentVoiceMode ? (isRecordingComment ? "Stop voice recording" : "Start voice comment recording") : "Attach picture to comment"} disabled={busy} onPress={() => commentVoiceMode ? void recordCommentVoice() : void chooseCommentImage()} style={s.commentAttachButton}>
                  <MaterialCommunityIcons name={commentVoiceMode ? (isRecordingComment ? "microphone" : "microphone-outline") : "image-plus-outline"} size={21} color={isRecordingComment ? "#D93025" : commentImage || commentAudio ? BLUE : "#65676B"}/>
                </TouchableOpacity>
                <Animated.View {...commentComposerPanResponder.panHandlers} style={[s.commentComposerPill,{transform:[{translateX:commentComposerShift}]}]}>
                  <TextInput value={commentDraft} onChangeText={setCommentDraft} maxLength={1000} placeholder={commentTarget.parentId?"Write a reply…":"Write a comment…"} placeholderTextColor="#65676B" style={s.commentComposerInput} multiline returnKeyType="send" onSubmitEditing={()=>{if(!isRecordingComment&&(commentDraft.trim()||commentAudio||commentImage))void submitComment();}}/>
                </Animated.View>
                <TouchableOpacity accessibilityRole="button" accessibilityLabel="Send comment" disabled={busy || isRecordingComment || !(commentDraft.trim()||commentAudio||commentImage)} onPress={()=>void submitComment()} style={[s.commentSendButton,(commentDraft.trim()||commentAudio||commentImage)?s.commentSendReady:null]}>
                  <MaterialCommunityIcons name="send" size={19} color={(commentDraft.trim()||commentAudio||commentImage)?"#FFFFFF":BLUE}/>
                </TouchableOpacity>
                {commentAudio ? <TouchableOpacity accessibilityRole="button" accessibilityLabel="Remove attached audio" onPress={()=>setCommentAudio(null)} style={s.commentAudioRemove}><MaterialCommunityIcons name="close-circle" size={17} color="#667085"/></TouchableOpacity> : null}
                {commentImage ? <View style={s.commentImagePreview}><Image source={{uri:commentImage.uri}} style={s.commentImagePreviewImage}/><TouchableOpacity accessibilityRole="button" accessibilityLabel="Remove attached picture" onPress={()=>setCommentImage(null)} style={s.commentImageRemove}><MaterialCommunityIcons name="close-circle" size={18} color="#667085"/></TouchableOpacity></View> : null}
              </View>
            </> : null}
        </View>;
      })}
      {!posts.some(post => post.author_id === id) ? <Text style={s.copy}>No posts yet.</Text> : <EndPostSkeleton />}
      </> : null}
      {profileTab==="Photos" ? <View style={s.profilePhotoGrid}>{photosForProfile.map(post=><TouchableOpacity key={post.id} accessibilityRole="button" onPress={()=>{setFocusedPostId(post.id);setCommentTarget({postId:post.id,parentId:null});}}><Image source={{uri:post.media_url!}} style={s.profilePhotoTile}/></TouchableOpacity>)}</View> : null}
      {profileTab==="About" ? <View style={s.profileAbout}><Text style={s.profileSectionTitle}>About</Text>{p.bio ? <Text style={s.profileBio}>{p.bio}</Text> : <Text style={s.muted}>No bio shared.</Text>}<Text style={s.muted}>{p.kyc_status==="approved"?"Verified developer":"MAS member"}</Text></View> : null}
    </View>;
  };

  if (loading) return <SocialSkeleton />;
  if (!userId) return <View style={s.root}><View style={{padding:20}}><Text style={s.title}>MAS Social</Text><Text style={s.copy}>{error || "Sign in to access Social."}</Text><Action title="Continue with Google" onPress={onRequireAuth} /><Action title="Try again" secondary onPress={() => void load()} /></View></View>;
  const navItems = [
    {key:"Feed",glyph:"home-outline",label:"Home"},
    {key:"Friends",glyph:"account-multiple-outline",label:"Friends"},
    {key:"Messages",glyph:"chat-processing-outline",label:"Messages"},
    {key:"Notifications",glyph:"bell-outline",label:"Alerts"},
    {key:"Search",glyph:"magnify",label:"Search"},
  ] as const;
  const unreadAlerts = socialAlerts.filter(alert=>!alert.read).length;
  const unreadMessages = messages.filter(message => message.recipient_id === userId && message.sender_id !== userId && !message.read_at).length;
  const ownAvatar = ownAvatarUrl ?? (profiles[userId]?.avatar_url?.startsWith("http") ? profiles[userId]?.avatar_url : null);

  const renderCommentThread = (comment: Comment, allComments: Comment[], depth = 0): any => {
    const replies = allComments.filter(item => item.parent_comment_id === comment.id);
    return <View key={comment.id}>
      <View style={[s.commentRow,comment.author_id === userId && s.commentRowOutgoing,depth > 0 ? { marginLeft: Math.min(depth, 3) * 18 } : null,focusedCommentId === comment.id && s.notificationFocusedComment]}>
        <TouchableOpacity accessibilityRole="button" onPress={() => { setFocusedPostId(null); setCommentTarget(null); setProfilePage(comment.author_id); }} style={s.commentAvatarWrap}>
          {profileAvatarUrls[comment.author_id] ? <Image source={{uri:profileAvatarUrls[comment.author_id]}} style={s.commentAvatar}/> : <View style={s.commentAvatarFallback}><Text style={s.commentAvatarInitial}>{name(comment.author_id).trim().slice(0,1).toUpperCase()}</Text></View>}
        </TouchableOpacity>
        <View style={[s.commentContent,comment.author_id === userId && s.commentContentOutgoing]}>
          <View style={[s.commentBubble,comment.author_id === userId && s.commentBubbleOutgoing]}>
            <Text style={[s.commentAuthor,comment.author_id === userId && s.commentAuthorOutgoing]}>{name(comment.author_id)}</Text>
            {comment.body ? <Text style={[s.commentText,comment.author_id === userId && s.commentTextOutgoing]}>{comment.body}</Text> : null}
            {comment.media_url && comment.media_type === "image" ? <Image source={{uri:comment.media_url}} resizeMode="cover" style={{width:180,height:180,borderRadius:12,marginTop:6,backgroundColor:"#E4E6EB"}}/> : null}
            {comment.media_url && comment.media_type === "audio" ? <VoiceReplyPlayer uri={comment.media_url} outgoing={comment.author_id === userId} /> : null}
          </View>
          <View style={[s.commentMetaRow,comment.author_id === userId && s.commentMetaRowOutgoing]}>
            <Text style={s.commentMetaText}>Like</Text><Text style={s.commentMetaDot}>·</Text>
            <TouchableOpacity accessibilityRole="button" onPress={() => setCommentTarget({postId:comment.post_id,parentId:comment.id})}><Text style={s.commentMetaText}>Reply</Text></TouchableOpacity>
            <Text style={s.commentTimestamp}>{notificationRelativeTime(comment.created_at)}</Text>
          </View>
        </View>
      </View>
      {depth < 4 ? replies.map(reply => renderCommentThread(reply, allComments, depth + 1)) : null}
    </View>;
  };

  const collaboFilters = ["All","App Dev","Design","Content","Marketing"];
  const grantFilters = ["All","Tech & Apps","Startups","Creative","Community"];
  const crowdfundFilters = ["All","Apps & Software","Hardware","Community","Creative"];
  const filteredCollabs = collabs.filter(item=>(item.status==="open"||item.creator_id===userId)&&(collaboFilter==="All"||item.category===collaboFilter));
  const filteredGrants = grants.filter(item=>(item.status==="active"||item.creator_id===userId)&&(grantFilter==="All"||item.category===grantFilter));
  const filteredCampaigns = campaigns.filter(item=>(item.status==="active"||item.creator_id===userId)&&(crowdfundFilter==="All"||item.category===crowdfundFilter));
  const money = (value:number|null,currency:string) => value===null?"Amount not specified":(currency==="MWK"?"MK ":"$")+Number(value).toLocaleString();
  return <View style={s.root}>
    {section === "Feed" && !profilePage && !focusedPostId && !composerOpen ? <View style={s.header}>
      <Text style={s.headerTitle}>Social</Text>
      <View style={s.headerActions}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="More Social sections" onPress={()=>setMenuOpen(v=>!v)} style={s.menuButton}><MaterialCommunityIcons name="menu" size={27} color="#1F1F1F" /></TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={exitLabel === "Developer Mode" ? "Close Social and return to Developer Mode" : "Close Social and return to App Store"} onPress={onExit} style={s.menuButton}><MaterialCommunityIcons name="close" size={25} color="#1F1F1F" /></TouchableOpacity>
      </View>
    </View> : null}
    {!isStandalonePage && !focusedPostId ? <View style={s.iconNav}>
      {navItems.map(item=><TouchableOpacity key={item.key} accessibilityRole="button" accessibilityLabel={item.label} onPress={()=>{setSection(item.key);setProfilePage(null);setFocusedPostId(null);setFocusedCommentId(null);setMenuOpen(false);}} style={[s.iconNavItem,section===item.key&&!profilePage&&s.iconNavItemActive]}>
        <MaterialCommunityIcons name={item.glyph} size={26} color={section===item.key&&!profilePage?BLUE:"#666666"} />
        {((item.key==="Notifications"&&unreadAlerts>0)||(item.key==="Messages"&&unreadMessages>0))?<View style={s.navBadge}><Text style={s.navBadgeText}>{(item.key==="Notifications"?unreadAlerts:unreadMessages)>9?"9+":(item.key==="Notifications"?unreadAlerts:unreadMessages)}</Text></View>:null}
      </TouchableOpacity>)}
    </View> : null}
    {menuOpen && !isStandalonePage && !focusedPostId?<View style={s.moreMenuOverlay}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close menu" activeOpacity={1} onPress={()=>setMenuOpen(false)} style={s.moreMenuBackdrop}/>
      <View style={s.moreMenu}>
        <TouchableOpacity accessibilityRole="button" activeOpacity={0.72} onPress={()=>{setMenuOpen(false);onExit();}} style={s.moreMenuRow}><View style={s.moreMenuIconBadge}><MaterialCommunityIcons name={exitLabel === "Developer Mode" ? "arrow-left" : "store-outline"} size={19} color="#4B5563"/></View><Text style={s.moreMenuText}>{exitLabel}</Text></TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" activeOpacity={0.72} onPress={()=>{setSection("My profile");setProfilePage(null);setMenuOpen(false);}} style={s.moreMenuRow}><View style={s.moreMenuIconBadge}><MaterialCommunityIcons name="account-circle-outline" size={20} color="#4B5563"/></View><Text style={s.moreMenuText}>My Profile</Text></TouchableOpacity>
        <View style={s.moreMenuDivider}/>
        <TouchableOpacity accessibilityRole="button" activeOpacity={0.72} onPress={()=>{setMenuOpen(false);setActiveReelIndex(0);setReelCommentOpen(false);setReelCommentTarget(null);setReelsOpen(true);}} style={s.moreMenuRow}><View style={s.moreMenuIconBadge}><MaterialCommunityIcons name="movie-open-play-outline" size={19} color="#4B5563"/></View><Text style={s.moreMenuText}>Reels</Text></TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" activeOpacity={0.72} onPress={()=>{setSection("Find Investors");setProfilePage(null);setMenuOpen(false);}} style={s.moreMenuRow}><View style={s.moreMenuIconBadge}><MaterialCommunityIcons name="briefcase-outline" size={19} color="#4B5563"/></View><Text style={s.moreMenuText}>Find Investors</Text></TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" activeOpacity={0.72} onPress={()=>{setSection("Collabo");setProfilePage(null);setMenuOpen(false);}} style={s.moreMenuRow}><View style={s.moreMenuIconBadge}><MaterialCommunityIcons name="handshake-outline" size={19} color="#4B5563"/></View><Text style={s.moreMenuText}>Collabo</Text></TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" activeOpacity={0.72} onPress={()=>{setSection("Grants");setProfilePage(null);setMenuOpen(false);}} style={s.moreMenuRow}><View style={s.moreMenuIconBadge}><MaterialCommunityIcons name="certificate-outline" size={19} color="#4B5563"/></View><Text style={s.moreMenuText}>Grants</Text></TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" activeOpacity={0.72} onPress={()=>{setSection("Crowdfund");setProfilePage(null);setMenuOpen(false);}} style={s.moreMenuRow}><View style={s.moreMenuIconBadge}><MaterialCommunityIcons name="heart-circle-outline" size={19} color="#4B5563"/></View><Text style={s.moreMenuText}>Crowdfund</Text></TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" activeOpacity={0.72} onPress={()=>{setSection("Monetization");setProfilePage(null);setMenuOpen(false);}} style={s.moreMenuRow}><View style={s.moreMenuIconBadge}><MaterialCommunityIcons name="wallet-outline" size={19} color="#4B5563"/></View><Text style={s.moreMenuText}>Monetise</Text></TouchableOpacity>
      </View>
    </View>:null}
    {composerOpen ? <View style={s.postingHeader}><TouchableOpacity accessibilityRole="button" accessibilityLabel="Back to Social feed" onPress={()=>setComposerOpen(false)} style={s.discussionBack}><MaterialCommunityIcons name="arrow-left" size={24} color="#1F1F1F"/></TouchableOpacity><Text style={s.postingHeaderTitle}>{editingPostId ? "Edit post" : "Create post"}</Text><View style={{width:44}}/></View> : null}
     {focusedPostId ? <View style={s.discussionHeader}><TouchableOpacity accessibilityRole="button" accessibilityLabel="Back to Social feed" onPress={() => {setFocusedPostId(null);setFocusedCommentId(null);setCommentTarget(null);setCommentDraft("");setCommentAudio(null);setCommentVoiceMode(false);}} style={s.discussionBack}><MaterialCommunityIcons name="arrow-left" size={24} color="#1F1F1F" /></TouchableOpacity><View style={{flex:1,minWidth:0}}><Text numberOfLines={1} style={s.discussionTitle}>{name(posts.find(item=>item.id===focusedPostId)?.author_id ?? "")}</Text><Text style={s.discussionSubtitle}>{comments.filter(comment=>comment.post_id===focusedPostId).length} comments</Text></View><TouchableOpacity accessibilityRole="button" accessibilityLabel="Post options" onPress={()=>{const current=posts.find(item=>item.id===focusedPostId);if(current)openPostOptions(current);}} style={s.discussionBack}><MaterialCommunityIcons name="dots-horizontal" size={24} color="#1F1F1F"/></TouchableOpacity></View> : null}
    <KeyboardAvoidingView style={s.messagesKeyboardHost} behavior={Platform.OS === "ios" ? "padding" : "height"} enabled={(section === "Messages" && !!selectedPerson) || !!focusedPostId}>
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[s.content,section === "Messages" && !!selectedPerson && s.messagesContent,focusedPostId ? s.focusedContent : null]} scrollEnabled={section !== "Messages"} keyboardShouldPersistTaps="handled">
      {composerOpen && section === "Feed" && !profilePage ? <View style={s.postingPage}>
         <View style={s.postingIdentity}>{ownAvatar ? <Image source={{uri:ownAvatar}} style={s.composerAvatar}/> : <View style={s.composerAvatarFallback}><Text style={s.composerAvatarText}>WG</Text></View>}<View style={{flex:1}}><Text style={s.postingAuthor}>{name(userId ?? "")}</Text><Text style={s.postingVisibility}>Public</Text></View></View>
         <TextInput autoFocus value={draft} onChangeText={setDraft} multiline maxLength={2000} placeholder="What would you like to share?" placeholderTextColor="#65676B" style={s.postingInput}/>
         <Text style={s.postingCounter}>{draft.length}/2000</Text>
         {picked ? <View style={s.postingMediaPreview}>{picked.mediaType === "image" ? <Image source={{uri:picked.uri}} resizeMode="contain" style={s.postingPreviewImage}/> : <View style={s.postingVideoPreview}><MaterialCommunityIcons name="video" size={28} color={BLUE}/><Text style={s.postingVideoName}>{picked.fileName}</Text></View>}<TouchableOpacity accessibilityRole="button" accessibilityLabel="Remove attachment" onPress={()=>setPicked(null)} style={s.postingRemoveMedia}><MaterialCommunityIcons name="close-circle" size={23} color="#FFFFFF"/></TouchableOpacity></View> : null}
         {error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}
         <View style={s.postingTools}><TouchableOpacity accessibilityRole="button" disabled={busy} onPress={()=>void pickMedia()} style={s.postingTool}><MaterialCommunityIcons name="image-plus" size={23} color="#31A24C"/><Text style={s.postingToolText}>Photo or video</Text></TouchableOpacity></View>
         <TouchableOpacity accessibilityRole="button" disabled={busy || !draft.trim()} onPress={()=>void submitPost()} style={[s.postingPublish,(busy || !draft.trim())&&s.postingPublishDisabled]}><Text style={s.postingPublishText}>{busy ? (editingPostId ? "Saving…" : "Posting…") : (editingPostId ? "Save changes" : "Post")}</Text></TouchableOpacity>
       </View> : profilePage ? <><View style={s.profileTopBar}><TouchableOpacity accessibilityRole="button" onPress={() => setProfilePage(null)} style={s.profileBackCompact}><MaterialCommunityIcons name="arrow-left" size={23} color="#1F1F1F"/><Text style={s.profileBackText}>Back to Social</Text></TouchableOpacity><TouchableOpacity accessibilityRole="button" accessibilityLabel="Search Social" onPress={()=>setSection("Search")} style={s.profileSearchButton}><MaterialCommunityIcons name="magnify" size={22} color="#1F1F1F"/></TouchableOpacity></View>{renderProfile(profilePage)}</> : section === "My profile" ? <><View style={s.profileTopBar}><TouchableOpacity accessibilityRole="button" onPress={() => setSection("Feed")} style={s.profileBackCompact}><MaterialCommunityIcons name="arrow-left" size={23} color="#1F1F1F"/><Text style={s.profileBackText}>Back to Social</Text></TouchableOpacity><TouchableOpacity accessibilityRole="button" accessibilityLabel="Search Social" onPress={()=>setSection("Search")} style={s.profileSearchButton}><MaterialCommunityIcons name="magnify" size={22} color="#1F1F1F"/></TouchableOpacity></View>{renderProfile(userId)}</> : null}
      {section === "Feed" && !profilePage && !composerOpen ? <>
        
        {!focusedPostId ? <View style={s.composer}>
          {ownAvatar?<Image source={{uri:ownAvatar}} style={s.composerAvatar}/>:<View style={s.composerAvatarFallback}><Text style={s.composerAvatarText}>WG</Text></View>}
          <TouchableOpacity activeOpacity={0.9} onPress={()=>setComposerOpen(true)} style={s.composerPrompt}>
            <Text numberOfLines={1} style={s.composerPromptText}>{draft.trim()||"What's on your mind?"}</Text>
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Add photo or video" activeOpacity={0.8} onPress={()=>{setComposerOpen(true);void pickMedia();}} style={s.composerPhotoButton}>
            <MaterialCommunityIcons name="image" size={23} color="#31A24C" />
            <Text style={s.composerPhotoLabel}>Photo</Text>
          </TouchableOpacity>
        </View> : null}
        {!focusedPostId && section === "Feed" ? <View style={s.storiesSection}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.storiesTrack}>
            <View style={[s.storyCard,s.storyCreateCard]}>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="View your story" activeOpacity={0.9} onPress={() => {if(storyGroups.some(group=>group.userId===userId)){setActiveStoryUserId(userId);setActiveStoryIndex(0);}}} style={s.storyCreateImage}>
                {ownAvatar && !storyAvatarFailed ? <Image source={{uri:ownAvatar}} onError={() => setStoryAvatarFailed(true)} style={s.storyCardImage} resizeMode="cover" /> : <View style={s.storyCreateFallback}><MaterialCommunityIcons name="camera-plus-outline" size={32} color={BLUE} /><Text style={s.storyCreateInitial}>{name(userId).slice(0,1).toUpperCase()}</Text></View>}
              </TouchableOpacity>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Create a story" activeOpacity={0.9} onPress={() => void pickStoryMedia()} style={s.storyCreateFooter}><View style={s.storyCreatePlus}><MaterialCommunityIcons name="plus" size={21} color="#FFFFFF" /></View><Text style={s.storyCreateLabel}>Create story</Text></TouchableOpacity>
            </View>
            {storyGroups.filter(group => group.userId !== userId && acceptedIds.has(group.userId)).length === 0 ? <View style={s.storyEmptyCard}><MaterialCommunityIcons name="account-multiple-outline" size={28} color="#7A869A" /><Text style={s.storyEmptyTitle}>No friends’ stories yet</Text><Text style={s.storyEmptyText}>Stories shared by your friends will appear here.</Text></View> : null}
            {storyGroups.filter(group => group.userId !== userId && acceptedIds.has(group.userId)).map(group => {
              const latest = group.stories[group.stories.length-1];
              return <TouchableOpacity key={group.userId} accessibilityRole="button" accessibilityLabel={"View "+name(group.userId)+"'s story"} activeOpacity={0.9} onPress={() => {setActiveStoryUserId(group.userId);setActiveStoryIndex(0);}} style={s.storyCard}>
                {latest.preview_url && latest.media_type === "image" ? <Image source={{uri:latest.preview_url}} style={s.storyCardImage} resizeMode="cover" /> : latest.preview_url ? <StoryVideoThumbnail uri={latest.preview_url}/> : <View style={s.storyVideoPreview}><MaterialCommunityIcons name="play-circle" size={38} color="#FFFFFF" /></View>}
                <View style={s.storyCountBadge}><Text style={s.storyCountText}>{group.stories.length}</Text></View>
                <View style={s.storyNameShade}><Text numberOfLines={2} style={s.storyFriendName}>{name(group.userId)}</Text></View>
              </TouchableOpacity>;
            })}
          </ScrollView>
        </View> : null}
        {!focusedPostId ? sponsored.map((ad) => (
          <View key={ad.id} style={s.card}>
            <Text style={s.muted}>SPONSORED</Text>
            <Text style={s.authorName}>{ad.headline}</Text>
            {ad.body ? <Text style={s.copy}>{ad.body}</Text> : null}
            {ad.image_url ? <Image source={{ uri: ad.image_url }} style={s.postImage} resizeMode="cover" /> : null}
            <Action
              title="Learn more"
              secondary
              onPress={() => {
                try {
                  const destination = new URL(ad.destination_url);
                  if (destination.protocol !== "https:") throw new Error();
                  void Linking.openURL(destination.toString());
                } catch {
                  setError("This sponsored link is invalid.");
                }
              }}
            />
          </View>
        )) : null}
        {!focusedPostId ? <MasNativeAd /> : null}
        {posts.filter(post => !hiddenPostIds.has(post.id) && (!focusedPostId || post.id === focusedPostId)).map(post => {
          const list = commentsByPost[post.id] ?? [];
          const liked = likedPostIds.includes(post.id);
          return <View key={post.id} style={[s.feedPost,focusedPostId===post.id&&s.focusedFeedPost]}>
            {!focusedPostId ? <>
            <View style={s.postHeader}>
              <TouchableOpacity style={s.postAuthorTap} onPress={() => {setProfilePage(post.author_id);setSection("Feed");}}>
                {profileAvatarUrls[post.author_id] ? <Image source={{uri:profileAvatarUrls[post.author_id]}} style={s.postAvatar} onError={() => setProfileAvatarUrls(current => { const next = {...current}; delete next[post.author_id]; return next; })} /> : <View style={s.postAvatarFallback}><Text style={s.postAvatarText}>{name(post.author_id).slice(0,1).toUpperCase()}</Text></View>}
                <View style={s.postAuthorMeta}>
                  <View style={s.verifiedNameRow}><Text style={s.postAuthorName}>{name(post.author_id)}</Text>{profiles[post.author_id]?.kyc_status === "approved" ? <MaterialCommunityIcons accessibilityLabel="Verified developer" name="check-decagram" size={18} color="#0866FF" /> : null}</View>
                  <Text style={s.postTimestamp}>{postRelativeTime(post.created_at)} · 🌐</Text>
                </View>
              </TouchableOpacity>
              {!focusedPostId ? <View style={{flexDirection:"row",alignItems:"center"}}><TouchableOpacity accessibilityRole="button" accessibilityLabel="Hide post" onPress={()=>hidePost(post.id)} style={s.postMore}><MaterialCommunityIcons name="close" size={21} color="#65676B" /></TouchableOpacity><TouchableOpacity accessibilityRole="button" accessibilityLabel="Post options" onPress={()=>openPostOptions(post)} style={s.postMore}><MaterialCommunityIcons name="dots-horizontal" size={25} color="#666666" /></TouchableOpacity></View> : null}
            </View>
            </> : null}
            {activePostMenu===post.id?<View style={s.postMenu}>
              <TouchableOpacity style={s.postMenuRow} onPress={()=>void runPostMenuAction(post,"save")}><MaterialCommunityIcons name="bookmark-outline" size={19} color="#344054"/><Text style={s.postMenuText}>Save post</Text></TouchableOpacity>
              <TouchableOpacity style={s.postMenuRow} onPress={()=>void runPostMenuAction(post,"share")}><MaterialCommunityIcons name="share-variant-outline" size={19} color="#344054"/><Text style={s.postMenuText}>Share post</Text></TouchableOpacity>
              <TouchableOpacity style={s.postMenuRow} onPress={()=>void runPostMenuAction(post,"hide")}><MaterialCommunityIcons name="eye-off-outline" size={19} color="#344054"/><Text style={s.postMenuText}>Hide post</Text></TouchableOpacity>
              <TouchableOpacity style={s.postMenuRow} onPress={()=>void runPostMenuAction(post,"report")}><MaterialCommunityIcons name="flag-outline" size={19} color="#344054"/><Text style={s.postMenuText}>Report post</Text></TouchableOpacity>
              {post.author_id===userId?<><View style={s.postMenuDivider}/><TouchableOpacity style={s.postMenuRow} onPress={()=>void runPostMenuAction(post,"edit")}><MaterialCommunityIcons name="pencil-outline" size={19} color="#344054"/><Text style={s.postMenuText}>Edit post</Text></TouchableOpacity><TouchableOpacity style={s.postMenuRow} onPress={()=>void runPostMenuAction(post,"delete")}><MaterialCommunityIcons name="delete-outline" size={19} color="#B42318"/><Text style={[s.postMenuText,{color:"#B42318"}]}>Delete post</Text></TouchableOpacity></>:null}
            </View>:null}
            {post.body ? <TouchableOpacity activeOpacity={0.9} disabled={!!focusedPostId} onPress={()=>{setFocusedPostId(post.id);setCommentTarget({postId:post.id,parentId:null});}}><Text style={s.postBody}>{post.body}</Text></TouchableOpacity> : null}
            {post.media_url && post.media_type === "image" ? <TouchableOpacity activeOpacity={0.95} disabled={!!focusedPostId} onPress={()=>{setFocusedPostId(post.id);setCommentTarget({postId:post.id,parentId:null});}}><Image source={{uri:post.media_url}} style={[s.postImage,focusedPostId&&s.focusedPostImage]} resizeMode={focusedPostId ? "contain" : "cover"} /></TouchableOpacity> : null}
            {post.media_url && post.media_type === "video" ? <NativeVideoPlayer uri={post.media_url} /> : null}
            {focusedPostId === post.id ? <View style={s.reactionSummary}><Text style={s.reactionSummaryText}>{reactionCounts[post.id] ?? 0} likes · {list.length} comments</Text></View> : null}
            <View style={s.reactionBar}>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel={liked ? "Unlike post" : "Like post"} disabled={busy} onPress={()=>void toggleLike(post.id)} style={s.reactionButton}><MaterialCommunityIcons name="thumb-up-outline" size={19} color={liked?BLUE:"#65676B"} /></TouchableOpacity>
              <TouchableOpacity accessibilityRole="button" onPress={()=>{setFocusedPostId(post.id);setCommentTarget({postId:post.id,parentId:null});}} style={s.reactionButton}><MaterialCommunityIcons name="comment-account-outline" size={20} color="#65676B" /></TouchableOpacity>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Share post" onPress={()=>void sharePost(post)} style={s.reactionButton}><MaterialCommunityIcons name="share-outline" size={19} color="#65676B" /></TouchableOpacity>
            </View>
            {focusedPostId === post.id ? <View style={s.focusedCommentsArea}>
              {list.filter(comment => !comment.parent_comment_id || !list.some(parent => parent.id === comment.parent_comment_id)).map(comment => renderCommentThread(comment, list))}
              {!list.length ? <View style={s.focusedCommentsEmpty}><Text style={s.focusedCommentsEmptyText}>No comments yet. Be the first to comment.</Text></View> : null}
            </View> : null}
            {!focusedPostId && commentTarget?.postId === post.id               ? <>
                {commentTarget.parentId ? <View style={s.commentReplyingStrip}>
                  <Text style={s.commentReplyingText}>Replying to {name(comments.find(item => item.id === commentTarget.parentId)?.author_id ?? "")}</Text>
                  <TouchableOpacity accessibilityRole="button" accessibilityLabel="Cancel reply" onPress={() => setCommentTarget({postId:post.id,parentId:null})} style={s.commentReplyingDismiss}><MaterialCommunityIcons name="close" size={15} color="#65676B"/></TouchableOpacity>
                </View> : null}
                <View style={s.commentComposer} {...commentComposerPanResponder.panHandlers}>
                  <TouchableOpacity accessibilityRole="button" accessibilityLabel={commentVoiceMode ? (isRecordingComment ? "Stop voice recording" : "Start voice comment recording") : "Attach picture to comment"} disabled={busy} onPress={() => commentVoiceMode ? void recordCommentVoice() : void chooseCommentImage()} style={s.commentAttachButton}>
                  <MaterialCommunityIcons name={commentVoiceMode ? (isRecordingComment ? "microphone" : "microphone-outline") : "image-plus-outline"} size={21} color={isRecordingComment ? "#D93025" : commentImage || commentAudio ? BLUE : "#65676B"}/>
                </TouchableOpacity>
                <Animated.View {...commentComposerPanResponder.panHandlers} style={[s.commentComposerPill,{transform:[{translateX:commentComposerShift}]}]}>
                  <TextInput value={commentDraft} onChangeText={setCommentDraft} maxLength={1000} placeholder={commentTarget.parentId?"Write a reply…":"Write a comment…"} placeholderTextColor="#65676B" style={s.commentComposerInput} multiline returnKeyType="send" onSubmitEditing={()=>{if(!isRecordingComment&&(commentDraft.trim()||commentAudio||commentImage))void submitComment();}}/>
                </Animated.View>
                <TouchableOpacity accessibilityRole="button" accessibilityLabel="Send comment" disabled={busy || isRecordingComment || !(commentDraft.trim()||commentAudio||commentImage)} onPress={()=>void submitComment()} style={[s.commentSendButton,(commentDraft.trim()||commentAudio||commentImage)?s.commentSendReady:null]}>
                  <MaterialCommunityIcons name="send" size={19} color={(commentDraft.trim()||commentAudio||commentImage)?"#FFFFFF":BLUE}/>
                </TouchableOpacity>
                  {commentAudio ? <TouchableOpacity accessibilityRole="button" accessibilityLabel="Remove attached audio" onPress={()=>setCommentAudio(null)} style={s.commentAudioRemove}><MaterialCommunityIcons name="close-circle" size={17} color="#667085"/></TouchableOpacity> : null}
                {commentImage ? <View style={s.commentImagePreview}><Image source={{uri:commentImage.uri}} style={s.commentImagePreviewImage}/><TouchableOpacity accessibilityRole="button" accessibilityLabel="Remove attached picture" onPress={()=>setCommentImage(null)} style={s.commentImageRemove}><MaterialCommunityIcons name="close-circle" size={18} color="#667085"/></TouchableOpacity></View> : null}
                </View>
              </> : null}
          </View>;
        })}
        {!posts.length ? <Text style={s.copy}>No posts yet. Start the conversation.</Text> : null}
        {!focusedPostId && posts.length > 0 ? <EndPostSkeleton /> : null}
      </> : null}
      {section === "Friends" && !profilePage ? <View style={s.friendsContent}>
        <Text style={s.section}>Friends on MAS</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.friendFilters}>
          {(["Suggestions","Requests","All Friends"] as const).map(filter => <TouchableOpacity key={filter} accessibilityRole="button" accessibilityState={{selected:friendFilter===filter}} onPress={() => setFriendFilter(filter)} style={[s.friendFilterPill,friendFilter===filter&&s.friendFilterPillActive]}><Text style={[s.friendFilterText,friendFilter===filter&&s.friendFilterTextActive]}>{filter}</Text></TouchableOpacity>)}
        </ScrollView>
        {friendsForSelectedFilter.map(person => {
          const relation = connections.find(c => (c.requester_id===person.id&&c.recipient_id===userId)||(c.recipient_id===person.id&&c.requester_id===userId));
          return <View key={person.id} style={s.person}>
            <View style={s.personMain}>
              {profileAvatarUrls[person.id] ? <Image source={{uri:profileAvatarUrls[person.id]}} style={s.friendAvatar} /> : <View style={s.friendAvatarFallback}><Text style={s.friendAvatarText}>{name(person.id).slice(0,1).toUpperCase()}</Text></View>}
              <TouchableOpacity style={s.personDetails} onPress={() => setProfilePage(person.id)}>
                <View style={s.friendNameRow}><Text numberOfLines={1} ellipsizeMode="tail" style={[s.authorName,s.friendName]}>{name(person.id)}</Text>{person.kyc_status === "approved" ? <MaterialCommunityIcons accessibilityLabel="Verified developer" name="check-decagram" size={18} color="#0866FF" /> : null}</View>
                <Text numberOfLines={1} ellipsizeMode="tail" style={s.muted}>{person.bio || "MAS member"}</Text>
              </TouchableOpacity>
            </View>
            <View style={s.personActions}>
              {acceptedIds.has(person.id) ? <TouchableOpacity accessibilityRole="button" onPress={() => void openConversation(person.id)} style={s.friendMessageButton}><Text style={s.friendMessageButtonText}>Message</Text></TouchableOpacity> :
                relation?.status === "pending" && relation.recipient_id === userId ? <View style={s.row}><Action title="Accept" onPress={() => void respondConnection(relation,"accepted")} /><TouchableOpacity accessibilityRole="button" disabled={busy} onPress={() => void respondConnection(relation,"declined")} style={s.friendRequestedButton}><Text style={s.friendRequestedButtonText}>Decline</Text></TouchableOpacity></View> :
                relation?.status === "pending" ? <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={() => void cancelConnection(relation)} style={s.friendRequestedButton}><Text style={s.friendRequestedButtonText}>{friendFilter === "Requests" ? "Cancel" : "Requested"}</Text></TouchableOpacity> : <FriendAction onPress={() => void sendConnection(person.id)} />}
            </View>
          </View>;
        })}
        {!friendsForSelectedFilter.length ? <View style={s.friendsEmpty}><MaterialCommunityIcons name="account-multiple-outline" size={30} color="#98A2B3"/><Text style={s.friendsEmptyTitle}>No people to show</Text><Text style={s.friendsEmptyCopy}>People you connect with will appear here.</Text></View> : null}
      </View> : null}
      {section === "Search" && !profilePage ? <View style={s.searchScreen}>
        <View style={s.searchTopBar}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Back to Social" onPress={() => { setSection("Feed"); setSearchTerm(""); }} style={s.searchBack}><MaterialCommunityIcons name="arrow-left" size={24} color="#1C1E21" /></TouchableOpacity>
          <View style={s.searchField}>
            <MaterialCommunityIcons name="magnify" size={19} color="#65676B" />
            <TextInput value={searchTerm} onChangeText={setSearchTerm} onSubmitEditing={() => { if (searchTerm.trim()) recordRecentSearch({kind:"query",label:searchTerm.trim(),value:searchTerm.trim()}); }} placeholder="Search..." accessibilityLabel="Search Social" returnKeyType="search" style={s.searchInput} autoCapitalize="none" autoCorrect={false} />
            {searchTerm ? <TouchableOpacity accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => setSearchTerm("")} style={s.searchClear}><MaterialCommunityIcons name="close" size={19} color="#65676B" /></TouchableOpacity> : null}
          </View>
        </View>
        {!normalizedSearch ? <View style={s.searchDiscovery}>
          {recentSearches.length ? <><View style={s.searchSectionHeading}><Text style={s.searchSectionTitle}>Recent</Text><TouchableOpacity accessibilityRole="button" onPress={() => { if (recentSearches.length) setShowAllRecent(value=>!value); }}><Text style={s.searchSeeAllText}>{showAllRecent ? "Show less" : "See all"}</Text></TouchableOpacity></View>
          {recentSearches.length ? (showAllRecent ? recentSearches : recentSearches.slice(0,6)).map(item => <View key={item.id} style={s.recentSearchRow}>
            <TouchableOpacity accessibilityRole="button" onPress={() => { setSearchTerm(item.kind === "query" ? item.value : item.label); recordRecentSearch({kind:item.kind,label:item.label,value:item.value,subtitle:item.subtitle}); }} style={s.recentSearchMain}>
              {item.kind === "query" ? <View style={s.recentSearchClock}><MaterialCommunityIcons name="clock-outline" size={21} color="#65676B" /></View> : <View style={s.recentSearchAvatar}><Text style={s.recentSearchAvatarText}>{item.label.slice(0,1).toUpperCase()}</Text></View>}
              <View style={s.recentSearchText}><Text numberOfLines={1} style={s.recentSearchLabel}>{item.label}</Text>{item.subtitle ? <Text numberOfLines={1} style={s.recentSearchSubtitle}>{item.subtitle}</Text> : null}</View>
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Remove ${item.label} from recent searches`} onPress={() => Alert.alert("Recent search","Remove this item from your search history?",[{text:"Cancel",style:"cancel"},{text:"Remove",style:"destructive",onPress:()=>void persistRecentSearches(recentSearches.filter(entry=>entry.id!==item.id))}])} style={s.recentSearchRemove}><MaterialCommunityIcons name="dots-horizontal" size={20} color="#65676B" /></TouchableOpacity>
          </View>) : null}</> : null}
          {recentSearches.length && visibleSearchAds.length ? <View style={s.searchDivider} /> : null}
          {visibleSearchAds.length ? <><View style={s.searchSectionHeading}><Text style={s.searchSectionTitle}>Ads</Text><Text style={s.searchAdsMeta}>Sponsored</Text></View>
          {visibleSearchAds.length ? <>
            <ScrollView ref={searchAdScroll} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.searchAdsTrack} onMomentumScrollEnd={event => setSearchAdIndex(Math.max(0,Math.round(event.nativeEvent.contentOffset.x/searchAdCardWidth)))}>
              {visibleSearchAds.map(ad => <View key={ad.id} style={[s.searchAdCard,{width:searchAdCardWidth}]}>
                {ad.image_url ? <Image source={{uri:ad.image_url}} style={s.searchAdImage} resizeMode="cover" /> : <View style={s.searchAdImageFallback}><MaterialCommunityIcons name="bullhorn-outline" size={34} color={BLUE} /></View>}
                <View style={s.searchAdCopy}><Text style={s.searchAdBadge}>SPONSORED</Text><Text style={s.searchAdHeadline} numberOfLines={2}>{ad.headline}</Text>{ad.body ? <Text style={s.searchAdBody} numberOfLines={2}>{ad.body}</Text> : null}
                  <View style={s.searchAdButtons}><TouchableOpacity accessibilityRole="button" onPress={() => { try { const url=new URL(ad.destination_url); if(url.protocol!=="https:"&&url.protocol!=="http:") throw new Error(); void Linking.openURL(url.toString()); } catch { setError("This sponsored link is invalid."); } }} style={s.searchAdPrimary}><Text style={s.searchAdPrimaryText}>Learn more</Text></TouchableOpacity><TouchableOpacity accessibilityRole="button" onPress={() => setHiddenSearchAdIds(current=>new Set([...current,ad.id]))} style={s.searchAdHide}><Text style={s.searchAdHideText}>Hide</Text></TouchableOpacity></View>
                </View>
              </View>)}
            </ScrollView>
            <TouchableOpacity accessibilityRole="button" onPress={() => setShowAllSearchAds(value=>!value)} style={s.searchAdsSeeAll}><Text style={s.searchAdsSeeAllText}>{showAllSearchAds ? "Show fewer ads" : "See all"}</Text></TouchableOpacity>
          </> : null}</> : null}
          {visibleSearchAds.length && recommendedApps.length ? <View style={s.searchDivider} /> : null}
          {recommendedApps.length ? <><View style={s.searchSectionHeading}><Text style={s.searchSectionTitle}>Recommended apps</Text></View>
          {recommendedApps.length ? recommendedApps.map(listing => <View key={listing.id} style={s.recommendedAppRow}>
            <TouchableOpacity accessibilityRole="button" onPress={() => { recordRecentSearch({kind:"app",label:listing.name,value:listing.slug,subtitle:listing.kind||"MAS App"}); void openListing(listing.slug); }} style={s.recommendedAppMain}>
              <View style={s.recommendedAppIcon}>{listing.icon_display_url ? <Image source={{uri:listing.icon_display_url}} resizeMode="cover" style={s.recommendedAppImage} /> : <Text style={s.searchListingFallback}>{listing.name.slice(0,2).toUpperCase()}</Text>}</View>
              <View style={s.recommendedAppText}><Text numberOfLines={1} style={s.recommendedAppName}>{listing.name}</Text><Text numberOfLines={1} style={s.recommendedAppMeta}>{listing.kind === "app" ? "MAS App" : listing.kind || "MAS App"}</Text></View>
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Open ${listing.name} options`} onPress={() => Alert.alert(listing.name,"Open this app from its listing.",[{text:"Cancel",style:"cancel"},{text:"View app",onPress:()=>{recordRecentSearch({kind:"app",label:listing.name,value:listing.slug,subtitle:"MAS App"});openListing(listing.slug);}}])} style={s.recommendedAppMore}><MaterialCommunityIcons name="dots-horizontal" size={22} color="#65676B" /></TouchableOpacity>
          </View>) : null}</> : null}
        </View> : <View style={s.searchResults}>
          {searchedPeople.length ? <><Text style={s.searchGroup}>People ({searchedPeople.length})</Text>{searchedPeople.map(person => <TouchableOpacity key={person.id} onPress={() => { recordRecentSearch({kind:"person",label:name(person.id),value:person.id,subtitle:"MAS member"}); setProfilePage(person.id); }} style={s.searchResult}><Text style={s.authorName}>{name(person.id)}</Text><Text style={s.muted}>{person.bio || (person.id === userId ? "Your profile" : "MAS member")}</Text></TouchableOpacity>)}</> : null}
          {searchedApps.length ? <><Text style={s.searchGroup}>Apps ({searchedApps.length})</Text>{searchedApps.map(listing => <View key={listing.id} style={[s.searchResult,s.searchListingResult]}><TouchableOpacity accessibilityRole="button" onPress={() => { recordRecentSearch({kind:"app",label:listing.name,value:listing.slug,subtitle:"MAS App"}); void openListing(listing.slug); }} style={s.searchListingMain}><View style={s.searchListingIcon}>{listing.icon_display_url ? <Image source={{uri:listing.icon_display_url}} resizeMode="cover" style={s.searchListingImage} /> : <Text style={s.searchListingFallback}>{listing.name.slice(0,2).toUpperCase()}</Text>}</View><View style={s.searchListingText}><Text numberOfLines={1} style={s.authorName}>{listing.name}</Text><Text numberOfLines={2} style={s.muted}>{listing.tagline || "MAS App"}</Text></View></TouchableOpacity><TouchableOpacity accessibilityRole="button" accessibilityLabel={`Install ${listing.name}`} disabled={!!searchInstallId} onPress={() => void installSearchListing(listing)} style={[s.searchInstallButton,!!searchInstallId && s.searchInstallButtonBusy]}><Text style={s.searchInstallButtonText}>{searchInstallId === listing.id ? "Wait…" : "Install"}</Text></TouchableOpacity></View>)}</> : null}
          {searchedOtherListings.length ? <><Text style={s.searchGroup}>Listings ({searchedOtherListings.length})</Text>{searchedOtherListings.map(listing => <TouchableOpacity key={listing.id} accessibilityRole="button" onPress={() => { recordRecentSearch({kind:"app",label:listing.name,value:listing.slug,subtitle:"MAS listing"}); void openListing(listing.slug); }} style={[s.searchResult,s.searchListingResult]}><View style={s.searchListingIcon}>{listing.icon_display_url ? <Image source={{uri:listing.icon_display_url}} resizeMode="cover" style={s.searchListingImage} /> : <Text style={s.searchListingFallback}>{listing.name.slice(0,2).toUpperCase()}</Text>}</View><View style={s.searchListingText}><Text numberOfLines={1} style={s.authorName}>{listing.name}</Text><Text numberOfLines={2} style={s.muted}>{listing.tagline || listing.kind || "Published MAS listing"}</Text></View></TouchableOpacity>)}</> : null}
          {searchedPosts.length ? <><Text style={s.searchGroup}>Posts ({searchedPosts.length})</Text>{searchedPosts.map(post => <TouchableOpacity key={post.id} activeOpacity={0.85} onPress={() => {recordRecentSearch({kind:"query",label:post.body.slice(0,60),value:post.body.slice(0,60)});setSection("Feed");setFocusedPostId(post.id);setCommentTarget({postId:post.id,parentId:null});}} style={s.searchResult}><Text style={s.authorName}>{name(post.author_id)}</Text><Text style={s.muted}>{new Date(post.created_at).toLocaleString()}</Text><Text style={s.copy}>{post.body}</Text></TouchableOpacity>)}</> : null}
          {searchedProjects.length ? <><Text style={s.searchGroup}>Developer projects ({searchedProjects.length})</Text>{searchedProjects.map(project => <TouchableOpacity key={project.id} accessibilityRole="button" onPress={() => void openProject(project.url)} style={s.searchResult}><Text style={s.authorName}>{project.title}</Text><Text style={s.muted}>{name(project.developer_id)} · {project.project_type}</Text>{project.description ? <Text style={s.copy}>{project.description}</Text> : null}</TouchableOpacity>)}</> : null}
          {!searchedPeople.length && !searchedPosts.length && !searchedListings.length && !searchedProjects.length ? <Text style={s.copy}>No Social results found for “{searchTerm.trim()}”.</Text> : null}
        </View>}
      </View> : null}


      {section === "Collabo" && !profilePage ? <View style={s.discoveryPage}>
        <View style={s.discoveryTopBar}><TouchableOpacity onPress={()=>setSection("Feed")} style={s.discoveryBack}><MaterialCommunityIcons name="arrow-left" size={23} color="#1C1E21"/><Text style={s.discoveryBackText}>Back to Social</Text></TouchableOpacity><Text style={s.discoveryTopTitle}>Collabo</Text><View style={s.discoveryHeaderSpacer}/></View>
        <View style={s.discoveryBanner}>
          <View style={s.discoveryBannerIcon}><MaterialCommunityIcons name="handshake-outline" size={24} color={BLUE}/></View>
          <Text style={s.discoveryBannerTitle}>Build something together</Text>
          <Text style={s.discoveryBannerCopy}>Find collaborators for your next app, design, content or marketing project. Post what you need and connect directly with creators.</Text>
          <TouchableOpacity accessibilityRole="button" onPress={()=>setCollabModalOpen(true)} style={s.discoveryPrimary}><MaterialCommunityIcons name="plus" size={18} color="#FFFFFF"/><Text style={s.discoveryPrimaryText}>Post Collab</Text></TouchableOpacity>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.discoveryFilters}>{collaboFilters.map(filter=><TouchableOpacity key={filter} onPress={()=>setCollaboFilter(filter)} style={[s.discoveryFilter,collaboFilter===filter&&s.discoveryFilterActive]}><Text style={[s.discoveryFilterText,collaboFilter===filter&&s.discoveryFilterTextActive]}>{filter}</Text></TouchableOpacity>)}</ScrollView>
        <Text style={s.discoverySectionTitle}>Open collaboration requests</Text>
        {filteredCollabs.length ? filteredCollabs.map(item=><View key={item.id} style={s.discoveryCard}>
          <View style={s.discoveryPersonRow}>
            <TouchableOpacity onPress={()=>setProfilePage(item.creator_id)} style={s.discoveryPersonMain}>
              {profileAvatarUrls[item.creator_id]?<Image source={{uri:profileAvatarUrls[item.creator_id]}} style={s.discoveryAvatar}/>:<View style={s.discoveryAvatarFallback}><Text style={s.discoveryAvatarInitial}>{name(item.creator_id).slice(0,1).toUpperCase()}</Text></View>}
              <View style={s.discoveryPersonText}><Text style={s.discoveryPersonName}>{name(item.creator_id)}</Text><Text style={s.discoveryMeta}>{profiles[item.creator_id]?.developer_name||"MAS creator"} · {new Date(item.created_at).toLocaleDateString()}</Text></View>
            </TouchableOpacity>
            <View style={s.discoveryRolePill}><Text style={s.discoveryRoleText}>{item.status==="open"?"Open":"Closed"}</Text></View>
          </View>
          <Text style={s.discoveryCardTitle}>{item.title}</Text>
          <View style={s.discoveryPills}><View style={s.discoveryTag}><Text style={s.discoveryTagText}>{item.category}</Text></View>{item.skills_needed.map((skill,index)=><View key={index} style={s.discoveryTag}><Text style={s.discoveryTagText}>{skill}</Text></View>)}</View>
          <Text style={s.discoveryCardBody}>{item.description}</Text>
          {item.status==="open" ? <View style={s.discoveryCardActions}>
            {item.creator_id!==userId?<TouchableOpacity accessibilityRole="button" disabled={busy} onPress={()=>void toggleCollabInterest(item)} style={[s.discoveryAction,s.discoveryActionHalf]}><MaterialCommunityIcons name={collabInterests.includes(item.id)?"check-circle":"handshake-outline"} size={16} color="#FFFFFF"/><Text style={s.discoveryActionText}>{collabInterests.includes(item.id)?"Interested":"Interested"}</Text></TouchableOpacity>:null}
            {item.creator_id!==userId?<TouchableOpacity accessibilityRole="button" onPress={()=>void openConversation(item.creator_id)} style={[s.discoveryAction,s.discoveryActionHalf]}><MaterialCommunityIcons name="message-outline" size={16} color="#FFFFFF"/><Text style={s.discoveryActionText}>Message</Text></TouchableOpacity>:<TouchableOpacity accessibilityRole="button" disabled={busy} onPress={()=>void closeCollab(item)} style={[s.discoveryAction,s.discoveryCloseAction]}><Text style={s.discoveryActionText}>Close request</Text></TouchableOpacity>}
          </View>:null}
        </View>) : <View style={s.discoveryEmpty}><MaterialCommunityIcons name="account-group-outline" size={34} color="#98A2B3"/><Text style={s.discoveryEmptyTitle}>No collaboration requests here yet</Text><Text style={s.discoveryEmptyCopy}>Create a request to find people with the skills your project needs.</Text><TouchableOpacity onPress={()=>setCollabModalOpen(true)}><Text style={s.discoveryEmptyLink}>Post the first collaboration</Text></TouchableOpacity></View>}
      </View> : null}

      {section === "Grants" && !profilePage ? <View style={s.discoveryPage}>
        <View style={s.discoveryTopBar}><TouchableOpacity onPress={()=>setSection("Feed")} style={s.discoveryBack}><MaterialCommunityIcons name="arrow-left" size={23} color="#1C1E21"/><Text style={s.discoveryBackText}>Back to Social</Text></TouchableOpacity><Text style={s.discoveryTopTitle}>Grants</Text><View style={s.discoveryHeaderSpacer}/></View>
        <View style={s.discoveryBanner}>
          <View style={s.discoveryBannerIcon}><MaterialCommunityIcons name="certificate-outline" size={24} color={BLUE}/></View>
          <Text style={s.discoveryBannerTitle}>Grant opportunities</Text>
          <Text style={s.discoveryBannerCopy}>Grant listings & applications. MAS connects creators and startups with grant opportunities; MAS does not hold or disburse grant funds directly.</Text>
          <TouchableOpacity accessibilityRole="button" onPress={()=>setGrantModalOpen(true)} style={s.discoveryPrimary}><MaterialCommunityIcons name="plus" size={18} color="#FFFFFF"/><Text style={s.discoveryPrimaryText}>Post Grant</Text></TouchableOpacity>
          <Text style={s.discoveryBannerFoot}>New listings are reviewed before they become public. Always verify eligibility and deadlines with the sponsor.</Text>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.discoveryFilters}>{grantFilters.map(filter=><TouchableOpacity key={filter} onPress={()=>setGrantFilter(filter)} style={[s.discoveryFilter,grantFilter===filter&&s.discoveryFilterActive]}><Text style={[s.discoveryFilterText,grantFilter===filter&&s.discoveryFilterTextActive]}>{filter}</Text></TouchableOpacity>)}</ScrollView>
        <Text style={s.discoverySectionTitle}>Grant opportunities</Text>
        {filteredGrants.length ? filteredGrants.map(item=><View key={item.id} style={s.discoveryCard}>
          <View style={s.discoveryGrantHead}><View style={s.discoveryGrantIcon}><MaterialCommunityIcons name="certificate-outline" size={22} color={BLUE}/></View><View style={s.discoveryPersonText}><Text style={s.discoveryCardTitle}>{item.title}</Text><Text style={s.discoveryMeta}>{item.sponsor}</Text></View><View style={[s.discoverySoonPill,item.status==="active"?s.discoveryActivePill:null]}><Text style={s.discoverySoonText}>{item.status==="pending"?"Pending review":item.status==="closed"?"Closed":"Active"}</Text></View></View>
          <View style={s.discoveryPills}><View style={s.discoveryTag}><Text style={s.discoveryTagText}>{item.category}</Text></View><View style={s.discoveryTag}><Text style={s.discoveryTagText}>{money(item.amount,item.currency)}</Text></View></View>
          <Text style={s.discoveryCardBody}>{item.description}</Text>
          <Text style={s.discoveryGrantEligibility}>Eligibility: {item.eligibility}</Text>
          <View style={s.discoveryGrantFooter}><Text style={s.discoveryMeta}>Deadline: {item.deadline?new Date(item.deadline+"T00:00:00").toLocaleDateString():"Not specified"}</Text><View style={s.discoveryGrantActions}>{isSocialAdmin&&item.status==="pending"?<TouchableOpacity accessibilityRole="button" disabled={busy} onPress={()=>void publishGrant(item)} style={s.discoveryDetailsButton}><Text style={s.discoveryDetailsText}>Publish</Text></TouchableOpacity>:null}<TouchableOpacity accessibilityRole="button" disabled={item.status!=="active"&&item.creator_id!==userId&&!isSocialAdmin} onPress={()=>setSelectedGrant(item)} style={s.discoveryDetailsButton}><Text style={s.discoveryDetailsText}>{item.status==="pending"?"View submission":"View details"}</Text><MaterialCommunityIcons name="chevron-right" size={17} color={BLUE}/></TouchableOpacity></View></View>
        </View>) : <View style={s.discoveryEmpty}><MaterialCommunityIcons name="certificate-outline" size={34} color="#98A2B3"/><Text style={s.discoveryEmptyTitle}>No grants in this category</Text><Text style={s.discoveryEmptyCopy}>Approved opportunities will appear here. You can also submit a listing for review.</Text><TouchableOpacity onPress={()=>setGrantModalOpen(true)}><Text style={s.discoveryEmptyLink}>Submit a grant listing</Text></TouchableOpacity></View>}
      </View> : null}

      {section === "Crowdfund" && !profilePage ? <View style={s.discoveryPage}>
        <View style={s.discoveryTopBar}><TouchableOpacity onPress={()=>setSection("Feed")} style={s.discoveryBack}><MaterialCommunityIcons name="arrow-left" size={23} color="#1C1E21"/><Text style={s.discoveryBackText}>Back to Social</Text></TouchableOpacity><Text style={s.discoveryTopTitle}>Crowdfund</Text><View style={s.discoveryHeaderSpacer}/></View>
        <View style={s.discoveryBanner}>
          <View style={s.discoveryBannerIcon}><MaterialCommunityIcons name="heart-circle-outline" size={24} color={BLUE}/></View>
          <Text style={s.discoveryBannerTitle}>Back community projects</Text>
          <Text style={s.discoveryBannerCopy}>Community crowdfunding & pledge tracking. In-app checkout is not processed here; backers can pledge interest and connect directly with project creators.</Text>
          <TouchableOpacity accessibilityRole="button" onPress={()=>setCampaignModalOpen(true)} style={s.discoveryPrimary}><MaterialCommunityIcons name="plus" size={18} color="#FFFFFF"/><Text style={s.discoveryPrimaryText}>Start Campaign</Text></TouchableOpacity>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.discoveryFilters}>{crowdfundFilters.map(filter=><TouchableOpacity key={filter} onPress={()=>setCrowdfundFilter(filter)} style={[s.discoveryFilter,crowdfundFilter===filter&&s.discoveryFilterActive]}><Text style={[s.discoveryFilterText,crowdfundFilter===filter&&s.discoveryFilterTextActive]}>{filter}</Text></TouchableOpacity>)}</ScrollView>
        <Text style={s.discoverySectionTitle}>Active community campaigns</Text>
        {filteredCampaigns.length ? filteredCampaigns.map(item=><View key={item.id} style={s.discoveryCard}>
          {item.cover_image_url?<Image source={{uri:item.cover_image_url}} style={s.discoveryCover} resizeMode="cover"/>:<View style={s.discoveryCoverFallback}><MaterialCommunityIcons name="image-outline" size={34} color="#7A91AD"/></View>}
          <Text style={s.discoveryCardTitle}>{item.title}</Text>
          <View style={s.discoveryPersonRow}><TouchableOpacity onPress={()=>setProfilePage(item.creator_id)} style={s.discoveryPersonMain}>{profileAvatarUrls[item.creator_id]?<Image source={{uri:profileAvatarUrls[item.creator_id]}} style={s.discoverySmallAvatar}/>:<View style={s.discoverySmallAvatarFallback}><Text style={s.discoveryAvatarInitial}>{name(item.creator_id).slice(0,1).toUpperCase()}</Text></View>}<View style={s.discoveryPersonText}><Text style={s.discoveryPersonName}>{name(item.creator_id)}</Text><Text style={s.discoveryMeta}>{profiles[item.creator_id]?.developer_name||"Project creator"}</Text></View></TouchableOpacity><View style={s.discoveryRolePill}><Text style={s.discoveryRoleText}>{item.category}</Text></View></View>
          <Text style={s.discoveryGoal}>Goal: MK {Number(item.goal_mwk).toLocaleString()}</Text>
          <Text style={s.discoveryMeta}>Community interest · {item.supporter_count} supporter{item.supporter_count===1?"":"s"} (100 supporters fills this activity bar; it is not funding progress)</Text>
          <View style={s.discoveryProgressTrack}><View style={[s.discoveryProgressFill,{width:(Math.min(100,item.supporter_count)+"%") as any}]}/></View>
          <Text style={s.discoveryCardBody}>{item.story}</Text>
          {item.status==="active"?<View style={s.discoveryCardActions}>
            {item.creator_id!==userId?<TouchableOpacity accessibilityRole="button" disabled={busy} onPress={()=>void toggleCampaignBacking(item)} style={[s.discoveryAction,s.discoveryActionHalf]}><MaterialCommunityIcons name={campaignBackings.includes(item.id)?"check-circle":"heart-outline"} size={16} color="#FFFFFF"/><Text style={s.discoveryActionText}>{campaignBackings.includes(item.id)?"Pledge interest added":"Back / Pledge Interest"}</Text></TouchableOpacity>:<TouchableOpacity accessibilityRole="button" disabled={busy} onPress={()=>void closeCampaign(item)} style={[s.discoveryAction,s.discoveryCloseAction]}><Text style={s.discoveryActionText}>Close campaign</Text></TouchableOpacity>}
            {item.creator_id!==userId?<TouchableOpacity accessibilityRole="button" onPress={()=>void openConversation(item.creator_id)} style={[s.discoveryAction,s.discoveryActionHalf]}><MaterialCommunityIcons name="message-outline" size={16} color="#FFFFFF"/><Text style={s.discoveryActionText}>Message Creator</Text></TouchableOpacity>:null}
          </View>:<Text style={s.discoveryMeta}>This campaign is closed to new pledge interest.</Text>}
        </View>) : <View style={s.discoveryEmpty}><MaterialCommunityIcons name="heart-circle-outline" size={34} color="#98A2B3"/><Text style={s.discoveryEmptyTitle}>No campaigns in this category</Text><Text style={s.discoveryEmptyCopy}>Start a campaign to introduce your project and collect non-financial pledge interest.</Text><TouchableOpacity onPress={()=>setCampaignModalOpen(true)}><Text style={s.discoveryEmptyLink}>Start the first campaign</Text></TouchableOpacity></View>}
      </View> : null}
      {section === "Find Investors" && !profilePage ? <View style={s.investorContent}>
        <Text style={s.investorPageTitle}>Find Investors</Text>
        <View style={s.investorNotice}>
          <MaterialCommunityIcons name="information-outline" size={18} color="#3567A8"/>
          <Text style={s.investorNoticeText}>Founder and investor introductions. Listings are introductions, not verified investments or financial advice. MAS does not process investments here.</Text>
        </View>
        <View style={s.investorTabs}>
          {(["Opportunities","Investors","My Profile"] as const).map(tab=><TouchableOpacity key={tab} accessibilityRole="tab" accessibilityState={{selected:investorTab===tab}} onPress={()=>setInvestorTab(tab)} style={[s.investorTab,investorTab===tab&&s.investorTabActive]}><Text style={[s.investorTabText,investorTab===tab&&s.investorTabTextActive]}>{tab}</Text></TouchableOpacity>)}
        </View>
        {investorTab==="Opportunities" ? <>
          <TouchableOpacity accessibilityRole="button" onPress={()=>setPublishOpportunityOpen(true)} style={s.investorPublishButton}>
            <MaterialCommunityIcons name="plus" size={19} color="#FFFFFF"/><Text style={s.investorPublishButtonText}>Publish opportunity</Text>
          </TouchableOpacity>
          <Text style={s.investorSectionTitle}>Open startup opportunities</Text>
          {opportunities.filter(o=>o.status==="open"||(o.founder_id===userId&&o.status==="paused")).length ? opportunities.filter(o=>o.status==="open"||(o.founder_id===userId&&o.status==="paused")).map(item=>{
            const owner=item.founder_id===userId;
            const avatar=profiles[item.founder_id]?.avatar_url||profileAvatarUrls[item.founder_id];
            return <View key={item.id} style={s.investorOpportunityCard}>
              <View style={s.investorCardTop}>
                <TouchableOpacity accessibilityRole="button" onPress={()=>setProfilePage(item.founder_id)} style={s.investorIdentity}>
                  {avatar?<Image source={{uri:avatar}} style={s.investorAvatar}/>:<View style={s.investorAvatarFallback}><Text style={s.investorAvatarInitial}>{name(item.founder_id).slice(0,1).toUpperCase()}</Text></View>}
                  <View style={s.investorIdentityText}><Text style={s.investorFounderName}>{name(item.founder_id)}</Text><Text style={s.investorPostedMeta}>{new Date(item.created_at).toLocaleDateString()}</Text></View>
                </TouchableOpacity>
                <View style={[s.investorStatusBadge,item.status==="paused"&&s.investorPausedBadge]}><Text style={[s.investorStatusText,item.status==="paused"&&s.investorPausedText]}>{item.status==="paused"?"Paused":"Open"}</Text></View>
              </View>
              <Text style={s.investorOpportunityTitle}>{item.title}</Text>
              <View style={s.investorPills}><View style={s.investorCategoryPill}><Text style={s.investorCategoryText}>{item.industry}</Text></View><View style={s.investorStagePill}><Text style={s.investorStageText}>{item.stage.replaceAll("_"," ")}</Text></View></View>
              <Text style={s.investorOpportunityDescription}>{item.description}</Text>
              {item.funding_goal!==null?<View style={s.investorTargetBox}><Text style={s.investorTargetLabel}>Funding target</Text><Text style={s.investorTargetValue}>{item.currency} {Number(item.funding_goal).toLocaleString()}</Text></View>:null}
              {item.use_of_funds?<Text style={s.investorUseOfFunds}>Use of funds: {item.use_of_funds}</Text>:null}
              <View style={s.investorCardActions}>{owner?<><TouchableOpacity accessibilityRole="button" disabled={busy} onPress={()=>void updateOpportunity(item,item.status==="open"?"paused":"open")} style={s.investorSecondaryAction}><Text style={s.investorSecondaryActionText}>{item.status==="open"?"Pause":"Reopen"}</Text></TouchableOpacity><TouchableOpacity accessibilityRole="button" disabled={busy} onPress={()=>void updateOpportunity(item,"closed")} style={s.investorCloseAction}><Text style={s.investorCloseActionText}>Close</Text></TouchableOpacity></>:acceptedIds.has(item.founder_id)?<TouchableOpacity accessibilityRole="button" onPress={()=>void openConversation(item.founder_id)} style={s.investorConnectAction}><Text style={s.investorConnectActionText}>Message founder</Text></TouchableOpacity>:<TouchableOpacity accessibilityRole="button" disabled={busy} onPress={()=>void sendConnection(item.founder_id)} style={s.investorConnectAction}><Text style={s.investorConnectActionText}>Connect with founder</Text></TouchableOpacity>}</View>
            </View>;
          }):<View style={s.investorEmptyCard}><MaterialCommunityIcons name="briefcase-search-outline" size={30} color="#98A2B3"/><Text style={s.investorEmptyTitle}>No open opportunities yet</Text><Text style={s.investorEmptyText}>Be the first to share a startup opportunity with the MAS community.</Text><TouchableOpacity onPress={()=>setPublishOpportunityOpen(true)} style={s.investorEmptyLink}><Text style={s.investorEmptyLinkText}>Publish an opportunity</Text></TouchableOpacity></View>}
        </> : null}
        {investorTab==="Investors" ? <>
          <Text style={s.investorSectionTitle}>Investor directory</Text>
          {investorDirectory.filter(p=>p.user_id!==userId&&(p.role==="investor"||p.role==="both")).length ? investorDirectory.filter(p=>p.user_id!==userId&&(p.role==="investor"||p.role==="both")).map(p=>{
            const avatar=profiles[p.user_id]?.avatar_url||profileAvatarUrls[p.user_id];
            return <View key={p.user_id} style={s.investorDirectoryCard}>
              <TouchableOpacity accessibilityRole="button" onPress={()=>setProfilePage(p.user_id)} style={s.investorDirectoryIdentity}>
                {avatar?<Image source={{uri:avatar}} style={s.investorDirectoryAvatar}/>:<View style={s.investorDirectoryAvatarFallback}><Text style={s.investorAvatarInitial}>{name(p.user_id).slice(0,1).toUpperCase()}</Text></View>}
                <View style={s.investorIdentityText}><Text style={s.investorDirectoryName}>{p.organization_name||name(p.user_id)}</Text><Text style={s.investorDirectoryHeadline}>{p.headline||"Investor"}</Text><Text style={s.investorDirectoryMeta}>{[p.location,p.role==="both"?"Founder & Investor":"Investor"].filter(Boolean).join(" · ")}</Text></View>
              </TouchableOpacity>
              <View style={s.investorDirectoryActions}>{acceptedIds.has(p.user_id)?<TouchableOpacity accessibilityRole="button" onPress={()=>void openConversation(p.user_id)} style={s.investorConnectAction}><Text style={s.investorConnectActionText}>Message</Text></TouchableOpacity>:<TouchableOpacity accessibilityRole="button" disabled={busy} onPress={()=>void sendConnection(p.user_id)} style={s.investorConnectAction}><Text style={s.investorConnectActionText}>Connect</Text></TouchableOpacity>}<TouchableOpacity accessibilityRole="button" onPress={()=>setProfilePage(p.user_id)} style={s.investorViewProfile}><Text style={s.investorViewProfileText}>View profile</Text></TouchableOpacity></View>
            </View>;
          }):<View style={s.investorEmptyCard}><MaterialCommunityIcons name="account-search-outline" size={30} color="#98A2B3"/><Text style={s.investorEmptyTitle}>No investors listed yet</Text><Text style={s.investorEmptyText}>Investors who publish a public profile will appear here.</Text></View>}
        </> : null}
        {investorTab==="My Profile" ? <View style={s.investorFormCard}>
          <Text style={s.investorSectionTitle}>Your founder / investor profile</Text>
          <Text style={s.investorFormIntro}>Share what you are building or the opportunities you are interested in.</Text>
          <Text style={s.investorFieldLabel}>Role</Text>
          <View style={s.investorChoiceRow}>{([{label:"Founder",value:"founder"},{label:"Investor",value:"investor"},{label:"Both",value:"both"}] as const).map(option=><TouchableOpacity key={option.value} onPress={()=>setInvestRole(option.value)} style={[s.investorChoicePill,investRole===option.value&&s.investorChoicePillActive]}><Text style={[s.investorChoiceText,investRole===option.value&&s.investorChoiceTextActive]}>{option.label}</Text></TouchableOpacity>)}</View>
          <Text style={s.investorFieldLabel}>Startup / Brand Name</Text><TextInput value={investOrg} onChangeText={setInvestOrg} maxLength={120} placeholder="Your organization or startup" style={s.investorFieldInput}/>
          <Text style={s.investorFieldLabel}>Headline</Text><TextInput value={investHeadline} onChangeText={setInvestHeadline} maxLength={160} placeholder="A short description of what you do" style={s.investorFieldInput}/>
          <Text style={s.investorFieldLabel}>Bio / Pitch</Text><TextInput value={investBio} onChangeText={setInvestBio} maxLength={1500} multiline placeholder="About you, your startup or investment interests" style={[s.investorFieldInput,s.investorBioInput]}/>
          <Text style={s.investorFieldLabel}>Location</Text><TextInput value={investLocation} onChangeText={setInvestLocation} maxLength={120} placeholder="City, country" style={s.investorFieldInput}/>
          <Action title={busy?"Saving…":"Save profile"} disabled={busy} onPress={()=>void saveInvestmentProfile()}/>
        </View> : null}
        {publishOpportunityOpen ? <View style={s.investorModalOverlay}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close publish form" activeOpacity={1} onPress={()=>setPublishOpportunityOpen(false)} style={s.investorModalBackdrop}/>
          <View style={s.investorPublishSheet}>
            <View style={s.investorModalHandle}/>
            <View style={s.investorModalHeader}><Text style={s.investorModalTitle}>Publish opportunity</Text><TouchableOpacity accessibilityRole="button" accessibilityLabel="Close" onPress={()=>setPublishOpportunityOpen(false)} style={s.investorModalClose}><MaterialCommunityIcons name="close" size={22} color="#444746"/></TouchableOpacity></View>
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={s.investorPublishForm}>
              <Text style={s.investorFieldLabel}>Opportunity title</Text><TextInput value={opportunityTitle} onChangeText={setOpportunityTitle} maxLength={120} placeholder="e.g. Raising for a fintech startup" style={s.investorFieldInput}/>
              <Text style={s.investorFieldLabel}>Category</Text><TextInput value={opportunityIndustry} onChangeText={setOpportunityIndustry} maxLength={80} placeholder="e.g. Fintech, Agriculture, Health" style={s.investorFieldInput}/>
              <Text style={s.investorFieldLabel}>Stage</Text>
              <View style={s.investorChoiceRow}>{([{label:"Idea",value:"idea"},{label:"Prototype",value:"prototype"},{label:"MVP",value:"early_revenue"},{label:"Live",value:"growth"}] as const).map(option=><TouchableOpacity key={option.value} onPress={()=>setOpportunityStage(option.value)} style={[s.investorChoicePill,opportunityStage===option.value&&s.investorChoicePillActive]}><Text style={[s.investorChoiceText,opportunityStage===option.value&&s.investorChoiceTextActive]}>{option.label}</Text></TouchableOpacity>)}</View>
              <Text style={s.investorFieldLabel}>Bio / Pitch</Text><TextInput value={opportunityDescription} onChangeText={setOpportunityDescription} maxLength={4000} multiline placeholder="Describe the problem, solution and support needed (20+ characters)" style={[s.investorFieldInput,s.investorBioInput]}/>
              <Text style={s.investorFieldLabel}>Funding target (MWK)</Text><TextInput value={opportunityGoal} onChangeText={setOpportunityGoal} keyboardType="decimal-pad" placeholder="Optional amount in MWK" style={s.investorFieldInput}/>
              <Text style={s.investorFieldLabel}>Use of funds (optional)</Text><TextInput value={opportunityFunds} onChangeText={setOpportunityFunds} maxLength={1000} placeholder="How the funding will be used" style={s.investorFieldInput}/>
              <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={()=>{setOpportunityCurrency("MWK");void publishOpportunity().then(success=>{if(success)setPublishOpportunityOpen(false);});}} style={[s.investorPublishSubmit,busy&&s.investorPublishSubmitDisabled]}><Text style={s.investorPublishSubmitText}>{busy?"Publishing…":"Publish opportunity"}</Text></TouchableOpacity>
              <Text style={s.investorModalDisclaimer}>Listings are introductions only. MAS does not process investments.</Text>
            </ScrollView>
          </View>
        </View> : null}
      </View> : null}
      {section === "Monetization" && !profilePage ? <View style={s.monetizationScreen}>
        <View style={s.monetizationTopBar}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Back to Social" onPress={() => setSection("Feed")} style={s.monetizationBackButton}>
            <MaterialCommunityIcons name="arrow-left" size={25} color="#1F1F1F"/>
          </TouchableOpacity>
          <Text style={s.monetizationTopTitle}>Monetization</Text>
          <View style={s.monetizationHeaderSpacer}/>
        </View>
        <View style={s.monetizationSummaryCard}>
          <View style={s.monetizationSummaryTop}>
            <View style={s.monetizationSummaryCopy}>
              <Text style={s.monetizationEyebrow}>Estimated earnings</Text>
              <Text style={s.monetizationAmount}>MWK 0.00</Text>
            </View>
            <View style={s.monetizationStatusPill}><Text style={s.monetizationStatusText}>Payouts coming soon</Text></View>
          </View>
          <Text style={s.monetizationSubtitle}>Grow your audience and publish quality content on MAS to unlock creator tools as payouts roll out.</Text>
          <View style={s.monetizationInfoBanner}>
            <MaterialCommunityIcons name="information-outline" size={18} color="#3567A8"/>
            <Text style={s.monetizationInfoText}>In-app payments and creator payouts are not active yet. This screen is for information only; no earnings are being collected or paid.</Text>
          </View>
        </View>
        <Text style={s.monetizationSectionTitle}>Creator tools</Text>
        <Text style={s.monetizationSectionSubtitle}>Explore ways to grow and support your work on MAS.</Text>
        {[
          { title:"Tips & Creator Support", icon:"hand-heart-outline", tint:"#E8F2FF", color:"#1877F2", description:"Let followers send direct support on your posts and profile.", eligibility:["Build an engaged audience and publish consistently.","Keep your account and content in good standing.","Tips will only become available after secure checkout, refunds and payouts are launched."] },
          { title:"Paid Memberships", icon:"account-group-outline", tint:"#F1EAFE", color:"#7952B3", description:"Offer exclusive updates and subscriber perks to your top supporters.", eligibility:["Build a community that returns for your content.","Plan clear member benefits you can deliver consistently.","Membership billing and cancellation must be available before subscriptions launch."] },
          { title:"Paid Posts & Digital Products", icon:"shopping-outline", tint:"#E7F7EF", color:"#16865A", description:"Sell tutorials, apps, and digital resources directly to your audience.", eligibility:["Create original, useful digital products.","Make pricing, delivery and refund terms clear.","Sales will require secure checkout and reliable delivery tools."] },
          { title:"Sponsored Content", icon:"bullhorn-outline", tint:"#FFF2E2", color:"#C47719", description:"Partner with approved brands on MAS through clearly labeled sponsored posts.", eligibility:["Build an audience relevant to potential partners.","Disclose paid partnerships clearly in every sponsored post.","Follow MAS advertising, brand-safety and content rules."] },
          { title:"Referral Commissions", icon:"account-plus-outline", tint:"#FCEAF0", color:"#C04473", description:"Earn rewards when you refer verified buyers to apps and listings on MAS.", eligibility:["Share relevant apps and listings with genuine audiences.","Referrals must be tracked and result in verified qualifying purchases.","Self-referrals, misleading promotion and fraudulent activity will not qualify."] },
        ].map((item) => (
          <TouchableOpacity key={item.title} accessibilityRole="button" accessibilityLabel={item.title + ", coming soon. View eligibility tips"} activeOpacity={0.78} onPress={()=>setSelectedMonetizationTool(item)} style={s.monetizationToolCard}>
            <View style={[s.monetizationToolIcon,{backgroundColor:item.tint}]}>
              <MaterialCommunityIcons name={item.icon as any} size={25} color={item.color}/>
            </View>
            <View style={s.monetizationToolContent}>
              <View style={s.monetizationToolHeading}>
                <Text style={s.monetizationToolTitle}>{item.title}</Text>
                <View style={s.monetizationComingPill}><Text style={s.monetizationComingText}>Coming soon</Text></View>
              </View>
              <Text style={s.monetizationToolDescription}>{item.description}</Text>
              <View style={s.monetizationLearnMore}><Text style={s.monetizationLearnMoreText}>View eligibility tips</Text><MaterialCommunityIcons name="chevron-right" size={15} color={BLUE}/></View>
            </View>
          </TouchableOpacity>
        ))}
        <View style={s.monetizationPromoteCard}>
          <View style={s.monetizationPromoteIcon}><MaterialCommunityIcons name="bullhorn-outline" size={22} color={BLUE}/></View>
          <View style={s.monetizationToolContent}>
            <Text style={s.monetizationToolTitle}>Promote & Ads</Text>
            <Text style={s.monetizationToolDescription}>Advertising tools are not available in the app yet. Paid promotion will be introduced with clear campaign controls and ad policies.</Text>
            <View style={[s.monetizationComingPill,{marginTop:9}]}><Text style={s.monetizationComingText}>Coming soon</Text></View>
          </View>
        </View>
        {selectedMonetizationTool ? <View style={s.monetizationModalOverlay}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close eligibility tips" activeOpacity={1} onPress={()=>setSelectedMonetizationTool(null)} style={s.monetizationModalBackdrop}/>
          <View style={s.monetizationModalSheet}>
            <View style={s.monetizationModalHandle}/>
            <View style={s.monetizationModalHeader}>
              <Text style={s.monetizationModalTitle}>{selectedMonetizationTool.title}</Text>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close" onPress={()=>setSelectedMonetizationTool(null)} style={s.monetizationModalClose}><MaterialCommunityIcons name="close" size={22} color="#444746"/></TouchableOpacity>
            </View>
            <View style={s.monetizationModalStatus}><Text style={s.monetizationComingText}>Coming soon</Text></View>
            <Text style={s.monetizationModalDescription}>{selectedMonetizationTool.description}</Text>
            <Text style={s.monetizationEligibilityHeading}>How to prepare</Text>
            {selectedMonetizationTool.eligibility.map((tip,index)=><View key={index} style={s.monetizationEligibilityRow}><MaterialCommunityIcons name="check-circle-outline" size={19} color="#16865A"/><Text style={s.monetizationEligibilityText}>{tip}</Text></View>)}
            <Text style={s.monetizationModalFootnote}>Eligibility requirements may change when this feature launches. Opening this panel does not activate monetization or create an earning account.</Text>
            <TouchableOpacity accessibilityRole="button" onPress={()=>setSelectedMonetizationTool(null)} style={s.monetizationModalDone}><Text style={s.monetizationModalDoneText}>Got it</Text></TouchableOpacity>
          </View>
        </View> : null}
      </View> : null}
      {section === "Notifications" && !profilePage ? <View style={s.notificationsPage}>
        <View style={s.notificationsTopBar}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Back to Social" onPress={() => {setNotificationSearchOpen(false);setNotificationSearchTerm("");setSection("Feed");}} style={s.notificationsBackButton}>
            <MaterialCommunityIcons name="arrow-left" size={25} color="#1F1F1F"/>
          </TouchableOpacity>
          <Text style={s.notificationsTopTitle}>Notifications</Text>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Search notifications" onPress={() => {setNotificationSearchOpen(value=>!value);setNotificationSearchTerm("");}} style={s.notificationsSearchButton}>
            <MaterialCommunityIcons name={notificationSearchOpen?"close":"magnify"} size={24} color="#1F1F1F"/>
          </TouchableOpacity>
        </View>
        {notificationSearchOpen ? <View style={s.notificationsSearchWrap}>
          <MaterialCommunityIcons name="magnify" size={19} color="#65676B"/>
          <TextInput value={notificationSearchTerm} onChangeText={setNotificationSearchTerm} placeholder="Search notifications" placeholderTextColor="#65676B" style={s.notificationsSearchInput} autoFocus returnKeyType="search"/>
        </View> : null}
        {unreadVisibleAlerts.length ? <View style={s.notificationsReadAllWrap}>
          <TouchableOpacity accessibilityRole="button" disabled={alertActionBusy} onPress={() => void markAllAlertsRead()} style={[s.markAllReadButton,alertActionBusy&&{opacity:0.5}]}>
            <Text style={s.markAllReadText}>Mark all as read</Text>
          </TouchableOpacity>
        </View> : null}
        {notificationGroups.map(group => <View key={group.title} style={s.notificationGroup}>
          <Text style={s.notificationGroupTitle}>{group.title}</Text>
          {group.rows.map(alert => <NotificationRow key={alert.id} alert={alert}
            actorName={alert.actor_id ? (profiles[alert.actor_id]?.developer_name || profiles[alert.actor_id]?.display_name || "MAS member") : "MAS"}
            avatarUri={alert.actor_id ? profileAvatarUrls[alert.actor_id] : undefined}
            disabled={alertActionBusy}
            onPress={() => void openSocialNotification(alert)}
            onMarkRead={() => void markAlertRead(alert.id)}
            onDelete={() => void deleteSocialAlert(alert.id)}/>)}
        </View>)}
        {!filteredSocialAlerts.length ? <View style={s.notificationsEmpty}>
          <MaterialCommunityIcons name="bell-outline" size={34} color="#98A2B3"/>
          <Text style={s.conversationEmptyTitle}>{notificationSearchTerm?"No matching notifications":"No notifications yet"}</Text>
        </View> : null}
        <MasBannerAd />
      </View> : null}
      {section === "Messages" && !profilePage ? <View style={s.messagesPage}>
        {selectedPerson ? <>
          <View style={s.conversationHeader}>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Back to conversations" onPress={() => setSelectedPerson(null)} style={s.conversationBack}>
              <MaterialCommunityIcons name="arrow-left" size={23} color="#1F1F1F" />
            </TouchableOpacity>
            {profileAvatarUrls[selectedPerson]
              ? <Image source={{uri:profileAvatarUrls[selectedPerson]}} style={s.conversationAvatar} />
              : <View style={s.conversationAvatarFallback}><Text style={s.conversationAvatarText}>{name(selectedPerson).slice(0,1).toUpperCase()}</Text></View>}
            <View style={s.conversationHeaderInfo}>
              <Text numberOfLines={1} style={s.conversationName}>{name(selectedPerson)}</Text>
              <Text style={s.conversationSubtitle}>Private conversation</Text>
            </View>
          </View>
          <ScrollView style={s.conversationThread} contentContainerStyle={s.conversationThreadContent} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            {threadMessages.length ? threadMessages.map(message => <View key={message.id} style={[s.message,s.messageBubble,message.sender_id===userId?s.myMessage:s.theirMessage]}>
              <Text style={message.sender_id===userId?s.myMessageText:s.messageText}>{message.body}</Text>
              <Text style={[s.messageTimestamp,message.sender_id===userId&&s.myMessageTimestamp]}>{new Date(message.created_at).toLocaleString()}</Text>
            </View>) : <View style={s.conversationEmpty}><MaterialCommunityIcons name="message-text-outline" size={30} color="#98A2B3" /><Text style={s.conversationEmptyText}>Say hello to start this conversation.</Text></View>}
          </ScrollView>
          <View style={s.messageComposer}>
            <TextInput value={messageDraft} onChangeText={setMessageDraft} maxLength={4000} placeholder="Write a message…" placeholderTextColor="#98A2B3" style={s.messageComposerInput} returnKeyType="send" onSubmitEditing={() => void sendMessage()} />
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Send message" disabled={busy || !messageDraft.trim()} onPress={() => void sendMessage()} style={[s.messageSendButton,(busy || !messageDraft.trim())&&s.messageSendButtonDisabled]}>
              <MaterialCommunityIcons name="send" size={20} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
        </> : <View style={s.conversationList}>
          <View style={s.messagesTopBar}>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Back to Social" onPress={() => {if(newMessageMode){setNewMessageMode(false);setMessageSearchOpen(false);setMessageSearchTerm("");}else {setSelectedPerson(null);setSection("Feed");}}} style={s.messagesBackButton}>
              <MaterialCommunityIcons name="arrow-left" size={25} color="#1F1F1F" />
            </TouchableOpacity>
            <Text style={s.messagesTopTitle}>{newMessageMode ? "New message" : "Messages"}</Text>
            <View style={s.messagesTopActions}>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Search conversations" onPress={() => {setMessageSearchOpen(value=>!value);setMessageSearchTerm("");}} style={s.messagesHeaderAction}>
                <MaterialCommunityIcons name={messageSearchOpen?"close":"magnify"} size={24} color="#1F1F1F" />
              </TouchableOpacity>
            </View>
          </View>
          {messageSearchOpen ? <View style={s.messageSearchWrap}>
            <MaterialCommunityIcons name="magnify" size={19} color="#65676B" />
            <TextInput value={messageSearchTerm} onChangeText={setMessageSearchTerm} placeholder={newMessageMode?"Find someone":"Search conversations"} placeholderTextColor="#65676B" style={s.messageSearchInput} autoFocus returnKeyType="search" />
            {messageSearchTerm ? <TouchableOpacity accessibilityRole="button" accessibilityLabel="Clear search" onPress={()=>setMessageSearchTerm("")}><MaterialCommunityIcons name="close-circle" size={18} color="#65676B"/></TouchableOpacity> : null}
          </View> : null}
          {!newMessageMode ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.activeContactsTrack} style={s.activeContactsScroll}>
            {activeMessageFriends.map(person => <TouchableOpacity key={person.id} accessibilityRole="button" accessibilityLabel={"Message "+name(person.id)} onPress={() => void openConversation(person.id)} style={s.activeContactItem}>
              <View style={s.activeContactAvatarWrap}>
                {profileAvatarUrls[person.id] ? <Image source={{uri:profileAvatarUrls[person.id]}} style={s.activeContactAvatar}/> : <View style={s.activeContactAvatarFallback}><Text style={s.activeContactInitial}>{name(person.id).slice(0,1).toUpperCase()}</Text></View>}
                {onlineUserIds.has(person.id) ? <View style={s.onlineBadge} /> : null}
              </View>
              <Text numberOfLines={1} style={s.activeContactName}>{name(person.id).split(/\s+/)[0]}</Text>
            </TouchableOpacity>)}
          </ScrollView> : null}
          <ScrollView style={s.messageRowsScroll} contentContainerStyle={s.messageRowsContent} nestedScrollEnabled showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          {conversationPeople.map(person => {
            const lastMessage = messages.find(message => message.sender_id===person.id || message.recipient_id===person.id);
            const unread = messages.some(message => message.sender_id===person.id && message.recipient_id===userId && !message.read_at);
            const preview = lastMessage ? (lastMessage.sender_id===userId ? "You: " : "") + lastMessage.body : "Start a conversation";
            const outgoing = lastMessage?.sender_id === userId;
            const read = outgoing && !!lastMessage?.read_at;
            return <TouchableOpacity key={person.id} accessibilityRole="button" onPress={() => void openConversation(person.id)} style={s.conversationRow}>
              <View style={s.conversationAvatarWrap}>
                {profileAvatarUrls[person.id] ? <Image source={{uri:profileAvatarUrls[person.id]}} style={s.conversationAvatar} /> : <View style={s.conversationAvatarFallback}><Text style={s.conversationAvatarText}>{name(person.id).slice(0,1).toUpperCase()}</Text></View>}
              </View>
              <View style={s.conversationInfo}>
                <Text numberOfLines={1} style={[s.conversationName,s.conversationNameFlex,unread&&s.conversationUnreadName]}>{name(person.id)}</Text>
                <View style={s.conversationPreviewLine}>
                  <Text numberOfLines={1} ellipsizeMode="tail" style={[s.conversationPreview,s.conversationPreviewFlex,unread&&s.conversationUnreadPreview]}>{preview}</Text>
                  {lastMessage ? <Text style={s.conversationTime}>{new Date(lastMessage.created_at).toLocaleTimeString([], {hour:"numeric",minute:"2-digit"})}</Text> : null}
                </View>
              </View>
              <View style={s.conversationRightStatus}>
                {unread ? <View style={s.unreadDot} /> : outgoing ? <MaterialCommunityIcons name={read?"check-all":"check"} size={17} color={read?BLUE:"#8A8D91"} /> : null}
              </View>
            </TouchableOpacity>;
          })}
          {!conversationPeople.length ? <View style={s.conversationEmpty}>
            <MaterialCommunityIcons name="message-text-outline" size={34} color="#98A2B3" />
            <Text style={s.conversationEmptyTitle}>{newMessageMode?"Start a conversation":"Your messages"}</Text>
            <Text style={s.conversationEmptyText}>{newMessageMode?"Search for someone to message.":"Connect with friends to start a private conversation."}</Text>
          </View> : null}
          </ScrollView>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Start a new message" onPress={() => {setNewMessageMode(true);setMessageSearchOpen(true);setMessageSearchTerm("");}} style={s.newMessageFab}>
            <MaterialCommunityIcons name="square-edit-outline" size={24} color="#FFFFFF"/>
          </TouchableOpacity>
        </View>}
      </View> : null}
    </ScrollView>
    {focusedPostId ? <View style={s.detailComposer}>
      {commentTarget?.parentId ? <View style={s.commentReplyingStrip}><Text style={s.commentReplyingText}>Replying to {name(comments.find(item=>item.id===commentTarget.parentId)?.author_id ?? "")}</Text><TouchableOpacity accessibilityRole="button" accessibilityLabel="Cancel reply" onPress={()=>setCommentTarget({postId:focusedPostId!,parentId:null})}><MaterialCommunityIcons name="close" size={15} color="#65676B"/></TouchableOpacity></View> : null}
      {commentImage ? <View style={s.detailCommentImagePreview}><Image source={{uri:commentImage.uri}} style={s.detailCommentImagePreviewImage}/><TouchableOpacity accessibilityRole="button" accessibilityLabel="Remove attached picture" onPress={()=>setCommentImage(null)}><MaterialCommunityIcons name="close-circle" size={19} color="#667085"/></TouchableOpacity></View> : null}
      <View style={s.detailComposerRow}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={commentVoiceMode ? (isRecordingComment ? "Stop voice recording" : "Start voice comment recording") : "Attach picture to comment"} disabled={busy} onPress={() => commentVoiceMode ? void recordCommentVoice() : void chooseCommentImage()} style={s.detailComposerIcon}>
          <MaterialCommunityIcons name={commentVoiceMode ? (isRecordingComment ? "microphone" : "microphone-outline") : "image-plus-outline"} size={22} color={isRecordingComment ? "#D93025" : commentImage || commentAudio ? BLUE : "#65676B"}/>
        </TouchableOpacity>
        <Animated.View {...commentComposerPanResponder.panHandlers} style={[s.detailComposerPill,{transform:[{translateX:commentComposerShift}]}]}>
          <TextInput value={commentDraft} onChangeText={setCommentDraft} maxLength={1000} placeholder={commentTarget?.parentId ? "Write a reply..." : "Write a comment..."} placeholderTextColor="#65676B" style={s.detailComposerInput} multiline={false} returnKeyType="send" onSubmitEditing={()=>{if(!isRecordingComment&&(commentDraft.trim()||commentAudio||commentImage))void submitComment();}}/>
        </Animated.View>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Send comment" disabled={busy||isRecordingComment||!(commentDraft.trim()||commentAudio||commentImage)} onPress={()=>void submitComment()} style={[s.detailComposerSend,(commentDraft.trim()||commentAudio||commentImage)&&!isRecordingComment?s.commentSendReady:s.detailComposerSendDisabled]}>
          <MaterialCommunityIcons name="send" size={19} color={(commentDraft.trim()||commentAudio||commentImage)&&!isRecordingComment?"#FFFFFF":BLUE}/>
        </TouchableOpacity>
        {commentAudio?<TouchableOpacity accessibilityRole="button" accessibilityLabel="Remove audio" onPress={()=>setCommentAudio(null)}><MaterialCommunityIcons name="close-circle" size={17} color="#667085"/></TouchableOpacity>:null}
      </View>
    </View> : null}
    
    </KeyboardAvoidingView>
    <Modal visible={reelsOpen} animationType="slide" presentationStyle="fullScreen" statusBarTranslucent onRequestClose={()=>{setReelsOpen(false);setReelCommentOpen(false);setReelCommentTarget(null);}}>
      <View style={{flex:1,backgroundColor:"#000000"}}>
        {reels.length ? <FlatList data={reels} keyExtractor={item=>item.id} pagingEnabled snapToInterval={Dimensions.get("window").height} decelerationRate="fast" showsVerticalScrollIndicator={false} initialScrollIndex={Math.min(activeReelIndex,Math.max(0,reels.length-1))} getItemLayout={(_,index)=>({length:Dimensions.get("window").height,offset:Dimensions.get("window").height*index,index})} windowSize={3} onMomentumScrollEnd={event=>setActiveReelIndex(Math.max(0,Math.min(reels.length-1,Math.round(event.nativeEvent.contentOffset.y/Dimensions.get("window").height))))} renderItem={({item,index})=><ReelVideoItem reel={item} authorName={name(item.creator_id)} active={index===activeReelIndex} height={Dimensions.get("window").height} liked={likedReelIds.includes(item.id)} likeCount={reelLikeCounts[item.id]??0} commentCount={reelComments.filter(row=>row.reel_id===item.id).length} onLike={()=>void toggleReelLike(item.id)} onComment={()=>void openReelComments(item.id)} onShare={()=>void shareReel(item)}/>}/> : <View style={{flex:1,alignItems:"center",justifyContent:"center",padding:28}}><MaterialCommunityIcons name="movie-open-play-outline" size={54} color="#FFFFFF"/><Text style={{color:"#FFFFFF",fontSize:18,fontWeight:"800",marginTop:14}}>No Reels yet</Text><Text style={{color:"#D0D5DD",textAlign:"center",marginTop:7}}>Upload a vertical video to start the Reels feed.</Text></View>}
        {reels.length ? <MasNativeAd compact overlay /> : null}
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close reels" onPress={()=>{setReelsOpen(false);setReelCommentOpen(false);setReelCommentTarget(null);}} style={{position:"absolute",top:Platform.OS==="android"?38:54,left:14,width:42,height:42,borderRadius:21,backgroundColor:"rgba(0,0,0,0.42)",alignItems:"center",justifyContent:"center",zIndex:5}}><MaterialCommunityIcons name="close" size={26} color="#FFFFFF"/></TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Upload a Reel" onPress={()=>void pickReelVideo()} style={{position:"absolute",top:Platform.OS==="android"?38:54,right:14,width:42,height:42,borderRadius:21,backgroundColor:"rgba(0,0,0,0.42)",alignItems:"center",justifyContent:"center",zIndex:5}}><MaterialCommunityIcons name="plus" size={26} color="#FFFFFF"/></TouchableOpacity>
        {reelCommentOpen ? <View style={{position:"absolute",left:0,right:0,bottom:0,height:"62%",backgroundColor:"#FFFFFF",borderTopLeftRadius:20,borderTopRightRadius:20,paddingTop:16,paddingHorizontal:16,zIndex:10}}>
          <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",paddingBottom:12,borderBottomWidth:1,borderBottomColor:"#EAECF0"}}><Text style={{fontSize:17,fontWeight:"800",color:"#101828"}}>Comments</Text><TouchableOpacity onPress={()=>{setReelCommentOpen(false);setReelCommentTarget(null);}}><MaterialCommunityIcons name="close" size={23} color="#344054"/></TouchableOpacity></View>
          <ScrollView style={{flex:1}} keyboardShouldPersistTaps="handled">{reelComments.filter(row=>row.reel_id===reelCommentTarget).map(row=><View key={row.id} style={{paddingVertical:11,borderBottomWidth:1,borderBottomColor:"#F2F4F7"}}><Text style={{fontSize:12,fontWeight:"800",color:"#344054"}}>{name(row.author_id)}</Text><Text style={{fontSize:14,color:"#1D2939",marginTop:4}}>{row.body}</Text></View>)}{!reelComments.some(row=>row.reel_id===reelCommentTarget)?<Text style={{color:"#667085",textAlign:"center",marginTop:28}}>No comments yet. Start the conversation.</Text>:null}</ScrollView>
          <View style={{flexDirection:"row",alignItems:"center",gap:9,paddingVertical:12}}><TextInput value={reelCommentDraft} onChangeText={setReelCommentDraft} placeholder="Write a comment..." maxLength={1000} style={{flex:1,minHeight:42,maxHeight:90,borderRadius:22,backgroundColor:"#F2F4F7",paddingHorizontal:15,color:"#101828"}}/><TouchableOpacity disabled={!reelCommentDraft.trim()||reelCommentBusy} onPress={()=>void submitReelComment()} style={{width:42,height:42,borderRadius:21,backgroundColor:BLUE,alignItems:"center",justifyContent:"center",opacity:!reelCommentDraft.trim()||reelCommentBusy?0.45:1}}><MaterialCommunityIcons name="send" size={18} color="#FFFFFF"/></TouchableOpacity></View>
        </View>:null}
      </View>
    </Modal>
    <Modal visible={reelUploadOpen} animationType="slide" transparent onRequestClose={()=>{if(!reelSubmitting)setReelUploadOpen(false);}}>
      <View style={{flex:1,backgroundColor:"rgba(0,0,0,0.48)",justifyContent:"flex-end"}}><View style={{backgroundColor:"#FFFFFF",borderTopLeftRadius:22,borderTopRightRadius:22,padding:20}}>
        <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",marginBottom:16}}><Text style={{fontSize:18,fontWeight:"800",color:"#101828"}}>Create a Reel</Text><TouchableOpacity disabled={reelSubmitting} onPress={()=>setReelUploadOpen(false)}><MaterialCommunityIcons name="close" size={23} color="#344054"/></TouchableOpacity></View>
        {reelPicked?<View style={{flexDirection:"row",alignItems:"center",gap:10,backgroundColor:"#F2F4F7",borderRadius:12,padding:12,marginBottom:12}}><MaterialCommunityIcons name="video" size={24} color={BLUE}/><Text numberOfLines={1} style={{flex:1,color:"#344054"}}>{reelPicked.fileName}</Text><TouchableOpacity onPress={()=>setReelPicked(null)}><MaterialCommunityIcons name="close-circle" size={19} color="#667085"/></TouchableOpacity></View>:<TouchableOpacity onPress={()=>void pickReelVideo()} style={{height:90,borderWidth:1,borderStyle:"dashed",borderColor:"#98A2B3",borderRadius:14,alignItems:"center",justifyContent:"center",marginBottom:12}}><MaterialCommunityIcons name="video-plus-outline" size={28} color={BLUE}/><Text style={{color:"#475467",marginTop:5}}>Choose a video (max 50 MB)</Text></TouchableOpacity>}
        <TextInput value={reelCaption} onChangeText={setReelCaption} placeholder="Write a caption..." maxLength={500} multiline style={{minHeight:72,maxHeight:120,borderWidth:1,borderColor:"#D0D5DD",borderRadius:12,padding:12,textAlignVertical:"top",color:"#101828"}}/>
        <TouchableOpacity disabled={!reelPicked||reelSubmitting} onPress={()=>void publishReel()} style={{height:48,borderRadius:24,backgroundColor:BLUE,alignItems:"center",justifyContent:"center",marginTop:14,opacity:!reelPicked||reelSubmitting?0.45:1}}><Text style={{color:"#FFFFFF",fontWeight:"800"}}>{reelSubmitting?"Publishing…":"Publish Reel"}</Text></TouchableOpacity>
      </View></View>
    </Modal>
    {profileEditorOpen ? <View style={s.profileEditorOverlay}>
      <View style={s.profileEditorPanel}>
        <View style={s.profileEditorHeader}>
          <TouchableOpacity accessibilityRole="button" onPress={()=>setProfileEditorOpen(false)}><MaterialCommunityIcons name="close" size={24} color="#1F1F1F"/></TouchableOpacity>
          <Text style={s.profileEditorTitle}>Edit profile</Text>
          <TouchableOpacity accessibilityRole="button" disabled={profileSaveBusy} onPress={()=>void saveProfileEditor()}><Text style={[s.profileEditorSave,profileSaveBusy&&{opacity:0.5}]}>{profileSaveBusy?"Saving…":"Save"}</Text></TouchableOpacity>
        </View>
        <Text style={s.profileEditorLabel}>Display name</Text>
        <TextInput value={profileEditorName} onChangeText={setProfileEditorName} maxLength={80} placeholder="Your name" style={s.profileEditorInput}/>
        <Text style={s.profileEditorLabel}>Bio</Text>
        <TextInput value={profileEditorBio} onChangeText={setProfileEditorBio} maxLength={300} multiline textAlignVertical="top" placeholder="Tell people about yourself" style={[s.profileEditorInput,s.profileEditorBioInput]}/>
        <Text style={s.profileEditorHint}>{profileEditorBio.length}/300 characters</Text>
      </View>
    </View> : null}
    {storyCreateOpen ? <View style={s.storyCreateOverlay}>
      <View style={s.storyCreatePanel}>
        <View style={s.storyCreateHeader}><Text style={s.storyCreateTitle}>Create story</Text><TouchableOpacity accessibilityRole="button" accessibilityLabel="Close story creator" onPress={() => {setStoryCreateOpen(false);setStoryPicked(null);setStoryCaption("");}}><MaterialCommunityIcons name="close" size={25} color="#1F1F1F" /></TouchableOpacity></View>
        {storyPicked ? <View style={s.storyPickedPreview}>
          {storyPicked.mediaType === "image" ? <Image source={{uri:storyPicked.uri}} style={s.storyPickedMedia} resizeMode="contain" /> : <View style={s.storyPickedVideo}><MaterialCommunityIcons name="video-outline" size={46} color="#FFFFFF" /><Text style={s.storyPickedVideoText}>15-second video selected</Text></View>}
        </View> : null}
        <TextInput value={storyCaption} onChangeText={setStoryCaption} maxLength={500} placeholder="Add a caption (optional)" style={s.storyCaptionInput} />
        <View style={s.storyCreateActions}>
          <TouchableOpacity accessibilityRole="button" onPress={() => void pickStoryMedia()} style={s.storyChooseButton}><MaterialCommunityIcons name="image-plus" size={18} color={BLUE}/><Text style={s.storyChooseText}>Change media</Text></TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" disabled={!storyPicked || storySubmitting} onPress={() => void publishStory()} style={[s.storyPublishButton,(!storyPicked||storySubmitting)&&{opacity:0.5}]}><Text style={s.storyPublishText}>{storySubmitting?"Sharing…":"Share story"}</Text></TouchableOpacity>
        </View>
      </View>
    </View> : null}
    {activeStory ? <View style={s.storyViewer}>
      <View style={s.storyProgressRow}>{activeStoryGroup?.stories.map((item,index)=><View key={item.id} style={s.storyProgressTrack}><Animated.View style={[s.storyProgressFill,index<activeStoryIndex&&s.storyProgressDone,index===activeStoryIndex&&{width:storyProgress.interpolate({inputRange:[0,1],outputRange:["0%","100%"]})}]} /></View>)}</View>
      <View style={s.storyViewerHeader}>
        {profileAvatarUrls[activeStory.user_id] ? <Image source={{uri:profileAvatarUrls[activeStory.user_id]}} style={s.storyViewerAvatar}/> : <View style={s.storyViewerAvatarFallback}><Text style={s.storyViewerAvatarText}>{name(activeStory.user_id).slice(0,1).toUpperCase()}</Text></View>}
        <View style={s.storyViewerMeta}><Text style={s.storyViewerName}>{name(activeStory.user_id)}</Text><Text style={s.storyViewerTime}>{new Date(activeStory.created_at).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})}</Text></View>
        {activeStory.user_id === userId ? <TouchableOpacity accessibilityRole="button" accessibilityLabel="Delete your story" onPress={() => void deleteStory(activeStory)} style={s.storyViewerClose}><MaterialCommunityIcons name="delete-outline" size={23} color="#FFFFFF"/></TouchableOpacity> : null}
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close story" onPress={closeStoryViewer} style={s.storyViewerClose}><MaterialCommunityIcons name="close" size={27} color="#FFFFFF"/></TouchableOpacity>
      </View>
      <View style={s.storyViewerMedia}>
        {activeStory.media_type === "image" ? <Image source={{uri:activeStory.preview_url}} style={s.storyViewerImage} resizeMode="contain"/> : <StoryVideoSurface key={activeStory.id} uri={activeStory.preview_url || ""}/>}
        <View style={s.storyTapZones}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Previous story" onPress={() => advanceStory(-1)} style={s.storyTapLeft}/>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Next story" onPress={() => advanceStory(1)} style={s.storyTapRight}/>
        </View>
      </View>
      {activeStory.caption ? <Text style={s.storyViewerCaption}>{activeStory.caption}</Text> : null}
    </View> : null}

    {collabModalOpen ? <View style={s.socialFeatureModalOverlay}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close collaboration form" activeOpacity={1} onPress={()=>setCollabModalOpen(false)} style={s.socialFeatureModalBackdrop}/>
      <View style={s.socialFeatureModalPanel}>
        <View style={s.socialFeatureModalHandle}/>
        <View style={s.socialFeatureModalHeader}><Text style={s.socialFeatureModalTitle}>Post a collaboration</Text><TouchableOpacity accessibilityRole="button" onPress={()=>setCollabModalOpen(false)} style={s.socialFeatureModalClose}><MaterialCommunityIcons name="close" size={22} color="#444746"/></TouchableOpacity></View>
        <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <Text style={s.socialFeatureLabel}>Project title</Text><TextInput value={collabTitle} onChangeText={setCollabTitle} maxLength={120} placeholder="What are you building?" style={s.socialFeatureInput}/>
          <Text style={s.socialFeatureLabel}>Category</Text><View style={s.socialFeaturePills}>{(["App Dev","Design","Content","Marketing"] as const).map(value=><TouchableOpacity key={value} onPress={()=>setCollabCategory(value)} style={[s.discoveryFilter,collabCategory===value&&s.discoveryFilterActive]}><Text style={[s.discoveryFilterText,collabCategory===value&&s.discoveryFilterTextActive]}>{value}</Text></TouchableOpacity>)}</View>
          <Text style={s.socialFeatureLabel}>Skills needed</Text><TextInput value={collabSkills} onChangeText={setCollabSkills} maxLength={300} placeholder="React Native, UI design, copywriting (comma separated)" style={s.socialFeatureInput}/>
          <Text style={s.socialFeatureLabel}>Description</Text><TextInput value={collabDescription} onChangeText={setCollabDescription} maxLength={2500} multiline textAlignVertical="top" placeholder="Describe the project, the people you need and how to get involved." style={[s.socialFeatureInput,s.socialFeatureTextarea]}/>
          <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={()=>void submitCollab()} style={[s.socialFeatureSubmit,busy&&{opacity:0.5}]}><Text style={s.socialFeatureSubmitText}>{busy?"Posting…":"Publish collaboration"}</Text></TouchableOpacity>
        </ScrollView>
      </View>
    </View> : null}

    {grantModalOpen ? <View style={s.socialFeatureModalOverlay}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close grant form" activeOpacity={1} onPress={()=>setGrantModalOpen(false)} style={s.socialFeatureModalBackdrop}/>
      <View style={s.socialFeatureModalPanel}>
        <View style={s.socialFeatureModalHandle}/>
        <View style={s.socialFeatureModalHeader}><Text style={s.socialFeatureModalTitle}>Submit a grant listing</Text><TouchableOpacity accessibilityRole="button" onPress={()=>setGrantModalOpen(false)} style={s.socialFeatureModalClose}><MaterialCommunityIcons name="close" size={22} color="#444746"/></TouchableOpacity></View>
        <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <Text style={s.socialFeatureModalHint}>Listings remain private to you until an MAS admin or moderator approves them.</Text>
          <Text style={s.socialFeatureLabel}>Grant title</Text><TextInput value={grantTitle} onChangeText={setGrantTitle} maxLength={160} placeholder="Opportunity name" style={s.socialFeatureInput}/>
          <Text style={s.socialFeatureLabel}>Sponsor / organization</Text><TextInput value={grantSponsor} onChangeText={setGrantSponsor} maxLength={160} placeholder="Funding organization" style={s.socialFeatureInput}/>
          <Text style={s.socialFeatureLabel}>Category</Text><View style={s.socialFeaturePills}>{(["Tech & Apps","Startups","Creative","Community"] as const).map(value=><TouchableOpacity key={value} onPress={()=>setGrantCategory(value)} style={[s.discoveryFilter,grantCategory===value&&s.discoveryFilterActive]}><Text style={[s.discoveryFilterText,grantCategory===value&&s.discoveryFilterTextActive]}>{value}</Text></TouchableOpacity>)}</View>
          <Text style={s.socialFeatureLabel}>Grant amount</Text><View style={s.socialFeatureInline}><TextInput value={grantAmount} onChangeText={setGrantAmount} keyboardType="decimal-pad" placeholder="Optional amount" style={[s.socialFeatureInput,{flex:1}]}/><View style={s.socialFeaturePills}>{(["MWK","USD"] as const).map(value=><TouchableOpacity key={value} onPress={()=>setGrantCurrency(value)} style={[s.discoveryFilter,grantCurrency===value&&s.discoveryFilterActive]}><Text style={[s.discoveryFilterText,grantCurrency===value&&s.discoveryFilterTextActive]}>{value}</Text></TouchableOpacity>)}</View></View>
          <Text style={s.socialFeatureLabel}>Deadline (YYYY-MM-DD)</Text><TextInput value={grantDeadline} onChangeText={setGrantDeadline} placeholder="2027-03-31" style={s.socialFeatureInput}/>
          <Text style={s.socialFeatureLabel}>Eligibility summary</Text><TextInput value={grantEligibility} onChangeText={setGrantEligibility} maxLength={2000} multiline placeholder="Who can apply?" style={[s.socialFeatureInput,s.socialFeatureTextarea]}/>
          <Text style={s.socialFeatureLabel}>Grant details</Text><TextInput value={grantDescription} onChangeText={setGrantDescription} maxLength={5000} multiline placeholder="Describe the opportunity and what it supports." style={[s.socialFeatureInput,s.socialFeatureTextarea]}/>
          <Text style={s.socialFeatureLabel}>Application method</Text><View style={s.socialFeaturePills}>{([{value:"in_app",label:"MAS interest"},{value:"external",label:"External URL"}] as const).map(item=><TouchableOpacity key={item.value} onPress={()=>setGrantApplicationMethod(item.value)} style={[s.discoveryFilter,grantApplicationMethod===item.value&&s.discoveryFilterActive]}><Text style={[s.discoveryFilterText,grantApplicationMethod===item.value&&s.discoveryFilterTextActive]}>{item.label}</Text></TouchableOpacity>)}</View>
          {grantApplicationMethod==="external"?<><Text style={s.socialFeatureLabel}>Application URL (HTTPS)</Text><TextInput value={grantApplicationUrl} onChangeText={setGrantApplicationUrl} autoCapitalize="none" keyboardType="url" placeholder="https://organization.org/apply" style={s.socialFeatureInput}/></>:null}
          <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={()=>void submitGrant()} style={[s.socialFeatureSubmit,busy&&{opacity:0.5}]}><Text style={s.socialFeatureSubmitText}>{busy?"Submitting…":"Submit for review"}</Text></TouchableOpacity>
        </ScrollView>
      </View>
    </View> : null}

    {campaignModalOpen ? <View style={s.socialFeatureModalOverlay}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close campaign form" activeOpacity={1} onPress={()=>setCampaignModalOpen(false)} style={s.socialFeatureModalBackdrop}/>
      <View style={s.socialFeatureModalPanel}>
        <View style={s.socialFeatureModalHandle}/>
        <View style={s.socialFeatureModalHeader}><Text style={s.socialFeatureModalTitle}>Start a campaign</Text><TouchableOpacity accessibilityRole="button" onPress={()=>setCampaignModalOpen(false)} style={s.socialFeatureModalClose}><MaterialCommunityIcons name="close" size={22} color="#444746"/></TouchableOpacity></View>
        <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <Text style={s.socialFeatureModalHint}>This collects pledge interest only. MAS does not collect money, process checkout or guarantee funding.</Text>
          <TouchableOpacity accessibilityRole="button" onPress={()=>void pickCampaignCover()} style={s.socialFeatureUpload}><MaterialCommunityIcons name="image-plus" size={22} color={BLUE}/><Text style={s.socialFeatureUploadText}>{campaignCover?.fileName||"Choose campaign cover image"}</Text></TouchableOpacity>
          {campaignCover?<Image source={{uri:campaignCover.uri}} style={s.socialFeatureCoverPreview} resizeMode="cover"/>:null}
          <Text style={s.socialFeatureLabel}>Campaign title</Text><TextInput value={campaignTitle} onChangeText={setCampaignTitle} maxLength={160} placeholder="Project or campaign name" style={s.socialFeatureInput}/>
          <Text style={s.socialFeatureLabel}>Category</Text><View style={s.socialFeaturePills}>{(["Apps & Software","Hardware","Community","Creative"] as const).map(value=><TouchableOpacity key={value} onPress={()=>setCampaignCategory(value)} style={[s.discoveryFilter,campaignCategory===value&&s.discoveryFilterActive]}><Text style={[s.discoveryFilterText,campaignCategory===value&&s.discoveryFilterTextActive]}>{value}</Text></TouchableOpacity>)}</View>
          <Text style={s.socialFeatureLabel}>Funding goal (MWK)</Text><TextInput value={campaignGoal} onChangeText={setCampaignGoal} keyboardType="numeric" placeholder="e.g. 2500000" style={s.socialFeatureInput}/>
          <Text style={s.socialFeatureLabel}>Campaign story</Text><TextInput value={campaignStory} onChangeText={setCampaignStory} maxLength={6000} multiline textAlignVertical="top" placeholder="Explain the problem, your project, intended use of funds and how supporters can contact you." style={[s.socialFeatureInput,s.socialFeatureTextarea]}/>
          <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={()=>void submitCampaign()} style={[s.socialFeatureSubmit,busy&&{opacity:0.5}]}><Text style={s.socialFeatureSubmitText}>{busy?"Publishing…":"Publish campaign"}</Text></TouchableOpacity>
        </ScrollView>
      </View>
    </View> : null}

    {selectedGrant ? <View style={s.socialFeatureModalOverlay}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close grant details" activeOpacity={1} onPress={()=>setSelectedGrant(null)} style={s.socialFeatureModalBackdrop}/>
      <View style={s.socialFeatureModalPanel}>
        <View style={s.socialFeatureModalHandle}/>
        <View style={s.socialFeatureModalHeader}><Text style={s.socialFeatureModalTitle}>{selectedGrant.title}</Text><TouchableOpacity accessibilityRole="button" onPress={()=>setSelectedGrant(null)} style={s.socialFeatureModalClose}><MaterialCommunityIcons name="close" size={22} color="#444746"/></TouchableOpacity></View>
        <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <Text style={s.discoveryMeta}>{selectedGrant.sponsor} · {selectedGrant.category}</Text>
          <Text style={s.discoveryGoal}>{money(selectedGrant.amount,selectedGrant.currency)}</Text>
          <Text style={s.socialFeatureLabel}>Deadline</Text><Text style={s.socialFeatureModalHint}>{selectedGrant.deadline?new Date(selectedGrant.deadline+"T00:00:00").toLocaleDateString():"Not specified"}</Text>
          <Text style={s.socialFeatureLabel}>Eligibility</Text><Text style={s.discoveryCardBody}>{selectedGrant.eligibility}</Text>
          <Text style={s.socialFeatureLabel}>Opportunity details</Text><Text style={s.discoveryCardBody}>{selectedGrant.description}</Text>
          {selectedGrant.status==="active"&&selectedGrant.application_method==="in_app"?<><Text style={s.socialFeatureLabel}>Message to the listing creator (optional)</Text><TextInput value={grantApplicationMessage} onChangeText={setGrantApplicationMessage} maxLength={2000} multiline placeholder="Introduce yourself and briefly explain your interest." style={[s.socialFeatureInput,s.socialFeatureTextarea]}/></>:null}
          {selectedGrant.status==="active"?<TouchableOpacity accessibilityRole="button" disabled={busy||grantApplications.includes(selectedGrant.id)} onPress={()=>void applyForGrant(selectedGrant)} style={[s.socialFeatureSubmit,(busy||grantApplications.includes(selectedGrant.id))&&{opacity:0.5}]}><Text style={s.socialFeatureSubmitText}>{grantApplications.includes(selectedGrant.id)?"Interest already submitted":selectedGrant.application_method==="external"?"Open sponsor application":"Submit interest"}</Text></TouchableOpacity>:<Text style={s.socialFeatureModalHint}>This listing is pending review or closed. Applications are not available.</Text>}
          <Text style={s.socialFeatureModalHint}>MAS does not verify eligibility on your behalf or submit an official grant application.</Text>
        </ScrollView>
      </View>
    </View> : null}
  </View>;
}

function postRelativeTime(value:string) {
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return "Unknown date";
  const elapsed = Math.max(0, Date.now() - timestamp);
  const minutes = Math.floor(elapsed / 60000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return minutes + "m";
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours + "h";
  return new Date(value).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function notificationRelativeTime(value:string) {
  const elapsed = Math.max(0,Date.now()-new Date(value).getTime());
  const minutes = Math.floor(elapsed/60000);
  if (minutes < 1) return "now";
  if (minutes < 60) return minutes+"m";
  const hours = Math.floor(minutes/60);
  if (hours < 24) return hours+"h";
  const days = Math.floor(hours/24);
  if (days < 7) return days+"d";
  return new Date(value).toLocaleDateString();
}

function NotificationRow({ alert, actorName, avatarUri, disabled, onPress, onMarkRead, onDelete }: {
  alert:{id:string;title:string;body:string;read:boolean;created_at:string};
  actorName:string; avatarUri?:string; disabled:boolean; onPress:()=>void; onMarkRead:()=>void; onDelete:()=>void;
}) {
  const [optionsOpen, setOptionsOpen] = useState(false);
  const lower = (alert.title+" "+alert.body).toLocaleLowerCase();
  const badge = lower.includes("comment") ? {icon:"comment-text-outline",color:"#16A34A"} :
    lower.includes("like") || lower.includes("reaction") ? {icon:"thumb-up",color:BLUE} :
    lower.includes("friend") || lower.includes("connect") ? {icon:"account-plus",color:"#16A34A"} :
    {icon:"bell",color:"#7C3AED"};
  const message = alert.body?.trim() || alert.title;
  return <View style={[s.notificationSwipeContainer,!alert.read?s.notificationUnreadRow:s.notificationReadRow]}>
    <TouchableOpacity accessibilityRole="button" accessibilityLabel="Notification options" disabled={disabled} onPress={() => setOptionsOpen(true)} style={s.notificationMoreButton}>
      <MaterialCommunityIcons name="dots-horizontal" size={22} color="#65676B"/>
    </TouchableOpacity>
    <Modal visible={optionsOpen} transparent animationType="fade" onRequestClose={() => setOptionsOpen(false)}>
      <View style={s.notificationOptionsOverlay}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close notification options" activeOpacity={1} onPress={() => setOptionsOpen(false)} style={s.notificationOptionsBackdrop}/>
        <View style={s.notificationOptionsSheet}>
          <View style={s.notificationOptionsHandle}/>
          <Text style={s.notificationOptionsTitle}>Notification options</Text>
          {!alert.read ? <TouchableOpacity accessibilityRole="button" style={s.notificationOptionsItem} onPress={() => {setOptionsOpen(false);onMarkRead();}}>
            <MaterialCommunityIcons name="check-circle-outline" size={21} color={BLUE}/><Text style={s.notificationOptionsText}>Mark as read</Text>
          </TouchableOpacity> : null}
          <TouchableOpacity accessibilityRole="button" style={s.notificationOptionsItem} onPress={() => {setOptionsOpen(false);onDelete();}}>
            <MaterialCommunityIcons name="delete-outline" size={21} color={BLUE}/><Text style={s.notificationOptionsText}>Delete notification</Text>
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" style={s.notificationOptionsCancel} onPress={() => setOptionsOpen(false)}>
            <Text style={s.notificationOptionsCancelText}>Cancel</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
    <TouchableOpacity accessibilityRole="button" disabled={disabled} activeOpacity={0.82} onPress={onPress} style={s.notificationMainRow}>
      <View style={s.notificationAvatarWrap}>
        {avatarUri ? <Image source={{uri:avatarUri}} style={s.notificationAvatar}/> : <View style={s.notificationAvatarFallback}><Text style={s.notificationAvatarInitial}>{actorName.slice(0,1).toUpperCase()}</Text></View>}
        <View style={[s.notificationTypeBadge,{backgroundColor:badge.color}]}><MaterialCommunityIcons name={badge.icon as any} size={13} color="#FFFFFF"/></View>
      </View>
      <View style={s.notificationRichText}>
        <Text style={s.notificationMessage}><Text style={s.notificationActor}>{actorName}</Text>{" "+message} <Text style={s.notificationRelativeTime}>{notificationRelativeTime(alert.created_at)}</Text></Text>
      </View>
    </TouchableOpacity>
  </View>;
}

function NativeVideoPlayer({uri}:{uri:string}) {
  return (
    <View style={s.videoFrame}>
      <VideoSurface uri={uri} />
    </View>
  );
}

function ReelVideoItem({reel,authorName,active,height,liked,likeCount,commentCount,onLike,onComment,onShare}:{reel:Reel;authorName:string;active:boolean;height:number;liked:boolean;likeCount:number;commentCount:number;onLike:()=>void;onComment:()=>void;onShare:()=>void}) {
  const player = useVideoPlayer(reel.video_url, instance => { instance.loop = true; });
  useEffect(() => { if(active) player.play(); else player.pause(); return () => {player.pause();}; }, [active,player]);
  return <View style={{width:"100%",height,backgroundColor:"#000000",justifyContent:"center"}}>
    <VideoView player={player} style={{width:"100%",height:"100%"}} nativeControls={false} contentFit="cover"/>
    <View pointerEvents="none" style={{position:"absolute",left:18,right:82,bottom:Platform.OS==="android"?42:58}}>
      <Text style={{fontSize:15,fontWeight:"800",color:"#FFFFFF",textShadowColor:"#000000",textShadowRadius:5}}>{authorName}</Text>
      {reel.caption?.trim()?<Text numberOfLines={4} style={{fontSize:14,lineHeight:20,color:"#FFFFFF",marginTop:7,textShadowColor:"#000000",textShadowRadius:5}}>{reel.caption}</Text>:null}
      <Text style={{fontSize:11,color:"#FFFFFF",opacity:0.85,marginTop:9}}>Swipe up for next · Swipe down for previous</Text>
    </View>
    <View style={{position:"absolute",right:14,bottom:Platform.OS==="android"?112:128,alignItems:"center",gap:22}}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={liked?"Unlike Reel":"Like Reel"} onPress={onLike} style={{alignItems:"center",gap:4}}><MaterialCommunityIcons name={liked?"heart":"heart-outline"} size={31} color={liked?"#FF3B5C":"#FFFFFF"}/><Text style={{fontSize:12,fontWeight:"800",color:"#FFFFFF"}}>{likeCount}</Text></TouchableOpacity>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Comment on Reel" onPress={onComment} style={{alignItems:"center",gap:4}}><MaterialCommunityIcons name="comment-outline" size={29} color="#FFFFFF"/><Text style={{fontSize:12,fontWeight:"800",color:"#FFFFFF"}}>{commentCount}</Text></TouchableOpacity>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Share Reel" onPress={onShare} style={{alignItems:"center",gap:4}}><MaterialCommunityIcons name="share-outline" size={29} color="#FFFFFF"/><Text style={{fontSize:12,fontWeight:"800",color:"#FFFFFF"}}>Share</Text></TouchableOpacity>
    </View>
  </View>;
}

function VideoSurface({uri}:{uri:string}) {
  const player = useVideoPlayer(uri);
  return (
    <VideoView
      player={player}
      style={s.nativeVideo}
      nativeControls
      contentFit="contain"
      fullscreenOptions={{enable:true}}
    />
  );
}

function StoryVideoThumbnail({uri}:{uri:string}) {
  const player = useVideoPlayer(uri, instance => { instance.pause(); });
  return <VideoView player={player} style={s.storyCardImage} nativeControls={false} contentFit="cover"/>;
}

function StoryVideoSurface({uri}:{uri:string}) {
  const player = useVideoPlayer(uri, instance => { instance.loop = false; instance.play(); });
  return <VideoView player={player} style={{width:"100%",height:"100%"}} nativeControls={false} contentFit="contain"/>;
}

function SocialSkeleton() {
  return <View style={s.root} accessibilityLabel="Loading Social">
    <View style={s.header}>
      <View style={s.skeletonHeaderTitle} />
      <View style={s.skeletonMenu} />
    </View>
    <View style={s.iconNav}>
      {Array.from({ length: 5 }, (_, index) => <View key={index} style={s.skeletonNavIcon} />)}
    </View>
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={s.content}>
      <View style={s.skeletonComposer}>
        <View style={s.skeletonAvatar} />
        <View style={s.skeletonComposerField} />
      </View>
      {Array.from({ length: 4 }, (_, index) => <View key={index} style={s.skeletonPost}>
        <View style={s.skeletonPostHeader}>
          <View style={s.skeletonAvatar} />
          <View style={s.skeletonAuthor}>
            <View style={s.skeletonName} />
            <View style={s.skeletonTimestamp} />
          </View>
          <View style={s.skeletonMore} />
        </View>
        <View style={s.skeletonBodyLine} />
        <View style={[s.skeletonBodyLine, s.skeletonBodyLineShort]} />
        {index % 2 === 0 ? <View style={s.skeletonMedia} /> : null}
        <View style={s.skeletonReactions}>
          <View style={s.skeletonReaction} />
          <View style={s.skeletonReaction} />
          <View style={s.skeletonReaction} />
        </View>
      </View>)}
    </ScrollView>
  </View>;
}

function EndPostSkeleton() {
  const shimmerX = useRef(new Animated.Value(-180)).current;
  useEffect(() => {
    const animation = Animated.loop(Animated.timing(shimmerX, {
      toValue: Dimensions.get("window").width + 180,
      duration: 1350,
      useNativeDriver: true,
    }));
    animation.start();
    return () => animation.stop();
  }, [shimmerX]);

  return <View style={s.endSkeletonClip} accessibilityLabel="End of loaded posts">
    <View style={s.skeletonPost}>
      <View style={s.skeletonPostHeader}>
        <View style={s.skeletonAvatar} />
        <View style={s.skeletonAuthor}>
          <View style={s.skeletonName} />
          <View style={s.skeletonTimestamp} />
        </View>
        <View style={s.skeletonMore} />
      </View>
      <View style={s.skeletonBodyLine} />
      <View style={[s.skeletonBodyLine,s.skeletonBodyLineShort]} />
      <View style={s.skeletonMedia} />
      <View style={s.skeletonReactions}>
        <View style={s.skeletonReaction} />
        <View style={s.skeletonReaction} />
        <View style={s.skeletonReaction} />
      </View>
    </View>
    <Animated.View pointerEvents="none" style={[s.endSkeletonShimmer,{transform:[{translateX:shimmerX}]}]} />
  </View>;
}

function VoiceReplyPlayer({uri,outgoing=false}:{uri:string;outgoing?:boolean}) {
  const player = useAudioPlayer(null);
  const status = useAudioPlayerStatus(player);
  const [sourceLoaded,setSourceLoaded] = useState(false);
  const [playbackError,setPlaybackError] = useState("");
  const togglePlayback = async () => {
    setPlaybackError("");
    try {
      if (status.playing) {
        player.pause();
        return;
      }
      if (!sourceLoaded) {
        player.replace(uri);
        setSourceLoaded(true);
      }
      if (status.didJustFinish) await player.seekTo(0);
      player.play();
    } catch {
      setPlaybackError("Could not play this recording. Try again.");
    }
  };

  const duration = status.isLoaded && Number.isFinite(status.duration) ? Math.max(0,status.duration) : 0;
  const current = status.isLoaded && Number.isFinite(status.currentTime) ? Math.max(0,status.currentTime) : 0;
  const progress = duration > 0 ? Math.min(1,current/duration) : 0;
  const secondsLabel = (value:number) => Math.floor(value/60)>0 ? Math.floor(value/60)+":"+String(Math.floor(value%60)).padStart(2,"0") : Math.floor(value)+"s";
  return (
    <View style={[s.voicePlayer,outgoing?s.voicePlayerOutgoing:s.voicePlayerIncoming]}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={status.playing?"Pause voice comment":"Play voice comment"} disabled={status.isBuffering} onPress={()=>void togglePlayback()} style={s.voicePlayButton}>
        <MaterialCommunityIcons name={status.isBuffering?"loading":status.playing?"pause":"play"} size={20} color={outgoing?"#FFFFFF":"#1C1E21"}/>
      </TouchableOpacity>
      <View style={s.voiceWave}>
        {Array.from({length:18},(_,index)=>{
          const passed=index/18<=progress;
          const base=outgoing?"#FFFFFF":"#1C1E21";
          return <View key={index} style={[s.voiceWaveBar,{height:[6,10,13,8,15,10,17,8,12,16,9,14,7,13,10,16,8,11][index],backgroundColor:base,opacity:status.playing&&!passed?0.48:1}]}/>;
        })}
      </View>
      <Text style={[s.voiceDuration,outgoing&&s.voiceDurationOutgoing]}>{playbackError?"Error":status.isLoaded?secondsLabel(Math.max(0,duration-current)):status.isBuffering?"…":"Voice"}</Text>
    </View>
  );
}

function Action({title,onPress,disabled,secondary,icon,style}:{title:string;onPress:()=>void;disabled?:boolean;secondary?:boolean;icon?:string;style?:any}) {
  return <TouchableOpacity accessibilityRole="button" disabled={disabled} onPress={onPress} style={[s.button,style,secondary&&s.secondary,disabled&&{opacity:0.5}]}>{icon ? <MaterialCommunityIcons name={icon as any} size={17} color={secondary ? BLUE : "#FFFFFF"} /> : null}<Text style={[s.buttonText,secondary&&s.secondaryText]}>{title}</Text></TouchableOpacity>;
}
function FriendAction({onPress}:{onPress:()=>void}) { return <TouchableOpacity accessibilityRole="button" onPress={onPress} style={s.friendButton}><><MaterialCommunityIcons name="account-plus-outline" size={17} color={BLUE} /><Text style={s.friendButtonText}>Add Friend</Text></></TouchableOpacity>; }
const s=StyleSheet.create({
  root: {flex:1,minWidth:0,backgroundColor:"#FFFFFF"},
  storiesSection: {backgroundColor:"#FFFFFF",paddingTop:10,paddingBottom:12,borderBottomWidth:7,borderBottomColor:"#F0F2F5"},
  storiesTrack: {paddingHorizontal:12,gap:9},
  storyCard: {width:112,height:190,borderRadius:12,overflow:"hidden",backgroundColor:"#E4E6EB",position:"relative"},
  storyCardImage: {width:"100%",height:"100%"},
  storyCreateImage: {height:112,backgroundColor:"#D3E3FD"},
  storyCreateFallback: {flex:1,alignItems:"center",justifyContent:"center",backgroundColor:"#D3E3FD"},
  storyCreateInitial: {fontSize:40,fontWeight:"800",color:BLUE},
  storyCreateFooter: {height:58,position:"relative",backgroundColor:"#FFFFFF",alignItems:"center",justifyContent:"flex-end",paddingBottom:9},
  storyCreatePlus: {position:"absolute",top:-19,width:38,height:38,borderRadius:19,backgroundColor:BLUE,borderWidth:4,borderColor:"#FFFFFF",alignItems:"center",justifyContent:"center",zIndex:2,elevation:2},
  storyCreateLabel: {fontSize:12,fontWeight:"700",color:"#1F1F1F",marginTop:7},
  storyVideoPreview: {flex:1,alignItems:"center",justifyContent:"center",backgroundColor:"#1F2937"},
  storyCountBadge: {position:"absolute",top:9,left:9,minWidth:23,height:23,paddingHorizontal:6,borderRadius:12,backgroundColor:BLUE,borderWidth:2,borderColor:"#FFFFFF",alignItems:"center",justifyContent:"center"},
  storyCountText: {fontSize:10,fontWeight:"800",color:"#FFFFFF"},
  storyNameShade: {position:"absolute",left:0,right:0,bottom:0,minHeight:48,justifyContent:"flex-end",paddingHorizontal:9,paddingBottom:9,backgroundColor:"rgba(0,0,0,0.48)"},
  storyFriendName: {fontSize:12,fontWeight:"800",color:"#FFFFFF"},
  storyCreateOverlay: {position:"absolute",top:0,left:0,right:0,bottom:0,zIndex:100,elevation:100,backgroundColor:"rgba(0,0,0,0.62)",justifyContent:"center",padding:18},
  storyCreatePanel: {backgroundColor:"#FFFFFF",borderRadius:16,padding:14},
  storyCreateHeader: {flexDirection:"row",alignItems:"center",justifyContent:"space-between",marginBottom:12},
  storyCreateTitle: {fontSize:18,fontWeight:"800",color:"#1F1F1F"},
  storyPickedPreview: {height:280,backgroundColor:"#111827",borderRadius:10,overflow:"hidden",alignItems:"center",justifyContent:"center"},
  storyPickedMedia: {width:"100%",height:"100%"},
  storyPickedVideo: {alignItems:"center",justifyContent:"center",gap:8},
  storyPickedVideoText: {fontSize:13,fontWeight:"700",color:"#FFFFFF"},
  storyCaptionInput: {minHeight:46,borderWidth:1,borderColor:"#DADCE0",borderRadius:9,paddingHorizontal:12,marginTop:12,color:"#1F1F1F"},
  storyCreateActions: {flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:10,marginTop:12},
  storyChooseButton: {minHeight:44,flexDirection:"row",alignItems:"center",gap:6,paddingHorizontal:10},
  storyChooseText: {fontSize:12,fontWeight:"700",color:BLUE},
  storyPublishButton: {minHeight:44,backgroundColor:BLUE,borderRadius:9,alignItems:"center",justifyContent:"center",paddingHorizontal:18},
  storyPublishText: {fontSize:13,fontWeight:"800",color:"#FFFFFF"},
  storyViewer: {position:"absolute",top:0,left:0,right:0,bottom:0,zIndex:110,elevation:110,backgroundColor:"#050505",paddingTop:Platform.OS==="android"?32:48,paddingBottom:20},
  storyProgressRow: {flexDirection:"row",gap:4,paddingHorizontal:10,height:4},
  storyProgressTrack: {flex:1,height:3,borderRadius:2,backgroundColor:"rgba(255,255,255,0.35)",overflow:"hidden"},
  storyProgressFill: {height:3,width:"0%",backgroundColor:"#FFFFFF"},
  storyProgressDone: {width:"100%"},
  storyViewerHeader: {height:58,flexDirection:"row",alignItems:"center",gap:10,paddingHorizontal:14},
  storyViewerAvatar: {width:36,height:36,borderRadius:18},
  storyViewerAvatarFallback: {width:36,height:36,borderRadius:18,backgroundColor:BLUE,alignItems:"center",justifyContent:"center"},
  storyViewerAvatarText: {fontSize:15,fontWeight:"800",color:"#FFFFFF"},
  storyViewerMeta: {flex:1},
  storyViewerName: {fontSize:14,fontWeight:"800",color:"#FFFFFF"},
  storyViewerTime: {fontSize:10,color:"rgba(255,255,255,0.75)",marginTop:2},
  storyViewerClose: {width:42,height:42,alignItems:"center",justifyContent:"center"},
  storyViewerMedia: {flex:1,minHeight:0,justifyContent:"center",alignItems:"center"},
  storyViewerImage: {width:"100%",height:"100%"},
  storyTapZones: {position:"absolute",top:0,left:0,right:0,bottom:0,flexDirection:"row"},
  storyTapLeft: {width:"38%",height:"100%"},
  storyTapRight: {width:"62%",height:"100%"},
  storyViewerCaption: {position:"absolute",bottom:34,left:20,right:20,textAlign:"center",fontSize:15,lineHeight:21,color:"#FFFFFF",fontWeight:"600"},
  center: {flex:1,alignItems:"center",justifyContent:"center"},
  discoveryPage: {backgroundColor:"#F0F2F5",minHeight:"100%",paddingBottom:26},
  discoveryTopBar: {height:58,minHeight:58,flexDirection:"row",alignItems:"center",justifyContent:"space-between",paddingHorizontal:12,backgroundColor:"#FFFFFF",borderBottomWidth:1,borderBottomColor:"#E4E6EB"},
  discoveryBack: {flexDirection:"row",alignItems:"center",gap:5,minWidth:112},
  discoveryBackText: {fontSize:13,fontWeight:"700",color:"#1C1E21"},
  discoveryTopTitle: {fontSize:19,fontWeight:"900",color:"#1C1E21"},
  discoveryHeaderSpacer: {width:112},
  discoveryBanner: {margin:12,padding:16,borderRadius:12,backgroundColor:"#FFFFFF",borderWidth:1,borderColor:"#E4E6EB"},
  discoveryBannerIcon: {width:44,height:44,borderRadius:22,backgroundColor:"#E8F2FF",alignItems:"center",justifyContent:"center",marginBottom:10},
  discoveryBannerTitle: {fontSize:17,fontWeight:"900",color:"#1C1E21"},
  discoveryBannerCopy: {fontSize:12,lineHeight:18,color:"#4B5563",marginTop:6},
  discoveryPrimary: {minHeight:44,marginTop:13,borderRadius:8,backgroundColor:BLUE,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:7},
  discoveryPrimaryText: {fontSize:13,fontWeight:"800",color:"#FFFFFF"},
  discoveryBannerFoot: {fontSize:10,color:"#737B86",marginTop:8},
  discoveryPreviewPill: {alignSelf:"flex-start",paddingHorizontal:9,paddingVertical:6,borderRadius:14,backgroundColor:"#F0F2F5",marginTop:12},
  discoveryPreviewText: {fontSize:9,fontWeight:"900",color:"#65676B",letterSpacing:0.3},
  discoveryFilters: {paddingHorizontal:12,paddingVertical:3,gap:8},
  discoveryFilter: {minHeight:36,paddingHorizontal:14,borderRadius:18,backgroundColor:"#FFFFFF",borderWidth:1,borderColor:"#E4E6EB",alignItems:"center",justifyContent:"center"},
  discoveryFilterActive: {backgroundColor:"#E7F3FF",borderColor:"#B7D5F5"},
  discoveryFilterText: {fontSize:11,fontWeight:"700",color:"#4B5563"},
  discoveryFilterTextActive: {color:BLUE},
  discoverySectionTitle: {fontSize:17,fontWeight:"900",color:"#1C1E21",marginHorizontal:14,marginTop:17,marginBottom:10},
  discoverySectionHint: {fontSize:11,lineHeight:16,color:"#65676B",marginHorizontal:14,marginTop:-4,marginBottom:10},
  discoveryCard: {marginHorizontal:12,marginBottom:10,padding:14,borderRadius:12,backgroundColor:"#FFFFFF",borderWidth:1,borderColor:"#E4E6EB"},
  discoveryPersonRow: {flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:8},
  discoveryPersonMain: {flex:1,minWidth:0,flexDirection:"row",alignItems:"center",gap:10},
  discoveryAvatar: {width:42,height:42,borderRadius:21,backgroundColor:"#F0F2F5"},
  discoveryAvatarFallback: {width:42,height:42,borderRadius:21,backgroundColor:"#DCEBFA",alignItems:"center",justifyContent:"center"},
  discoveryAvatarInitial: {fontSize:16,fontWeight:"800",color:BLUE},
  discoveryPersonText: {flex:1,minWidth:0},
  discoveryPersonName: {fontSize:13,fontWeight:"800",color:"#1C1E21"},
  discoveryMeta: {fontSize:10,color:"#65676B",marginTop:3},
  discoveryRolePill: {paddingHorizontal:9,paddingVertical:5,borderRadius:13,backgroundColor:"#E8F2FF"},
  discoveryRoleText: {fontSize:10,fontWeight:"800",color:"#1769AA"},
  discoveryCardBody: {fontSize:13,lineHeight:19,color:"#344054",marginTop:11},
  discoveryPills: {flexDirection:"row",flexWrap:"wrap",gap:6,marginTop:10},
  discoveryTag: {paddingHorizontal:9,paddingVertical:5,borderRadius:13,backgroundColor:"#F0F2F5"},
  discoveryTagText: {fontSize:10,fontWeight:"700",color:"#4B5563",textTransform:"capitalize"},
  discoveryAction: {minHeight:40,marginTop:13,borderRadius:8,backgroundColor:BLUE,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:7},
  discoveryActionText: {fontSize:12,fontWeight:"800",color:"#FFFFFF"},
  discoveryEmpty: {marginHorizontal:12,marginTop:8,paddingHorizontal:22,paddingVertical:28,borderRadius:12,backgroundColor:"#FFFFFF",borderWidth:1,borderColor:"#E4E6EB",alignItems:"center"},
  discoveryEmptyTitle: {fontSize:14,fontWeight:"900",color:"#1C1E21",marginTop:10},
  discoveryEmptyCopy: {fontSize:12,lineHeight:18,color:"#65676B",textAlign:"center",marginTop:6},
  discoveryEmptyLink: {fontSize:12,fontWeight:"800",color:BLUE,marginTop:12},
  discoveryGrantHead: {flexDirection:"row",alignItems:"center",gap:10},
  discoveryGrantIcon: {width:42,height:42,borderRadius:12,backgroundColor:"#E8F2FF",alignItems:"center",justifyContent:"center"},
  discoveryCardTitle: {fontSize:15,fontWeight:"900",color:"#1C1E21",flex:1},
  discoverySoonPill: {paddingHorizontal:8,paddingVertical:5,borderRadius:12,backgroundColor:"#F0F2F5"},
  discoverySoonText: {fontSize:9,fontWeight:"800",color:"#65676B"},
  discoveryGrantEligibility: {fontSize:11,lineHeight:16,color:"#65676B",marginTop:9},
  discoveryGrantFooter: {flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:8,marginTop:12},
  discoveryGrantActions: {flexDirection:"row",alignItems:"center",gap:6},
  discoveryDetailsButton: {minHeight:34,flexDirection:"row",alignItems:"center",gap:3,paddingHorizontal:8},
  discoveryDetailsText: {fontSize:11,fontWeight:"800",color:BLUE},
  discoveryCover: {width:"100%",height:150,borderRadius:9,backgroundColor:"#E4E6EB",marginBottom:12},
  discoveryCoverFallback: {width:"100%",height:112,borderRadius:9,backgroundColor:"#E8EEF6",alignItems:"center",justifyContent:"center",marginBottom:12},
  discoverySmallAvatar: {width:28,height:28,borderRadius:14,backgroundColor:"#F0F2F5"},
  discoverySmallAvatarFallback: {width:28,height:28,borderRadius:14,backgroundColor:"#DCEBFA",alignItems:"center",justifyContent:"center"},
  discoveryGoal: {fontSize:11,fontWeight:"800",color:"#475467",marginTop:10},
  discoveryCardActions: {flexDirection:"row",alignItems:"center",gap:8,marginTop:10},
  discoveryActionHalf: {flex:1,minWidth:0,marginTop:0,paddingHorizontal:6},
  discoveryCloseAction: {backgroundColor:"#667085"},
  discoveryActivePill: {backgroundColor:"#E7F7EF"},
  discoveryProgressTrack: {height:8,borderRadius:5,backgroundColor:"#E4E6EB",overflow:"hidden",marginTop:8},
  discoveryProgressFill: {height:8,borderRadius:5,backgroundColor:BLUE},
  socialFeatureModalOverlay: {position:"absolute",top:0,left:0,right:0,bottom:0,zIndex:120,elevation:120,justifyContent:"flex-end"},
  socialFeatureModalBackdrop: {position:"absolute",top:0,left:0,right:0,bottom:0,backgroundColor:"rgba(0,0,0,0.5)"},
  socialFeatureModalPanel: {maxHeight:"92%",backgroundColor:"#FFFFFF",borderTopLeftRadius:28,borderTopRightRadius:28,paddingHorizontal:18,paddingTop:10,paddingBottom:24},
  socialFeatureModalHandle: {width:38,height:4,borderRadius:2,backgroundColor:"#D0D5DD",alignSelf:"center",marginBottom:12},
  socialFeatureModalHeader: {flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:10,marginBottom:10},
  socialFeatureModalTitle: {flex:1,fontSize:19,fontWeight:"900",color:"#1C1E21"},
  socialFeatureModalClose: {width:36,height:36,borderRadius:18,backgroundColor:"#F0F2F5",alignItems:"center",justifyContent:"center"},
  socialFeatureModalHint: {fontSize:11,lineHeight:16,color:"#667085",marginBottom:8},
  socialFeatureLabel: {fontSize:12,fontWeight:"800",color:"#344054",marginTop:13,marginBottom:6},
  socialFeatureInput: {width:"100%",minHeight:46,borderWidth:1,borderColor:"#D0D5DD",borderRadius:9,paddingHorizontal:12,paddingVertical:10,color:"#1C1E21",fontSize:13,backgroundColor:"#FFFFFF"},
  socialFeatureTextarea: {minHeight:104,textAlignVertical:"top"},
  socialFeaturePills: {flexDirection:"row",flexWrap:"wrap",gap:7,marginTop:3},
  socialFeatureInline: {flexDirection:"row",alignItems:"center",gap:8},
  socialFeatureSubmit: {minHeight:47,alignItems:"center",justifyContent:"center",borderRadius:9,backgroundColor:BLUE,marginTop:20,marginBottom:8},
  socialFeatureSubmitText: {fontSize:13,fontWeight:"900",color:"#FFFFFF"},
  socialFeatureUpload: {minHeight:54,flexDirection:"row",alignItems:"center",gap:10,paddingHorizontal:12,borderWidth:1,borderStyle:"dashed",borderColor:"#9DBBE1",borderRadius:10,backgroundColor:"#F5F9FF",marginTop:8},
  socialFeatureUploadText: {flex:1,fontSize:12,fontWeight:"700",color:BLUE},
  socialFeatureCoverPreview: {width:"100%",height:150,borderRadius:10,marginTop:10,backgroundColor:"#E4E6EB"},
  discoveryListingHead: {flexDirection:"row",alignItems:"center",gap:11},
  discoveryListingIcon: {width:52,height:52,borderRadius:12,backgroundColor:"#F0F2F5"},
  discoveryListingFallback: {width:52,height:52,borderRadius:12,backgroundColor:"#E8F2FF",alignItems:"center",justifyContent:"center"},
  investorContent: {width:"100%",maxWidth:680,alignSelf:"center",minWidth:0,paddingHorizontal:14,paddingTop:12,paddingBottom:28},
  investorPageTitle: {fontSize:23,fontWeight:"900",color:"#1C1E21",marginBottom:10},
  investorNotice: {flexDirection:"row",alignItems:"flex-start",gap:9,padding:11,borderRadius:10,backgroundColor:"#EFF6FF",borderWidth:1,borderColor:"#D9E9FA"},
  investorNoticeText: {flex:1,fontSize:11,lineHeight:16,color:"#315B87"},
  investorTabs: {flexDirection:"row",gap:4,marginTop:14,marginBottom:12,padding:4,borderRadius:10,backgroundColor:"#E4E6EB"},
  investorTab: {flex:1,minHeight:40,alignItems:"center",justifyContent:"center",paddingHorizontal:4,borderRadius:8},
  investorTabActive: {backgroundColor:"#FFFFFF",elevation:1,shadowColor:"#000000",shadowOpacity:0.08,shadowRadius:3,shadowOffset:{width:0,height:1}},
  investorTabText: {fontSize:12,fontWeight:"700",color:"#65676B"},
  investorTabTextActive: {color:"#1C1E21"},
  investorPublishButton: {minHeight:46,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:7,borderRadius:9,backgroundColor:BLUE,marginBottom:16},
  investorPublishButtonText: {fontSize:14,fontWeight:"800",color:"#FFFFFF"},
  investorSectionTitle: {fontSize:17,fontWeight:"800",color:"#1C1E21",marginBottom:10},
  investorOpportunityCard: {padding:14,marginBottom:11,borderRadius:12,backgroundColor:"#FFFFFF",borderWidth:1,borderColor:"#E4E6EB",elevation:1,shadowColor:"#000000",shadowOpacity:0.04,shadowRadius:4,shadowOffset:{width:0,height:1}},
  investorCardTop: {flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:8,marginBottom:12},
  investorIdentity: {flex:1,minWidth:0,flexDirection:"row",alignItems:"center",gap:10},
  investorAvatar: {width:42,height:42,borderRadius:21,backgroundColor:"#F0F2F5"},
  investorAvatarFallback: {width:42,height:42,borderRadius:21,backgroundColor:"#DCEBFA",alignItems:"center",justifyContent:"center"},
  investorAvatarInitial: {fontSize:17,fontWeight:"800",color:BLUE},
  investorIdentityText: {flex:1,minWidth:0},
  investorFounderName: {fontSize:13,fontWeight:"800",color:"#1C1E21"},
  investorPostedMeta: {fontSize:10,color:"#8A8D91",marginTop:2},
  investorStatusBadge: {paddingHorizontal:10,paddingVertical:5,borderRadius:14,backgroundColor:"#E7F7EF"},
  investorStatusText: {fontSize:10,fontWeight:"800",color:"#16865A"},
  investorPausedBadge: {backgroundColor:"#FFF3DF"},
  investorPausedText: {color:"#A86512"},
  investorOpportunityTitle: {fontSize:16,fontWeight:"900",color:"#1C1E21",lineHeight:21},
  investorPills: {flexDirection:"row",flexWrap:"wrap",gap:7,marginTop:9},
  investorCategoryPill: {paddingHorizontal:9,paddingVertical:5,borderRadius:14,backgroundColor:"#E8F2FF"},
  investorCategoryText: {fontSize:10,fontWeight:"700",color:"#1769AA",textTransform:"capitalize"},
  investorStagePill: {paddingHorizontal:9,paddingVertical:5,borderRadius:14,backgroundColor:"#F0F2F5"},
  investorStageText: {fontSize:10,fontWeight:"700",color:"#555D68",textTransform:"capitalize"},
  investorOpportunityDescription: {fontSize:12,lineHeight:18,color:"#4B5563",marginTop:10},
  investorTargetBox: {padding:11,borderRadius:9,backgroundColor:"#F5F9FF",marginTop:12},
  investorTargetLabel: {fontSize:10,fontWeight:"700",color:"#65676B"},
  investorTargetValue: {fontSize:17,fontWeight:"900",color:"#1459A6",marginTop:3},
  investorUseOfFunds: {fontSize:11,lineHeight:16,color:"#65676B",marginTop:8},
  investorCardActions: {flexDirection:"row",gap:8,marginTop:14},
  investorSecondaryAction: {flex:1,minHeight:40,borderRadius:8,borderWidth:1,borderColor:"#D0D5DD",alignItems:"center",justifyContent:"center"},
  investorSecondaryActionText: {fontSize:12,fontWeight:"800",color:"#344054"},
  investorCloseAction: {flex:1,minHeight:40,borderRadius:8,backgroundColor:"#FFF1F0",alignItems:"center",justifyContent:"center"},
  investorCloseActionText: {fontSize:12,fontWeight:"800",color:"#B42318"},
  investorConnectAction: {flex:1,minHeight:40,borderRadius:8,backgroundColor:BLUE,alignItems:"center",justifyContent:"center",paddingHorizontal:10},
  investorConnectActionText: {fontSize:12,fontWeight:"800",color:"#FFFFFF"},
  investorDirectoryCard: {padding:14,marginBottom:10,borderRadius:12,backgroundColor:"#FFFFFF",borderWidth:1,borderColor:"#E4E6EB"},
  investorDirectoryIdentity: {flexDirection:"row",alignItems:"center",gap:11},
  investorDirectoryAvatar: {width:48,height:48,borderRadius:24,backgroundColor:"#F0F2F5"},
  investorDirectoryAvatarFallback: {width:48,height:48,borderRadius:24,backgroundColor:"#EAE5FA",alignItems:"center",justifyContent:"center"},
  investorDirectoryName: {fontSize:14,fontWeight:"800",color:"#1C1E21"},
  investorDirectoryHeadline: {fontSize:11,color:"#475467",marginTop:3},
  investorDirectoryMeta: {fontSize:10,color:"#777F89",marginTop:3},
  investorDirectoryActions: {flexDirection:"row",alignItems:"center",gap:8,marginTop:12},
  investorViewProfile: {minHeight:40,paddingHorizontal:13,borderRadius:8,borderWidth:1,borderColor:"#D0D5DD",alignItems:"center",justifyContent:"center"},
  investorViewProfileText: {fontSize:11,fontWeight:"700",color:"#344054"},
  investorEmptyCard: {alignItems:"center",paddingHorizontal:24,paddingVertical:28,borderRadius:12,backgroundColor:"#FFFFFF",borderWidth:1,borderColor:"#E4E6EB"},
  investorEmptyTitle: {fontSize:14,fontWeight:"800",color:"#1C1E21",marginTop:10},
  investorEmptyText: {fontSize:12,lineHeight:18,textAlign:"center",color:"#65676B",marginTop:5},
  investorEmptyLink: {marginTop:12,padding:8},
  investorEmptyLinkText: {fontSize:12,fontWeight:"800",color:BLUE},
  investorFormCard: {padding:15,borderRadius:12,backgroundColor:"#FFFFFF",borderWidth:1,borderColor:"#E4E6EB"},
  investorFormIntro: {fontSize:12,lineHeight:18,color:"#65676B",marginTop:-3,marginBottom:8},
  investorFieldLabel: {fontSize:12,fontWeight:"800",color:"#344054",marginTop:13,marginBottom:6},
  investorFieldInput: {width:"100%",minHeight:46,borderRadius:9,borderWidth:1,borderColor:"#D0D5DD",paddingHorizontal:12,paddingVertical:10,color:"#1C1E21",fontSize:13,backgroundColor:"#FFFFFF"},
  investorBioInput: {minHeight:104,textAlignVertical:"top"},
  investorChoiceRow: {flexDirection:"row",flexWrap:"wrap",gap:8},
  investorChoicePill: {minHeight:36,paddingHorizontal:15,borderRadius:20,borderWidth:1,borderColor:"#D0D5DD",backgroundColor:"#FFFFFF",alignItems:"center",justifyContent:"center"},
  investorChoicePillActive: {backgroundColor:"#E8F2FF",borderColor:BLUE},
  investorChoiceText: {fontSize:12,fontWeight:"700",color:"#475467"},
  investorChoiceTextActive: {color:BLUE},
  investorModalOverlay: {position:"absolute",top:0,left:0,right:0,bottom:0,zIndex:90,justifyContent:"flex-end"},
  investorModalBackdrop: {position:"absolute",top:0,left:0,right:0,bottom:0,backgroundColor:"rgba(0,0,0,0.5)"},
  investorPublishSheet: {maxHeight:"92%",backgroundColor:"#FFFFFF",borderTopLeftRadius:20,borderTopRightRadius:20,paddingTop:10,paddingHorizontal:18,paddingBottom:20},
  investorModalHandle: {width:38,height:4,borderRadius:2,backgroundColor:"#D0D5DD",alignSelf:"center",marginBottom:12},
  investorModalHeader: {flexDirection:"row",alignItems:"center",justifyContent:"space-between",marginBottom:8},
  investorModalTitle: {fontSize:19,fontWeight:"900",color:"#1C1E21"},
  investorModalClose: {width:36,height:36,borderRadius:18,backgroundColor:"#F0F2F5",alignItems:"center",justifyContent:"center"},
  investorPublishForm: {paddingBottom:14},
  investorPublishSubmit: {minHeight:46,alignItems:"center",justifyContent:"center",borderRadius:9,backgroundColor:BLUE,marginTop:20},
  investorPublishSubmitDisabled: {opacity:0.5},
  investorPublishSubmitText: {fontSize:13,fontWeight:"800",color:"#FFFFFF"},
  investorModalDisclaimer: {fontSize:10,lineHeight:15,textAlign:"center",color:"#777F89",marginTop:10},
  investorCard: {width:"100%",minWidth:0,alignSelf:"stretch",backgroundColor:"#FFFFFF",borderWidth:1,borderColor:"#DADCE0",borderRadius:14,padding:14,marginBottom:12},
  header: {minHeight:58,paddingHorizontal:16,paddingVertical:7,flexDirection:"row",justifyContent:"space-between",alignItems:"center",backgroundColor:"#FFFFFF"},
  headerTitle: {fontSize:25,fontWeight:"800",color:BLUE,letterSpacing:-0.5},
  headerActions: {flexDirection:"row",alignItems:"center",gap:9},
  headerActionButton: {width:38,height:38,borderRadius:19,alignItems:"center",justifyContent:"center",backgroundColor:"#E4E6EB"},
  menuButton: {width:40,height:40,alignItems:"center",justifyContent:"center"},
  menuGlyph: {fontSize:29,color:"#666666",lineHeight:34},
  iconNav: {height:58,flexDirection:"row",alignItems:"stretch",justifyContent:"space-evenly",borderBottomWidth:1,borderBottomColor:"#D8D8D8",paddingHorizontal:8},
  iconNavItem: {flex:1,minWidth:0,alignItems:"center",justifyContent:"center",position:"relative"},
  iconNavItemActive: {},
  navGlyph: {fontSize:20,color:"#666666",lineHeight:24},
  navGlyphActive: {color:BLUE},
  navBadge: {position:"absolute",top:3,right:"22%",minWidth:18,height:18,borderRadius:9,backgroundColor:BLUE,alignItems:"center",justifyContent:"center",paddingHorizontal:4},
  navBadgeText: {color:"#FFFFFF",fontSize:11,fontWeight:"800"},
  moreMenuOverlay: {position:"absolute",top:0,left:0,right:0,bottom:0,zIndex:60,elevation:30},
  moreMenuBackdrop: {position:"absolute",top:0,left:0,right:0,bottom:0,backgroundColor:"rgba(0,0,0,0.28)"},
  moreMenu: {position:"absolute",right:16,top:72,zIndex:61,elevation:31,minWidth:238,backgroundColor:"#FFFFFF",borderWidth:1,borderColor:"#E4E6EB",borderRadius:24,paddingHorizontal:8,paddingVertical:7,shadowColor:"#000000",shadowOpacity:0.16,shadowRadius:14,shadowOffset:{width:0,height:6}},
  moreMenuRow: {height:48,minHeight:48,flexDirection:"row",alignItems:"center",gap:12,paddingHorizontal:8,borderRadius:14},
  moreMenuIconBadge: {width:34,height:34,borderRadius:17,backgroundColor:"#F0F2F5",alignItems:"center",justifyContent:"center"},
  moreMenuText: {flex:1,fontSize:14,color:"#1C1E21",fontWeight:"700"},
  moreMenuSoon: {paddingHorizontal:7,paddingVertical:4,borderRadius:10,backgroundColor:"#F0F2F5"},
  moreMenuSoonText: {fontSize:9,fontWeight:"800",color:"#65676B"},
  moreMenuDivider: {height:1,backgroundColor:"#E4E6EB",marginHorizontal:8,marginVertical:5},
  title: {fontSize:22,fontWeight:"800",color:"#1F1F1F"},
  link: {color:BLUE,fontWeight:"700",fontSize:12},
  detailComposer: {paddingHorizontal:10,paddingTop:7,paddingBottom:8,borderTopWidth:1,borderColor:"#E4E6EB",backgroundColor:"#FFFFFF"},
  detailCommentImagePreview: {flexDirection:"row",alignItems:"center",gap:8,paddingBottom:6},
  detailCommentImagePreviewImage: {width:48,height:48,borderRadius:7,backgroundColor:"#F0F2F5"},
  detailComposerSendDisabled: {width:40,height:40,borderRadius:20,alignItems:"center",justifyContent:"center",backgroundColor:"transparent",opacity:0.55},
  detailComposerRow: {minHeight:48,flexDirection:"row",alignItems:"center",gap:7},
  detailComposerIcon: {width:30,height:42,alignItems:"center",justifyContent:"center"},
  detailComposerPill: {flex:1,minWidth:0,minHeight:40,borderRadius:20,backgroundColor:"#F0F2F5",justifyContent:"center",paddingHorizontal:13},
  detailComposerInput: {fontSize:14,color:"#1C1E21",paddingVertical:8},
  detailComposerSend: {width:40,height:40,borderRadius:20,alignItems:"center",justifyContent:"center",backgroundColor:"#E7F0FF"},
  discussionHeader: {minHeight:62,flexDirection:"row",alignItems:"center",gap:10,paddingHorizontal:12,backgroundColor:"#FFFFFF",borderBottomWidth:1,borderBottomColor:"#DADCE0"},
  postingHeader: {minHeight:62,flexDirection:"row",alignItems:"center",justifyContent:"space-between",paddingHorizontal:12,backgroundColor:"#FFFFFF",borderBottomWidth:1,borderBottomColor:"#DADCE0"},
  postingHeaderTitle: {flex:1,fontSize:19,fontWeight:"800",color:"#1F1F1F",textAlign:"center"},
  postingPage: {flex:1,minHeight:Dimensions.get("window").height*0.65,paddingHorizontal:16,paddingTop:16,paddingBottom:24,backgroundColor:"#FFFFFF"},
  postingIdentity: {flexDirection:"row",alignItems:"center",gap:10,marginBottom:18},
  postingAuthor: {fontSize:14,fontWeight:"800",color:"#1C1E21"},
  postingVisibility: {fontSize:11,color:"#65676B",marginTop:3},
  postingInput: {minHeight:170,maxHeight:300,fontSize:18,lineHeight:26,color:"#1C1E21",textAlignVertical:"top",padding:0},
  postingCounter: {fontSize:11,color:"#777F89",textAlign:"right",marginTop:8},
  postingMediaPreview: {height:230,marginTop:14,borderRadius:12,backgroundColor:"#F0F2F5",overflow:"hidden",justifyContent:"center"},
  postingPreviewImage: {width:"100%",height:"100%"},
  postingVideoPreview: {flex:1,alignItems:"center",justifyContent:"center",gap:8},
  postingVideoName: {fontSize:12,color:"#475467"},
  postingRemoveMedia: {position:"absolute",top:8,right:8,width:34,height:34,borderRadius:17,backgroundColor:"rgba(0,0,0,0.55)",alignItems:"center",justifyContent:"center"},
  postingTools: {marginTop:18,paddingVertical:14,borderTopWidth:1,borderBottomWidth:1,borderColor:"#E4E6EB"},
  postingTool: {minHeight:42,flexDirection:"row",alignItems:"center",gap:10},
  postingToolText: {fontSize:13,fontWeight:"700",color:"#344054"},
  postingPublish: {minHeight:48,borderRadius:9,backgroundColor:BLUE,alignItems:"center",justifyContent:"center",marginTop:20},
  postingPublishDisabled: {opacity:0.45},
  postingPublishText: {fontSize:14,fontWeight:"800",color:"#FFFFFF"},
  discussionBack: {width:44,height:44,alignItems:"center",justifyContent:"center"},
  discussionTitle: {fontSize:17,fontWeight:"800",color:"#1F1F1F"},
  discussionSubtitle: {fontSize:11,color:"#444746",marginTop:2},
  discussionComposer: {paddingHorizontal:12,paddingTop:10,paddingBottom:Platform.OS==="android"?12:18,backgroundColor:"#FFFFFF",borderTopWidth:1,borderTopColor:"#DADCE0",gap:8},
  discussionInput: {minHeight:48,maxHeight:110,borderRadius:18,backgroundColor:"#F2F4F7",paddingHorizontal:14,paddingVertical:10,fontSize:14,color:"#1F1F1F"},
  discussionComposerActions: {flexDirection:"row",alignItems:"center",justifyContent:"space-between"},
  discussionTool: {minHeight:40,flexDirection:"row",alignItems:"center",gap:5,paddingHorizontal:8},
  discussionSend: {minHeight:42,borderRadius:22,backgroundColor:BLUE,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:7,paddingHorizontal:16},
  discussionSendDisabled: {opacity:0.45},
  discussionSendText: {fontSize:13,fontWeight:"700",color:"#FFFFFF"},
  backButton: {minHeight:44,alignSelf:"flex-start",flexDirection:"row",alignItems:"center",gap:6,paddingRight:12},
  messagesKeyboardHost: {flex:1},
  content: {padding:0,paddingBottom:36,backgroundColor:"#F0F2F5"},
  focusedContent: {flexGrow:1,backgroundColor:"#FFFFFF"},
  messagesContent: {flexGrow:1,paddingBottom:0},
  card: {backgroundColor:"transparent",borderRadius:0,padding:0,paddingBottom:14,marginBottom:14,borderBottomWidth:1,borderColor:"#DADCE0"},
  section: {fontSize:15,fontWeight:"800",color:"#1F1F1F",marginBottom:8},
  copy: {fontSize:12,color:"#1F1F1F",lineHeight:19,marginTop:6},
  muted: {fontSize:10,color:"#444746",marginTop:3},
  composer: {minHeight:64,paddingHorizontal:14,paddingVertical:9,flexDirection:"row",alignItems:"center",gap:10,backgroundColor:"#FFFFFF"},
  composerAvatar: {width:40,height:40,borderRadius:20,resizeMode:"cover",borderWidth:1,borderColor:"#E4E6EB"},
  composerAvatarFallback: {width:40,height:40,borderRadius:20,backgroundColor:"#D3E3FD",borderWidth:1,borderColor:"#E4E6EB",alignItems:"center",justifyContent:"center"},
  composerAvatarText: {fontSize:13,fontWeight:"800",color:BLUE},
  composerPrompt: {flex:1,minWidth:0,height:40,minHeight:40,borderWidth:0,borderRadius:999,justifyContent:"center",paddingHorizontal:15,backgroundColor:"#F0F2F5"},
  composerPromptText: {fontSize:14,color:"#65676B"},
  composerPhotoButton: {width:48,minHeight:44,alignItems:"center",justifyContent:"center",gap:0},
  composerPhotoLabel: {fontSize:10,fontWeight:"600",color:"#31A24C",marginTop:1},
  composerExpanded: {paddingHorizontal:24,paddingVertical:16,borderBottomWidth:1,borderBottomColor:"#E5E5E5"},
  composerInput: {minHeight:88,maxHeight:150,borderWidth:1,borderColor:"#E0E0E0",borderRadius:8,padding:14,fontSize:16,color:"#1F1F1F",textAlignVertical:"top"},
  composerActions: {flexDirection:"row",alignItems:"center",gap:10,flexWrap:"wrap",marginTop:10},
  feedPost: {width:"100%",alignSelf:"stretch",paddingTop:8,paddingBottom:7,marginBottom:7,borderBottomWidth:0,backgroundColor:"#FFFFFF"},
  focusedFeedPost: {flexGrow:1,marginBottom:0,paddingBottom:0},
  focusedCommentsArea: {flexGrow:1,minHeight:180,backgroundColor:"#FFFFFF",paddingHorizontal:10,paddingTop:8,paddingBottom:14},
  focusedCommentsEmpty: {minHeight:140,alignItems:"center",justifyContent:"center",paddingHorizontal:22},
  focusedCommentsEmptyText: {fontSize:13,color:"#65676B",textAlign:"center"},
  focusedPostImage: {width:"100%",height:360,alignSelf:"stretch",marginTop:12,backgroundColor:"#F0F2F5"},
  postHeader: {flexDirection:"row",alignItems:"center",paddingHorizontal:14,minHeight:52},
  postAuthorTap: {flex:1,flexDirection:"row",alignItems:"center",gap:10},
  postAvatar: {width:40,height:40,borderRadius:20,backgroundColor:"#F0F0F0"},
  postAvatarFallback: {width:40,height:40,borderRadius:20,backgroundColor:"#D3E3FD",alignItems:"center",justifyContent:"center"},
  postAvatarText: {fontSize:18,fontWeight:"800",color:BLUE},
  postAuthorMeta: {flex:1},
  postAuthorName: {fontSize:14,fontWeight:"700",color:"#1F1F1F"},
  postTimestamp: {fontSize:12,color:"#65676B",marginTop:2},
  postMore: {width:44,height:44,alignItems:"center",justifyContent:"center"},
  postMoreGlyph: {fontSize:19,color:"#666666",fontWeight:"800",letterSpacing:2},
  postMenu: {alignSelf:"flex-end",marginRight:14,marginTop:4,minWidth:190,padding:7,backgroundColor:"#FFFFFF",borderWidth:1,borderColor:"#E4E6EB",borderRadius:20,shadowColor:"#000000",shadowOpacity:0.12,shadowRadius:12,shadowOffset:{width:0,height:4},elevation:6},
  postMenuText: {fontSize:13,fontWeight:"600",color:"#1C1E21"},
  postBody: {fontSize:15,color:"#1C1E21",lineHeight:22,paddingHorizontal:14,paddingTop:8,paddingBottom:10},
  reactionBar: {flexDirection:"row",gap:8,paddingHorizontal:10,paddingTop:8,paddingBottom:6,borderTopWidth:0},
  reactionButton: {flex:1,minWidth:0,minHeight:36,borderRadius:999,backgroundColor:"#F0F2F5",alignItems:"center",justifyContent:"center",flexDirection:"row",gap:5,paddingHorizontal:2},
  reactionGlyph: {fontSize:19,color:"#65676B"},
  reactionGlyphActive: {color:BLUE},
  reactionLabel: {fontSize:12,fontWeight:"700",color:"#65676B"},
  reactionCount: {fontSize:11,color:"#65676B"},
  input: {width:"100%",minWidth:0,alignSelf:"stretch",minHeight:44,borderWidth:1,borderColor:"#DADCE0",borderRadius:9,paddingHorizontal:12,paddingVertical:9,color:"#1F1F1F",marginTop:8,backgroundColor:"#FFFFFF",fontSize:14},
  searchScreen: {flex:1,backgroundColor:"#FFFFFF"},
  searchTopBar: {minHeight:62,flexDirection:"row",alignItems:"center",gap:8,paddingHorizontal:10,backgroundColor:"#FFFFFF"},
  searchBack: {width:38,height:42,alignItems:"center",justifyContent:"center"},

  searchField: {flex:1,minWidth:0,maxWidth:640,alignSelf:"center",minHeight:42,flexDirection:"row",alignItems:"center",gap:8,borderWidth:0,borderRadius:999,backgroundColor:"#F0F2F5",paddingHorizontal:13,marginTop:0},
  searchDiscovery: {paddingBottom:24},
  searchSectionHeading: {minHeight:44,flexDirection:"row",alignItems:"center",justifyContent:"space-between",paddingHorizontal:16},
  searchSectionTitle: {fontSize:18,fontWeight:"800",color:"#1C1E21"},
  searchSeeAllText: {fontSize:13,fontWeight:"700",color:BLUE},
  searchEmptyHint: {fontSize:13,color:"#65676B",paddingHorizontal:16,paddingVertical:12},
  recentSearchRow: {minHeight:62,flexDirection:"row",alignItems:"center",paddingLeft:16,paddingRight:10},
  recentSearchMain: {flex:1,minWidth:0,flexDirection:"row",alignItems:"center",gap:12},
  recentSearchClock: {width:42,height:42,borderRadius:21,backgroundColor:"#F0F2F5",alignItems:"center",justifyContent:"center"},
  recentSearchAvatar: {width:42,height:42,borderRadius:21,backgroundColor:"#D3E3FD",alignItems:"center",justifyContent:"center"},
  recentSearchAvatarText: {fontSize:16,fontWeight:"800",color:BLUE},
  recentSearchText: {flex:1,minWidth:0},
  recentSearchLabel: {fontSize:14,fontWeight:"700",color:"#1C1E21"},
  recentSearchSubtitle: {fontSize:11,color:"#65676B",marginTop:2},
  recentSearchRemove: {width:42,height:42,alignItems:"center",justifyContent:"center"},
  searchDivider: {height:1,backgroundColor:"#E4E6EB",marginHorizontal:16,marginVertical:10},
  searchAdButtons: {flexDirection:"row",alignItems:"center",gap:7,marginTop:9},
  searchAdPrimary: {flex:1,minHeight:34,borderRadius:7,backgroundColor:BLUE,alignItems:"center",justifyContent:"center",paddingHorizontal:5},
  searchAdPrimaryText: {fontSize:10,fontWeight:"800",color:"#FFFFFF"},
  searchAdHide: {flex:1,minHeight:34,borderRadius:7,backgroundColor:"#F0F2F5",alignItems:"center",justifyContent:"center",paddingHorizontal:5},
  searchAdHideText: {fontSize:10,fontWeight:"700",color:"#344054"},
  searchAdsSeeAll: {minHeight:40,marginHorizontal:16,marginTop:9,borderRadius:8,backgroundColor:"#F0F2F5",alignItems:"center",justifyContent:"center"},
  searchAdsSeeAllText: {fontSize:13,fontWeight:"700",color:"#1C1E21"},
  recommendedAppRow: {minHeight:68,flexDirection:"row",alignItems:"center",paddingHorizontal:16,gap:10},
  recommendedAppMain: {flex:1,minWidth:0,flexDirection:"row",alignItems:"center",gap:12},
  recommendedAppIcon: {width:48,height:48,borderRadius:12,backgroundColor:"#F0F2F5",alignItems:"center",justifyContent:"center",overflow:"hidden",borderWidth:1,borderColor:"#E4E6EB"},
  recommendedAppImage: {width:"100%",height:"100%",borderRadius:12},
  recommendedAppText: {flex:1,minWidth:0},
  recommendedAppName: {fontSize:14,fontWeight:"800",color:"#1C1E21"},
  recommendedAppMeta: {fontSize:11,color:"#65676B",marginTop:3},
  recommendedAppMore: {width:38,height:42,alignItems:"center",justifyContent:"center"},
  searchAdsSection: {marginTop:18,marginBottom:8},
  searchAdsHeading: {paddingHorizontal:16,flexDirection:"row",alignItems:"center",justifyContent:"space-between",marginBottom:9},
  searchAdsTitle: {fontSize:15,fontWeight:"900",color:"#1F1F1F"},
  searchAdsMeta: {fontSize:10,fontWeight:"700",color:"#444746"},
  searchAdsTrack: {paddingHorizontal:20},
  searchAdCard: {paddingRight:0},
  searchAdTap: {overflow:"hidden",borderRadius:14,backgroundColor:"#FFFFFF",borderWidth:1,borderColor:"#DADCE0"},
  searchAdImage: {width:"100%",height:148,backgroundColor:"#D3E3FD"},
  searchAdImageFallback: {width:"100%",height:112,backgroundColor:"#D3E3FD",alignItems:"center",justifyContent:"center"},
  searchAdCopy: {padding:13},
  searchAdBadge: {fontSize:9,fontWeight:"900",letterSpacing:0.8,color:BLUE},
  searchAdHeadline: {fontSize:16,fontWeight:"900",color:"#1F1F1F",marginTop:5},
  searchAdBody: {fontSize:12,color:"#444746",lineHeight:17,marginTop:5},
  searchAdAction: {alignSelf:"flex-start",minHeight:38,flexDirection:"row",alignItems:"center",gap:7,paddingHorizontal:13,marginTop:10,borderRadius:8,backgroundColor:BLUE},
  searchAdActionText: {fontSize:12,fontWeight:"800",color:"#FFFFFF"},
  searchAdDots: {flexDirection:"row",justifyContent:"center",alignItems:"center",gap:6,marginTop:10},
  searchAdDot: {width:6,height:6,borderRadius:3,backgroundColor:"#DADCE0"},
  searchAdDotActive: {width:18,backgroundColor:BLUE},
  searchInput: {flex:1,minWidth:0,minHeight:44,paddingHorizontal:0,paddingVertical:8,marginTop:0,borderWidth:0,backgroundColor:"transparent",color:"#1F1F1F"},
  searchClear: {width:44,minHeight:44,alignItems:"center",justifyContent:"center"},
  searchResults: {width:"100%",maxWidth:640,alignSelf:"center",paddingHorizontal:16,overflow:"hidden"},
  searchGroup: {width:"100%",fontSize:23,fontWeight:"800",color:BLUE,marginTop:16,marginBottom:8,flexShrink:1},
  searchResult: {width:"100%",minWidth:0,alignSelf:"stretch",flexShrink:1,paddingVertical:11,borderWidth:0,borderBottomWidth:0,borderColor:"transparent"},
  searchListingResult: {flexDirection:"row",alignItems:"center",gap:10},
  searchListingMain: {flex:1,minWidth:0,flexDirection:"row",alignItems:"center",gap:12},
  searchInstallButton: {minHeight:38,minWidth:72,paddingHorizontal:14,borderRadius:999,backgroundColor:BLUE,alignItems:"center",justifyContent:"center"},
  searchInstallButtonBusy: {opacity:0.55},
  searchInstallButtonText: {fontSize:12,fontWeight:"800",color:"#FFFFFF"},
  searchListingIcon: {width:48,height:48,borderRadius:12,backgroundColor:"#FFFFFF",alignItems:"center",justifyContent:"center",borderWidth:1,borderColor:"#DADCE0",shadowColor:"#0F172A",shadowOffset:{width:0,height:2},shadowOpacity:0.16,shadowRadius:4,elevation:3},
  searchListingImage: {width:"100%",height:"100%",borderRadius:11},
  searchListingFallback: {fontSize:15,fontWeight:"800",color:BLUE},
  searchListingText: {flex:1,minWidth:0,flexShrink:1},
  row: {flexDirection:"row",gap:7,alignItems:"center",flexWrap:"wrap",marginTop:8},
  button: {minHeight:48,borderRadius:8,borderWidth:1,borderColor:"#0B57D0",backgroundColor:"#0B57D0",alignItems:"center",justifyContent:"center",paddingHorizontal:16,elevation:2,flexDirection:"row",gap:6},
  buttonText: {color:"#FFFFFF",fontSize:14,fontWeight:"800",letterSpacing:0.2,textAlign:"center"},
  secondary: {backgroundColor:"#FFFFFF",borderWidth:1,borderColor:"#0B57D0"},
  secondaryText: {color:BLUE},
  author: {marginBottom:8},
  authorName: {fontSize:13,fontWeight:"800",color:"#1F1F1F"},
  notificationsPage: {flex:1,minHeight:Dimensions.get("window").height,backgroundColor:"#FFFFFF",paddingBottom:24},
  notificationsTopBar: {minHeight:62,flexDirection:"row",alignItems:"center",paddingHorizontal:12,backgroundColor:"#FFFFFF"},
  notificationsBackButton: {width:42,height:44,justifyContent:"center",alignItems:"flex-start"},
  notificationsTopTitle: {flex:1,fontSize:24,fontWeight:"800",color:"#111111"},
  notificationsSearchButton: {width:40,height:40,borderRadius:20,backgroundColor:"#F0F2F5",alignItems:"center",justifyContent:"center"},
  notificationsSearchWrap: {height:42,marginHorizontal:16,marginBottom:8,paddingHorizontal:12,flexDirection:"row",alignItems:"center",gap:8,borderRadius:22,backgroundColor:"#F0F2F5"},
  notificationsSearchInput: {flex:1,minWidth:0,fontSize:14,color:"#1F1F1F",paddingVertical:0},
  notificationsReadAllWrap: {alignItems:"flex-end",paddingHorizontal:16,paddingVertical:4},
  notificationGroup: {paddingTop:8},
  notificationGroupTitle: {fontSize:18,fontWeight:"800",color:"#1C1E21",paddingHorizontal:16,paddingTop:8,paddingBottom:6},
  notificationsEmpty: {alignItems:"center",justifyContent:"center",paddingVertical:48,gap:10},
  notificationHeader: {flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:12,marginBottom:10},
  markAllReadButton: {minHeight:40,justifyContent:"center",paddingHorizontal:14,borderRadius:20,backgroundColor:BLUE},
  markAllReadText: {fontSize:13,fontWeight:"800",color:"#FFFFFF"},
  notificationSwipeContainer: {width:"100%",minHeight:82,overflow:"hidden",marginBottom:0,backgroundColor:"#FFFFFF"},
  notificationUnreadRow: {backgroundColor:"#E7F3FF"},
  notificationReadRow: {backgroundColor:"#FFFFFF"},
  notificationMainRow: {minHeight:82,flexDirection:"row",alignItems:"center",paddingLeft:16,paddingRight:54,paddingVertical:10,gap:12,backgroundColor:"transparent"},
  notificationAvatarWrap: {width:60,height:60,position:"relative",alignItems:"center",justifyContent:"center"},
  notificationAvatar: {width:58,height:58,borderRadius:29,backgroundColor:"#E4E6EB"},
  notificationAvatarFallback: {width:58,height:58,borderRadius:29,alignItems:"center",justifyContent:"center",backgroundColor:"#E4E6EB"},
  notificationAvatarInitial: {fontSize:20,fontWeight:"800",color:"#5B6470"},
  notificationTypeBadge: {position:"absolute",right:-1,bottom:-1,width:25,height:25,borderRadius:13,borderWidth:2,borderColor:"#FFFFFF",alignItems:"center",justifyContent:"center"},
  notificationRichText: {flex:1,minWidth:0,justifyContent:"center"},
  notificationMessage: {fontSize:14,lineHeight:20,color:"#1C1E21",fontWeight:"400"},
  notificationActor: {fontWeight:"800",color:"#1C1E21"},
  notificationRelativeTime: {fontSize:12,color:"#65676B",fontWeight:"400"},
  notificationMoreButton: {position:"absolute",right:8,top:22,zIndex:2,width:36,height:36,borderRadius:18,alignItems:"center",justifyContent:"center",backgroundColor:"transparent"},
  notificationOptionsOverlay: {flex:1,justifyContent:"flex-end"},
  notificationOptionsBackdrop: {...StyleSheet.absoluteFillObject,backgroundColor:"rgba(32,33,36,0.38)"},
  notificationOptionsSheet: {backgroundColor:"#FFFFFF",borderTopLeftRadius:20,borderTopRightRadius:20,paddingHorizontal:20,paddingTop:10,paddingBottom:28},
  notificationOptionsHandle: {width:36,height:4,borderRadius:2,backgroundColor:"#DADCE0",alignSelf:"center",marginBottom:16},
  notificationOptionsTitle: {fontFamily:"Roboto",fontSize:18,fontWeight:"600",color:"#202124",marginBottom:12},
  notificationOptionsItem: {minHeight:52,flexDirection:"row",alignItems:"center",gap:14,borderBottomWidth:1,borderBottomColor:"#E8EAED"},
  notificationOptionsText: {fontFamily:"Roboto",fontSize:14,color:"#202124",fontWeight:"500"},
  notificationOptionsCancel: {minHeight:46,alignItems:"center",justifyContent:"center",marginTop:10,borderRadius:24,backgroundColor:"#E7F3FF"},
  notificationOptionsCancelText: {fontFamily:"Roboto",fontSize:14,color:"#0866FF",fontWeight:"600"},
  notificationDeleteAction: {position:"absolute",right:0,top:0,bottom:0,width:104,alignItems:"center",justifyContent:"center",backgroundColor:"#DC2626"},
  notificationDeleteButton: {flex:1,width:"100%",alignItems:"center",justifyContent:"center",gap:3},
  notificationDeleteText: {fontSize:12,fontWeight:"800",color:"#FFFFFF"},
  notificationSwipeRow: {width:"100%",backgroundColor:"#FFFFFF"},
  notificationFocusedComment: {borderWidth:2,borderColor:BLUE,backgroundColor:"#D3E3FD"},
  notificationTitle: {width:"100%",fontSize:17,fontWeight:"900",color:"#1F1F1F",textAlign:"center",lineHeight:23},
  notificationBody: {width:"100%",fontSize:15,fontWeight:"700",color:"#1F2937",textAlign:"center",lineHeight:22,marginTop:7},
  notificationMeta: {width:"100%",fontSize:12,fontWeight:"700",color:"#444746",textAlign:"center",marginTop:7},
  postImage: {width:"100%",height:300,marginTop:14},
  videoFrame: {width:"100%",height:300,overflow:"hidden",marginTop:14,backgroundColor:"#0B1220"},
  nativeVideo: {width:"100%",height:"100%"},



  commentRow: {flexDirection:"row",alignItems:"flex-start",gap:8,marginTop:9,paddingHorizontal:10,paddingVertical:5,borderRadius:14,backgroundColor:"transparent"},
  reply: {marginLeft:18},
  commentAvatarWrap: {width:34,height:34,alignItems:"center",justifyContent:"center"},
  commentAvatar: {width:34,height:34,borderRadius:17,backgroundColor:"#E4E6EB"},
  commentAvatarFallback: {width:34,height:34,borderRadius:17,alignItems:"center",justifyContent:"center",backgroundColor:"#D3E3FD"},
  commentAvatarInitial: {fontSize:14,fontWeight:"800",color:BLUE},
  commentContent: {flex:1,minWidth:0,alignItems:"flex-start"},
  commentBubble: {maxWidth:"85%",alignSelf:"flex-start",paddingHorizontal:12,paddingVertical:8,borderRadius:18,backgroundColor:"#E4E6EB"},
  commentAuthor: {fontSize:12,fontWeight:"800",color:"#1C1E21",marginBottom:2},
  commentText: {fontSize:13,lineHeight:18,color:"#1C1E21"},
  commentMetaRow: {flexDirection:"row",alignItems:"center",gap:6,paddingLeft:12,marginTop:4},
  commentMetaText: {fontSize:12,fontWeight:"700",color:"#65676B"},
  commentMetaDot: {fontSize:11,color:"#65676B"},
  commentTimestamp: {fontSize:12,color:"#65676B",marginLeft:4},
  voicePlayer: {marginTop:7,alignSelf:"flex-start",minWidth:176,maxWidth:230,flexDirection:"row",alignItems:"center",gap:8,paddingHorizontal:10,paddingVertical:7,borderRadius:999},
  voicePlayButton: {width:30,height:30,borderRadius:15,alignItems:"center",justifyContent:"center",backgroundColor:"transparent"},
  voiceWave: {flex:1,height:22,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:2},
  voiceWaveBar: {width:3,borderRadius:2,backgroundColor:"#1C1E21"},
  voiceDuration: {fontSize:10,fontWeight:"700",color:"#1C1E21",minWidth:28},
  commentReplyingStrip: {flexDirection:"row",alignItems:"center",gap:8,marginTop:10,marginHorizontal:10,paddingHorizontal:11,paddingVertical:6,borderRadius:10,backgroundColor:"#F0F2F5"},
  commentReplyingText: {flex:1,minWidth:0,fontSize:11,fontWeight:"600",color:"#65676B"},
  commentReplyingDismiss: {width:24,height:24,borderRadius:12,alignItems:"center",justifyContent:"center"},
  commentComposer: {flexDirection:"row",alignItems:"center",gap:7,marginTop:8,paddingHorizontal:10,paddingBottom:8,backgroundColor:"#FFFFFF"},
  commentImagePreview: {position:"absolute",left:46,bottom:58,width:54,height:54,borderRadius:8,backgroundColor:"#FFFFFF",padding:3,elevation:3},
  commentImagePreviewImage: {width:"100%",height:"100%",borderRadius:6},
  commentImageRemove: {position:"absolute",right:-7,top:-7,backgroundColor:"#FFFFFF",borderRadius:10},
  commentAttachButton: {width:28,height:34,alignItems:"center",justifyContent:"center"},

  commentComposerAvatar: {width:32,height:32},
  commentComposerAvatarImage: {width:32,height:32,borderRadius:16,backgroundColor:"#E4E6EB"},
  commentComposerAvatarFallback: {width:32,height:32,borderRadius:16,alignItems:"center",justifyContent:"center",backgroundColor:"#D3E3FD"},
  commentComposerAvatarInitial: {fontSize:13,fontWeight:"800",color:BLUE},
  commentComposerPill: {flex:1,minWidth:0,minHeight:40,maxHeight:92,flexDirection:"row",alignItems:"center",paddingLeft:12,paddingRight:5,borderRadius:20,backgroundColor:"#F0F2F5"},
  commentComposerInput: {flex:1,minWidth:0,maxHeight:76,paddingVertical:8,fontSize:13,color:"#1C1E21"},
  commentComposerIcon: {width:30,height:34,alignItems:"center",justifyContent:"center"},
  commentSendButton: {width:34,height:34,borderRadius:17,alignItems:"center",justifyContent:"center",backgroundColor:"transparent"},
  commentSendReady: {backgroundColor:BLUE},
  commentAudioRemove: {position:"absolute",right:47,top:-7,backgroundColor:"#FFFFFF",borderRadius:10},
  error: {color:"#9A3412",backgroundColor:"#FFF7ED",padding:10,borderRadius:8,marginBottom:10,fontSize:12},
  friendsContent: {paddingHorizontal:16,paddingTop:12,paddingBottom:16},
  person: {flexDirection:"row",alignItems:"center",paddingVertical:10,borderBottomWidth:1,borderBottomColor:"#DADCE0",gap:10},
  personMain: {flex:1,minWidth:0,flexDirection:"row",alignItems:"center",gap:10},
  personDetails: {flex:1,minWidth:0},
  personActions: {width:132,flexShrink:0,alignItems:"stretch",justifyContent:"center"},
  friendAvatar: {width:56,height:56,borderRadius:28,backgroundColor:"#F0F0F0"},
  friendAvatarFallback: {width:56,height:56,borderRadius:28,backgroundColor:"#D3E3FD",alignItems:"center",justifyContent:"center"},
  friendAvatarText: {fontSize:20,fontWeight:"800",color:BLUE},
  friendNameRow: {minWidth:0,flexDirection:"row",alignItems:"center",gap:6},
  friendName: {flexShrink:1},
  personChip: {padding:10,backgroundColor:"#FFF",borderRadius:8,marginRight:7},
  tabActive: {backgroundColor:"#D3E3FD",borderWidth:1,borderColor:"#D3E3FD"},
  tabText: {color:"#444746",fontSize:12,fontWeight:"700"},
  tabTextActive: {color:BLUE},
  messagesPage: {flex:1,minHeight:0,backgroundColor:"#FFFFFF",borderTopWidth:0,borderColor:"#FFFFFF"},
  conversationList: {position:"relative",flex:1,height:Dimensions.get("window").height,paddingHorizontal:0,paddingTop:0,paddingBottom:0,backgroundColor:"#FFFFFF"},
  messageRowsScroll: {flex:1,minHeight:0},
  messageRowsContent: {paddingBottom:96},
  messagesTopBar: {minHeight:62,flexDirection:"row",alignItems:"center",paddingHorizontal:12,backgroundColor:"#FFFFFF"},
  messagesBackButton: {width:40,height:44,alignItems:"flex-start",justifyContent:"center"},
  messagesTopTitle: {flex:1,fontSize:23,fontWeight:"800",color:"#111111",marginLeft:2},
  messagesTopActions: {flexDirection:"row",alignItems:"center",gap:8},
  messagesHeaderAction: {width:40,height:40,borderRadius:20,alignItems:"center",justifyContent:"center",backgroundColor:"#F0F2F5"},
  messageSearchWrap: {height:42,marginHorizontal:16,marginBottom:8,paddingHorizontal:12,flexDirection:"row",alignItems:"center",gap:8,borderRadius:22,backgroundColor:"#F0F2F5"},
  messageSearchInput: {flex:1,minWidth:0,fontSize:14,color:"#1F1F1F",paddingVertical:0},
  activeContactsScroll: {maxHeight:112,marginBottom:7},
  activeContactsTrack: {paddingHorizontal:12,paddingTop:10,paddingBottom:10,gap:18},
  activeContactItem: {width:62,alignItems:"center"},
  noteAvatarWrap: {width:60,height:68,alignItems:"center",justifyContent:"flex-end",position:"relative"},
  noteBubble: {position:"absolute",top:0,zIndex:2,maxWidth:110,minWidth:92,paddingHorizontal:7,paddingVertical:5,borderRadius:12,backgroundColor:"#FFFFFF",elevation:3,shadowColor:"#000000",shadowOpacity:0.12,shadowRadius:4,shadowOffset:{width:0,height:1}},
  noteBubbleText: {fontSize:9,fontWeight:"600",color:"#444746",textAlign:"center"},
  activeContactAvatarWrap: {width:60,height:60,alignItems:"center",justifyContent:"center",position:"relative"},
  activeContactAvatar: {width:58,height:58,borderRadius:29,backgroundColor:"#E4E6EB"},
  activeContactAvatarFallback: {width:58,height:58,borderRadius:29,backgroundColor:"#D3E3FD",alignItems:"center",justifyContent:"center"},
  activeContactInitial: {fontSize:20,fontWeight:"800",color:BLUE},
  activeContactName: {maxWidth:70,fontSize:11,fontWeight:"500",color:"#333333",textAlign:"center",marginTop:5},
  conversationRow: {minHeight:76,flexDirection:"row",alignItems:"center",gap:12,paddingHorizontal:16,paddingVertical:9,marginBottom:0,borderWidth:0,borderBottomWidth:0,borderColor:"transparent",borderRadius:0,backgroundColor:"#FFFFFF"},
  conversationAvatarWrap: {width:58,height:58,alignItems:"center",justifyContent:"center"},
  conversationAvatar: {width:54,height:54,borderRadius:27,backgroundColor:"#F0F0F0"},
  conversationAvatarFallback: {width:54,height:54,borderRadius:27,backgroundColor:"#E4E6EB",alignItems:"center",justifyContent:"center"},
  conversationAvatarText: {fontSize:18,fontWeight:"700",color:"#5B6470"},
  conversationInfo: {flex:1,minWidth:0,justifyContent:"center",gap:4},
  conversationName: {fontSize:15,fontWeight:"700",color:"#171717"},
  conversationNameFlex: {flex:1,minWidth:0},
  conversationUnreadName: {fontWeight:"800"},
  conversationTime: {fontSize:10,color:"#8A8D91"},
  conversationPreview: {fontSize:13,color:"#65676B"},
  conversationUnreadPreview: {color:"#1F1F1F",fontWeight:"700"},
  conversationRightStatus: {width:26,alignItems:"center",justifyContent:"center"},
  unreadDot: {width:10,height:10,borderRadius:5,backgroundColor:BLUE},
  newMessageFab: {position:"absolute",right:20,bottom:Platform.OS==="android"?44:24,width:58,height:58,borderRadius:29,backgroundColor:BLUE,alignItems:"center",justifyContent:"center",elevation:7,shadowColor:"#000000",shadowOpacity:0.22,shadowRadius:6,shadowOffset:{width:0,height:3}},
  conversationHeader: {minHeight:66,flexDirection:"row",alignItems:"center",gap:10,paddingHorizontal:12,paddingVertical:10,borderBottomWidth:1,borderColor:"#DADCE0",backgroundColor:"#FFFFFF"},
  conversationBack: {width:40,height:40,alignItems:"center",justifyContent:"center"},
  conversationHeaderInfo: {flex:1,minWidth:0},
  conversationSubtitle: {fontSize:11,color:"#444746",marginTop:2},
  conversationThread: {flex:1,minHeight:0,backgroundColor:"#FFFFFF"},
  conversationThreadContent: {flexGrow:1,padding:14,gap:9,justifyContent:"flex-end"},
  conversationEmpty: {alignItems:"center",justifyContent:"center",paddingHorizontal:24,paddingVertical:36},
  conversationEmptyTitle: {fontSize:15,fontWeight:"800",color:"#1F1F1F",marginTop:10},
  conversationEmptyText: {fontSize:12,color:"#444746",textAlign:"center",lineHeight:18,marginTop:7},
  messageComposer: {minHeight:66,flexDirection:"row",alignItems:"center",gap:10,paddingHorizontal:12,paddingVertical:10,borderTopWidth:1,borderColor:"#DADCE0",backgroundColor:"#FFFFFF"},
  messageComposerInput: {flex:1,minWidth:0,minHeight:44,maxHeight:90,borderRadius:999,borderWidth:1,borderColor:"#DADCE0",backgroundColor:"#F8FAFC",paddingHorizontal:16,paddingVertical:10,fontSize:14,color:"#1F1F1F"},
  messageSendButton: {width:44,height:44,borderRadius:22,alignItems:"center",justifyContent:"center",backgroundColor:BLUE},
  messageSendButtonDisabled: {opacity:0.45},
  message: {maxWidth:"85%",minWidth:0,flexShrink:1,padding:11,borderRadius:6,marginVertical:5},
  messageBubble: {paddingHorizontal:13,paddingVertical:10},
  myMessage: {alignSelf:"flex-end",backgroundColor:BLUE,marginLeft:24},
  theirMessage: {alignSelf:"flex-start",backgroundColor:"#E4E6EB",marginRight:24},
  myMessageText: {color:"#FFF",fontSize:14,lineHeight:20,flexShrink:1},
  messageText: {color:"#1F1F1F",fontSize:14,lineHeight:20,flexShrink:1},
  messageTimestamp: {fontSize:10,color:"#444746",marginTop:5},
  myMessageTimestamp: {color:"#D3E3FD"},
  monetizationScreen: {backgroundColor:"#F0F2F5",minHeight:"100%",paddingBottom:24},
  monetizationTopBar: {height:58,minHeight:58,flexDirection:"row",alignItems:"center",paddingHorizontal:12,backgroundColor:"#FFFFFF",borderBottomWidth:1,borderBottomColor:"#E4E6EB"},
  monetizationBackButton: {width:42,height:44,alignItems:"flex-start",justifyContent:"center"},
  monetizationTopTitle: {flex:1,fontSize:21,fontWeight:"800",color:"#1C1E21"},
  monetizationHeaderSpacer: {width:42},
  monetizationSummaryCard: {marginHorizontal:14,marginTop:14,padding:16,borderRadius:12,backgroundColor:"#FFFFFF",borderWidth:1,borderColor:"#E4E6EB"},
  monetizationSummaryTop: {flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:8},
  monetizationSummaryCopy: {flex:1,minWidth:0},
  monetizationEyebrow: {fontSize:13,fontWeight:"600",color:"#65676B"},
  monetizationAmount: {fontSize:29,fontWeight:"900",color:"#1C1E21",marginTop:4},
  monetizationStatusPill: {paddingHorizontal:10,paddingVertical:7,borderRadius:20,backgroundColor:"#E7F3FF"},
  monetizationStatusText: {fontSize:11,fontWeight:"800",color:"#1769AA"},
  monetizationSubtitle: {fontSize:13,lineHeight:19,color:"#4B5563",marginTop:12},
  monetizationInfoBanner: {flexDirection:"row",alignItems:"flex-start",gap:8,marginTop:14,padding:11,borderRadius:9,backgroundColor:"#EFF6FF"},
  monetizationInfoText: {flex:1,fontSize:11,lineHeight:16,color:"#315B87"},
  monetizationSectionTitle: {fontSize:18,fontWeight:"800",color:"#1C1E21",marginTop:22,marginHorizontal:16},
  monetizationSectionSubtitle: {fontSize:12,color:"#65676B",marginTop:4,marginBottom:10,marginHorizontal:16},
  monetizationToolCard: {flexDirection:"row",alignItems:"flex-start",gap:12,marginHorizontal:14,marginTop:9,padding:14,borderRadius:12,backgroundColor:"#FFFFFF",borderWidth:1,borderColor:"#E4E6EB",elevation:1,shadowColor:"#000000",shadowOpacity:0.04,shadowRadius:4,shadowOffset:{width:0,height:1}},
  monetizationToolIcon: {width:48,height:48,borderRadius:24,alignItems:"center",justifyContent:"center",flexShrink:0},
  monetizationToolContent: {flex:1,minWidth:0},
  monetizationToolHeading: {flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:7,flexWrap:"wrap"},
  monetizationToolTitle: {flex:1,minWidth:110,fontSize:14,fontWeight:"800",color:"#1C1E21"},
  monetizationComingPill: {paddingHorizontal:8,paddingVertical:5,borderRadius:14,backgroundColor:"#F0F2F5",alignSelf:"flex-start"},
  monetizationComingText: {fontSize:10,fontWeight:"800",color:"#65676B"},
  monetizationToolDescription: {fontSize:12,lineHeight:18,color:"#555D68",marginTop:7},
  monetizationLearnMore: {flexDirection:"row",alignItems:"center",marginTop:9},
  monetizationLearnMoreText: {fontSize:11,fontWeight:"700",color:BLUE},
  monetizationPromoteCard: {flexDirection:"row",alignItems:"flex-start",gap:12,marginHorizontal:14,marginTop:14,padding:14,borderRadius:12,backgroundColor:"#FFFFFF",borderWidth:1,borderColor:"#E4E6EB"},
  monetizationPromoteIcon: {width:42,height:42,borderRadius:21,backgroundColor:"#E8F2FF",alignItems:"center",justifyContent:"center"},
  monetizationModalOverlay: {position:"absolute",top:0,left:0,right:0,bottom:0,zIndex:80,justifyContent:"flex-end"},
  monetizationModalBackdrop: {position:"absolute",top:0,left:0,right:0,bottom:0,backgroundColor:"rgba(0,0,0,0.48)"},
  monetizationModalSheet: {backgroundColor:"#FFFFFF",borderTopLeftRadius:20,borderTopRightRadius:20,paddingHorizontal:20,paddingTop:10,paddingBottom:28,maxHeight:"82%"},
  monetizationModalHandle: {width:38,height:4,borderRadius:2,backgroundColor:"#D0D5DD",alignSelf:"center",marginBottom:12},
  monetizationModalHeader: {flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:10},
  monetizationModalTitle: {flex:1,fontSize:19,fontWeight:"800",color:"#1C1E21"},
  monetizationModalClose: {width:36,height:36,borderRadius:18,backgroundColor:"#F0F2F5",alignItems:"center",justifyContent:"center"},
  monetizationModalStatus: {alignSelf:"flex-start",marginTop:9,paddingHorizontal:9,paddingVertical:5,borderRadius:14,backgroundColor:"#F0F2F5"},
  monetizationModalDescription: {fontSize:13,lineHeight:19,color:"#4B5563",marginTop:12},
  monetizationEligibilityHeading: {fontSize:14,fontWeight:"800",color:"#1C1E21",marginTop:20,marginBottom:10},
  monetizationEligibilityRow: {flexDirection:"row",alignItems:"flex-start",gap:9,marginBottom:11},
  monetizationEligibilityText: {flex:1,fontSize:12,lineHeight:18,color:"#3F4752"},
  monetizationModalFootnote: {fontSize:10,lineHeight:15,color:"#737B86",marginTop:8},
  monetizationModalDone: {height:46,borderRadius:9,backgroundColor:BLUE,alignItems:"center",justifyContent:"center",marginTop:18},
  monetizationModalDoneText: {fontSize:14,fontWeight:"800",color:"#FFFFFF"},
  verifiedNameRow: {flexDirection:"row",alignItems:"center",gap:6,flexWrap:"wrap"},
  verifiedLabel: {color:"#444746",fontSize:11,fontWeight:"600",marginTop:2},
  friendActionButton: {width:"100%",height:40,minHeight:40,borderRadius:999,elevation:0},
  friendButton: {width:"100%",height:42,minHeight:42,flexDirection:"row",gap:6,paddingHorizontal:10,borderRadius:8,borderWidth:0,backgroundColor:"#E7F3FF",alignItems:"center",justifyContent:"center"},
  friendButtonText: {color:"#1877F2",fontSize:12,fontWeight:"800"},
  profilePage: {backgroundColor:"#FFFFFF",borderRadius:0,overflow:"hidden",paddingBottom:18,marginTop:0},
  profileEditorOverlay: {position:"absolute",top:0,left:0,right:0,bottom:0,zIndex:50,backgroundColor:"rgba(0,0,0,0.45)",justifyContent:"flex-end"},
  profileEditorPanel: {backgroundColor:"#FFFFFF",borderTopLeftRadius:18,borderTopRightRadius:18,paddingHorizontal:18,paddingTop:16,paddingBottom:28},
  profileEditorHeader: {height:44,flexDirection:"row",alignItems:"center",justifyContent:"space-between",marginBottom:14},
  profileEditorTitle: {fontSize:17,fontWeight:"800",color:"#1F1F1F"},
  profileEditorSave: {fontSize:14,fontWeight:"800",color:BLUE},
  profileEditorLabel: {fontSize:13,fontWeight:"700",color:"#344054",marginTop:10,marginBottom:7},
  profileEditorInput: {minHeight:46,borderWidth:1,borderColor:"#DADCE0",borderRadius:9,paddingHorizontal:12,paddingVertical:10,color:"#1F1F1F",fontSize:14,backgroundColor:"#FFFFFF"},
  profileEditorBioInput: {minHeight:100,paddingTop:12},
  profileEditorHint: {fontSize:11,color:"#65676B",textAlign:"right",marginTop:5},
  profileTopBar: {height:52,minHeight:52,flexDirection:"row",alignItems:"center",justifyContent:"space-between",paddingHorizontal:14,backgroundColor:"#FFFFFF"},
  profileBackCompact: {flexDirection:"row",alignItems:"center",gap:8},
  profileBackText: {fontSize:15,fontWeight:"700",color:"#1F1F1F"},
  profileSearchButton: {width:38,height:38,borderRadius:19,backgroundColor:"#F0F2F5",alignItems:"center",justifyContent:"center"},
  profileCoverWrap: {position:"relative"},
  cover: {width:"100%",height:160},
  coverPlaceholder: {height:160,backgroundColor:"#4779B8",alignItems:"center",justifyContent:"center"},
  coverCamera: {position:"absolute",right:14,bottom:12,width:34,height:34,borderRadius:17,backgroundColor:"rgba(0,0,0,0.55)",alignItems:"center",justifyContent:"center"},
  profileIdentity: {paddingHorizontal:16,minHeight:104,flexDirection:"row",alignItems:"flex-end",gap:12},
  profileAvatarOverlap: {width:112,height:68,position:"relative",marginTop:-48},
  avatarLarge: {width:108,height:108,borderRadius:54,borderWidth:4,borderColor:"#FFFFFF",backgroundColor:"#D3E3FD",alignItems:"center",justifyContent:"center"},
  avatarCamera: {position:"absolute",right:3,bottom:2,width:29,height:29,borderRadius:15,backgroundColor:"#65676B",borderWidth:2,borderColor:"#FFFFFF",alignItems:"center",justifyContent:"center"},
  avatarText: {fontSize:30,color:BLUE,fontWeight:"800"},
  profileNameBlock: {flex:1,minWidth:0,paddingBottom:7},
  profileDisplayName: {fontSize:24,fontWeight:"800",color:"#161616"},
  profileBio: {fontSize:14,color:"#444746",lineHeight:20,paddingHorizontal:16,paddingTop:9},
  addBioLink: {paddingHorizontal:16,paddingTop:9},
  addBioText: {fontSize:14,fontWeight:"600",color:BLUE},
  profileActionRow: {flexDirection:"row",alignItems:"center",gap:8,paddingHorizontal:16,paddingTop:14,paddingBottom:12},
  profilePrimaryAction: {flex:1,minHeight:42,borderRadius:8,backgroundColor:BLUE,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:6,paddingHorizontal:8},
  profilePrimaryActionText: {fontSize:13,fontWeight:"700",color:"#FFFFFF"},
  profileSecondaryAction: {flex:1,minHeight:42,borderRadius:8,backgroundColor:"#E4E6EB",flexDirection:"row",alignItems:"center",justifyContent:"center",gap:6,paddingHorizontal:8},
  profileSecondaryActionText: {fontSize:13,fontWeight:"700",color:"#1F1F1F"},
  profileMoreAction: {width:44,height:42,borderRadius:8,backgroundColor:"#E4E6EB",alignItems:"center",justifyContent:"center"},
  profileStats: {flexDirection:"row",justifyContent:"space-around",borderTopWidth:1,borderBottomWidth:1,borderColor:"#E4E6EB",paddingVertical:12,marginTop:4,marginHorizontal:16,borderRadius:8,backgroundColor:"#FFFFFF"},
  profileStat: {alignItems:"center",flex:1},
  profileStatValue: {fontSize:16,fontWeight:"800",color:"#1F1F1F"},
  profileStatLabel: {fontSize:10,color:"#65676B",marginTop:2},
  profileTabs: {height:52,flexDirection:"row",alignItems:"stretch",borderBottomWidth:1,borderBottomColor:"#E4E6EB",marginTop:8},
  profileTab: {flex:1,alignItems:"center",justifyContent:"center",position:"relative"},
  profileTabActive: {backgroundColor:"#FFFFFF"},
  profileTabText: {fontSize:13,fontWeight:"700",color:"#65676B"},
  profileTabTextActive: {color:BLUE},
  profileTabIndicator: {position:"absolute",height:3,bottom:0,left:10,right:10,borderTopLeftRadius:3,borderTopRightRadius:3,backgroundColor:BLUE},
  profileSectionDivider: {height:8,backgroundColor:"#F0F2F5",marginTop:4},
  profileSectionTitle: {fontSize:18,fontWeight:"800",color:"#1C1E21",paddingHorizontal:16,paddingTop:14,paddingBottom:8},
  profilePhotoGrid: {flexDirection:"row",flexWrap:"wrap",gap:2,paddingTop:8},
  profilePhotoTile: {width:(Dimensions.get("window").width-4)/3,height:(Dimensions.get("window").width-4)/3,backgroundColor:"#E4E6EB"},
  profileAbout: {paddingHorizontal:16,paddingVertical:16,gap:8},
  profileListings: {width:"100%",maxWidth:640,alignSelf:"center",paddingHorizontal:16},
  profileListing: {width:"100%",alignSelf:"stretch",flexDirection:"row",alignItems:"center",gap:10,paddingVertical:10,borderBottomWidth:0,borderBottomColor:"transparent"},
  profileListingIcon: {width:44,height:44,borderRadius:12,backgroundColor:"#FFFFFF",borderWidth:1,borderColor:"#DADCE0",alignItems:"center",justifyContent:"center",shadowColor:"#0F172A",shadowOffset:{width:0,height:2},shadowOpacity:0.14,shadowRadius:4,elevation:3},
  profileListingImage: {width:"100%",height:"100%",borderRadius:11},
  profileListingFallback: {fontSize:15,fontWeight:"800",color:BLUE},
  profileProject: {paddingVertical:10,borderBottomWidth:1,borderBottomColor:"#DADCE0"},
  skeletonHeaderTitle: {width:88,height:23,borderRadius:7,backgroundColor:"#E8EDF3"},
  skeletonMenu: {width:34,height:34,borderRadius:10,backgroundColor:"#E8EDF3"},
  skeletonNavIcon: {width:25,height:25,borderRadius:9,backgroundColor:"#E8EDF3",alignSelf:"center"},
  skeletonComposer: {minHeight:72,paddingHorizontal:16,paddingVertical:10,flexDirection:"row",alignItems:"center",gap:12,borderTopWidth:1,borderBottomWidth:1,borderColor:"#E3E3E3"},
  skeletonAvatar: {width:40,height:40,borderRadius:20,backgroundColor:"#E8EDF3"},
  skeletonComposerField: {height:44,flex:1,borderRadius:999,backgroundColor:"#E8EDF3"},
  skeletonPost: {paddingTop:4,paddingBottom:4,marginBottom:0,borderBottomWidth:0,backgroundColor:"#FFFFFF"},
  skeletonPostHeader: {flexDirection:"row",alignItems:"center",paddingHorizontal:16,minHeight:52,gap:10},
  skeletonAuthor: {flex:1,gap:7},
  skeletonName: {width:132,height:13,borderRadius:5,backgroundColor:"#E8EDF3"},
  skeletonTimestamp: {width:76,height:9,borderRadius:4,backgroundColor:"#EEF1F5"},
  skeletonMore: {width:28,height:18,borderRadius:6,backgroundColor:"#EEF1F5"},
  skeletonBodyLine: {height:11,marginHorizontal:16,marginTop:12,borderRadius:5,backgroundColor:"#E8EDF3"},
  skeletonBodyLineShort: {width:"62%",marginTop:8},
  skeletonMedia: {height:190,marginHorizontal:16,marginTop:14,borderRadius:10,backgroundColor:"#EEF1F5"},
  skeletonReactions: {flexDirection:"row",gap:8,paddingHorizontal:16,paddingTop:12},
  skeletonReaction: {flex:1,height:38,borderRadius:999,backgroundColor:"#EEF1F5"},
  endSkeletonClip: {width:"100%",overflow:"hidden",backgroundColor:"#FFFFFF"},
  endSkeletonShimmer: {position:"absolute",top:0,bottom:0,width:130,backgroundColor:"rgba(255,255,255,0.55)"},
  profilePostImage: {width:"100%",alignSelf:"stretch",marginHorizontal:0},
  reactionSummary: {paddingHorizontal:14,paddingTop:8,paddingBottom:4,backgroundColor:"#FFFFFF"},
  reactionSummaryText: {fontSize:12,color:"#65676B"},
  reactionCommentButton: {borderRadius:18,backgroundColor:"#F0F2F5",paddingHorizontal:10},
  onlineBadge: {position:"absolute",right:0,bottom:0,width:13,height:13,borderRadius:7,backgroundColor:"#31A24C",borderWidth:2,borderColor:"#FFFFFF"},
  conversationPreviewLine: {flexDirection:"row",alignItems:"center",gap:7,minWidth:0},
  conversationPreviewFlex: {flex:1,minWidth:0},
  friendFilters: {flexDirection:"row",alignItems:"center",gap:8,paddingVertical:12},
  friendFilterPill: {minHeight:36,paddingHorizontal:15,borderRadius:18,backgroundColor:"#E4E6EB",alignItems:"center",justifyContent:"center"},
  friendFilterPillActive: {backgroundColor:"#E7F3FF"},
  friendFilterText: {fontSize:13,fontWeight:"700",color:"#050505"},
  friendFilterTextActive: {color:"#1877F2"},
  friendMessageButton: {width:"100%",minHeight:42,borderRadius:8,backgroundColor:"#E7F3FF",alignItems:"center",justifyContent:"center",paddingHorizontal:8},
  friendMessageButtonText: {fontSize:12,fontWeight:"800",color:"#1877F2"},
  friendRequestedButton: {width:"100%",minHeight:42,borderRadius:8,backgroundColor:"#E4E6EB",alignItems:"center",justifyContent:"center",paddingHorizontal:8},
  friendRequestedButtonText: {fontSize:12,fontWeight:"700",color:"#050505"},
  storyCreateCard: {width:110,height:170,borderWidth:1,borderColor:"#E4E6EB",backgroundColor:"#FFFFFF"},
  storyEmptyCard: {width:170,height:170,borderRadius:12,borderWidth:1,borderStyle:"dashed",borderColor:"#DADCE0",backgroundColor:"#FAFBFF",alignItems:"center",justifyContent:"center",paddingHorizontal:14,gap:8},
  storyEmptyTitle: {fontSize:12,fontWeight:"800",color:"#344054",textAlign:"center"},
  storyEmptyText: {fontSize:11,lineHeight:15,color:"#667085",textAlign:"center"},
  postMenuRow: {minHeight:42,flexDirection:"row",alignItems:"center",gap:11,paddingHorizontal:11,borderRadius:13},
  postMenuDivider: {height:1,backgroundColor:"#E4E6EB",marginHorizontal:9,marginVertical:5},
  postTextOnlyShort: {fontSize:22,lineHeight:31,fontWeight:"400",letterSpacing:-0.25,paddingHorizontal:18,paddingTop:15,paddingBottom:18},
  postTextOnlyMedium: {fontSize:18,lineHeight:27,fontWeight:"400",letterSpacing:-0.1,paddingHorizontal:17,paddingTop:13,paddingBottom:16},
  postTextOnlyLong: {fontSize:16,lineHeight:25,fontWeight:"400",paddingHorizontal:16,paddingTop:12,paddingBottom:15},
  commentRowOutgoing: {flexDirection:"row-reverse"},
  commentContentOutgoing: {alignItems:"flex-end"},
  commentBubbleOutgoing: {alignSelf:"flex-end",backgroundColor:BLUE},
  commentAuthorOutgoing: {color:"#FFFFFF"},
  commentTextOutgoing: {color:"#FFFFFF"},
  commentMetaRowOutgoing: {alignSelf:"flex-end",paddingLeft:0,paddingRight:12},
  voicePlayerIncoming: {backgroundColor:"#E4E6EB"},
  voicePlayerOutgoing: {backgroundColor:BLUE},
  voiceDurationOutgoing: {color:"#FFFFFF"},
  friendsHeadingRow: {flexDirection:"row",alignItems:"center",justifyContent:"space-between",marginBottom:12},
  friendsTitle: {fontSize:22,fontWeight:"800",color:"#1C1E21"},
  friendsSubtitle: {fontSize:12,color:"#65676B",marginTop:3},
  friendsHeaderAction: {width:42,height:42,borderRadius:999,backgroundColor:"#E8F2FF",alignItems:"center",justifyContent:"center"},
  friendsSearchWrap: {minHeight:44,flexDirection:"row",alignItems:"center",gap:8,paddingHorizontal:14,borderRadius:999,backgroundColor:"#F0F2F5"},
  friendsSearchInput: {flex:1,minWidth:0,minHeight:42,paddingVertical:0,fontSize:13,color:"#1C1E21"},
  friendsFilters: {gap:8,paddingVertical:13},
  friendsFilter: {minHeight:36,flexDirection:"row",alignItems:"center",gap:6,paddingHorizontal:14,borderRadius:999,backgroundColor:"#F0F2F5",borderWidth:1,borderColor:"#E4E6EB"},
  friendsFilterActive: {backgroundColor:"#E7F3FF",borderColor:"#B7D5F5"},
  friendsFilterText: {fontSize:12,fontWeight:"700",color:"#4B5563"},
  friendsFilterTextActive: {color:BLUE},
  friendsFilterCount: {fontSize:11,fontWeight:"800",color:"#667085"},
  friendsEmpty: {alignItems:"center",justifyContent:"center",paddingHorizontal:24,paddingVertical:42},
  friendsEmptyTitle: {fontSize:15,fontWeight:"800",color:"#1C1E21",marginTop:10},
  friendsEmptyCopy: {fontSize:12,color:"#65676B",textAlign:"center",marginTop:5},
  friendRequestActions: {flexDirection:"row",alignItems:"center",gap:5},
  friendCompactAction: {flex:1,minHeight:36,paddingHorizontal:7,borderRadius:999,elevation:0},
  friendRequestedPill: {minHeight:36,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:5,paddingHorizontal:9,borderRadius:999,backgroundColor:"#F0F2F5"},
  friendRequestedText: {fontSize:11,fontWeight:"700",color:"#667085"},
});
