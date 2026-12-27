import React, { useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { CATEGORIES, slugify, type ListingKind } from "../shared/mas-core";
import { supabase } from "../lib/supabase";

type Props = { onSaved: (listing: { id: string; name: string; kind: ListingKind }) => void };
type PickedImage = ImagePicker.ImagePickerAsset;

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_PACKAGE_BYTES = 100 * 1024 * 1024;
const ALLOWED_IMAGE_EXTENSIONS = new Set(["jpg", "jpeg", "png", "webp", "gif", "avif"]);
const IMAGE_EXTENSION_BY_MIME: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
};

function pickedImageExtension(asset: PickedImage): string | null {
  const namedExtension = asset.fileName?.split(".").pop()?.toLowerCase();
  if (namedExtension && ALLOWED_IMAGE_EXTENSIONS.has(namedExtension)) return namedExtension;
  const mimeType = asset.mimeType?.toLowerCase().split(";")[0].trim() ?? "";
  return IMAGE_EXTENSION_BY_MIME[mimeType] ?? null;
}

async function uploadLocalAsset(userId: string, uri: string, fileName: string, folder: string, contentType?: string, maxBytes?: number, maxBytesMessage?: string) {
  const response = await fetch(uri);
  if (!response.ok) throw new Error("Could not read the selected file.");
  const body = await response.arrayBuffer();
  if (!body.byteLength) throw new Error("The selected file is empty.");
  if (maxBytes && body.byteLength > maxBytes) throw new Error(maxBytesMessage || "Image must be 10 MB or smaller.");
  const extension = fileName.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "bin";
  const path = userId + "/" + folder + "/" + Date.now() + "-" + Math.random().toString(36).slice(2, 8) + "." + extension;
  const { error } = await supabase.storage.from("app-assets").upload(path, body, {
    upsert: false,
    contentType: contentType || "application/octet-stream",
  });
  if (error) throw error;
  return path;
}

export default function NativePublishingScreen({ onSaved }: Props) {
  const [kind, setKind] = useState<ListingKind>("app");
  const [name, setName] = useState("");
  const [tagline, setTagline] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<string>(CATEGORIES[0]);
  const [ageRating, setAgeRating] = useState("Not rated");
  const [containsAds, setContainsAds] = useState<boolean | null>(null);
  const [hasInAppPurchases, setHasInAppPurchases] = useState<boolean | null>(null);
  const [permissionsText, setPermissionsText] = useState("");
  const [dataSharedText, setDataSharedText] = useState("");
  const [dataCollectedText, setDataCollectedText] = useState("");
  const [encryptedInTransit, setEncryptedInTransit] = useState<boolean | null>(null);
  const [deletionAvailable, setDeletionAvailable] = useState<boolean | null>(null);
  const [deletionUrl, setDeletionUrl] = useState("");
  const [privacyPolicyUrl, setPrivacyPolicyUrl] = useState("");
  const [supportEmail, setSupportEmail] = useState("");
  const [supportAddress, setSupportAddress] = useState("");
  const [videoUrl, setVideoUrl] = useState("");
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [version, setVersion] = useState("1.0.0");
  const [packageFile, setPackageFile] = useState<DocumentPicker.DocumentPickerAsset | null>(null);
  const [icon, setIcon] = useState<PickedImage | null>(null);
  const [screenshots, setScreenshots] = useState<PickedImage[]>([]);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  const choosePackage = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: kind === "app"
          ? ["application/vnd.android.package-archive", "application/octet-stream"]
          : ["application/zip", "application/x-zip-compressed"],
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled) return;
      const asset = result.assets[0];
      const extension = asset.name.split(".").pop()?.toLowerCase();
      if (extension !== (kind === "app" ? "apk" : "zip")) {
        setMessage(kind === "app" ? "Choose an APK file." : "Choose a ZIP package.");
        return;
      }
      if (!asset.size || asset.size > MAX_PACKAGE_BYTES) {
        setMessage("Package must be larger than 0 bytes and no larger than 100 MB.");
        return;
      }
      setPackageFile(asset);
      setMessage("Package selected.");
    } catch {
      setMessage("Could not open the file picker. Please try again.");
    }
  };

  const chooseImages = async (target: "icon" | "screenshots") => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsMultipleSelection: target === "screenshots",
        selectionLimit: target === "screenshots" ? 8 : 1,
        quality: 0.9,
      });
      if (result.canceled) return;
      const selected = result.assets.filter((item) => {
        const extension = pickedImageExtension(item);
        const mimeType = item.mimeType?.toLowerCase() ?? "";
        const size = item.fileSize;
        return Boolean(item.uri && extension && mimeType.startsWith("image/") &&
          (size == null || (size > 0 && size <= MAX_IMAGE_BYTES)));
      });
      if (selected.length !== result.assets.length) {
        setMessage("Use JPG, PNG, WebP, GIF or AVIF images up to 10 MB each.");
        return;
      }
      if (target === "icon") setIcon(selected[0] ?? null);
      else setScreenshots(selected.slice(0, 8));
      setMessage(target === "icon" ? "Icon selected." : selected.length + " screenshot(s) selected.");
    } catch {
      setMessage("Could not open the image picker. Please try again.");
    }
  };

  const saveDraft = async () => {
    const cleanName = name.trim();
    if (cleanName.length < 3) { setMessage("Give your listing a name of at least 3 characters."); return; }
    if (kind === "website" && !/^https:\/\//i.test(websiteUrl.trim())) { setMessage("Enter a secure website URL starting with https://."); return; }
    if (kind !== "website" && !packageFile) { setMessage("Choose the required package file first."); return; }
    if (!version.trim()) { setMessage("Enter a version number."); return; }
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData.user) { setMessage("Sign in to create a listing."); return; }

    setSaving(true);
    const uploaded: string[] = [];
    let listingId: string | null = null;
    try {
      const userId = authData.user.id;
      const iconPath = icon ? await uploadLocalAsset(userId, icon.uri, `icon.${pickedImageExtension(icon) ?? "jpg"}`, "icons", icon.mimeType || "image/jpeg", MAX_IMAGE_BYTES) : null;
      if (iconPath) uploaded.push(iconPath);
      const screenshotPaths: string[] = [];
      for (let i = 0; i < screenshots.length; i += 1) {
        const item = screenshots[i];
        const assetPath = await uploadLocalAsset(userId, item.uri, `screenshot-${i + 1}.${pickedImageExtension(item) ?? "jpg"}`, "screenshots", item.mimeType || "image/jpeg", MAX_IMAGE_BYTES);
        screenshotPaths.push(assetPath);
        uploaded.push(assetPath);
      }

      const slug = slugify(cleanName) + "-" + Math.random().toString(36).slice(2, 6);
      const { data: listing, error: listingError } = await supabase.from("listings").insert({
        developer_id: userId,
        slug,
        name: cleanName,
        tagline: tagline.trim() || null,
        description: description.trim() || null,
        category,
        kind,
        icon_url: iconPath,
        screenshots: screenshotPaths,
        website_url: kind === "website" ? websiteUrl.trim() : null,
        age_rating: ageRating,
        contains_ads: containsAds,
        has_in_app_purchases: hasInAppPurchases,
        permissions: permissionsText.trim() ? permissionsText.split(",").map((value) => value.trim()).filter(Boolean) : null,
        data_safety_shared: dataSharedText.trim() ? dataSharedText.split(",").map((value) => value.trim()).filter(Boolean) : null,
        data_safety_collected: dataCollectedText.trim() ? dataCollectedText.split(",").map((value) => value.trim()).filter(Boolean) : null,
        data_safety_encrypted_in_transit: encryptedInTransit,
        data_safety_deletion_available: deletionAvailable,
        data_safety_deletion_url: deletionUrl.trim() || null,
        data_safety_updated_at: encryptedInTransit !== null && deletionAvailable !== null && dataSharedText.trim() && dataCollectedText.trim() ? new Date().toISOString() : null,
        privacy_policy_url: privacyPolicyUrl.trim() || null,
        support_email: supportEmail.trim() || null,
        support_address: supportAddress.trim() || null,
        video_url: videoUrl.trim() || null,
        status: "draft",
      }).select("id").single();
      if (listingError || !listing) throw listingError || new Error("Could not create the listing draft.");
      listingId = listing.id;

      let packagePath: string | null = null;
      if (packageFile && kind !== "website") {
        packagePath = await uploadLocalAsset(userId, packageFile.uri, packageFile.name, "builds", packageFile.mimeType || "application/octet-stream", MAX_PACKAGE_BYTES, "Package must be larger than 0 bytes and no larger than 100 MB.");
        uploaded.push(packagePath);
      }
      const { error: versionError } = await supabase.from("listing_versions").insert({
        listing_id: listing.id,
        version: version.trim(),
        changelog: "First release",
        file_url: packagePath,
        size_bytes: packageFile?.size ?? null,
        status: kind === "website" ? "released" : "pending",
      });
      if (versionError) throw versionError;
      await supabase.from("profiles").update({ is_developer: true }).eq("id", userId);
      setMessage("Draft saved. Complete the publishing checklist and submit it for review.");
      onSaved({ id: listing.id, name: cleanName, kind });
    } catch (error) {
      let cleanupMessage = "";
      if (listingId) {
        const { error: cleanupError } = await supabase.from("listings").delete().eq("id", listingId);
        if (cleanupError) cleanupMessage = " The incomplete draft could not be removed. Check your products before retrying.";
      }
      if (uploaded.length) {
        const { error: cleanupError } = await supabase.storage.from("app-assets").remove(uploaded);
        if (cleanupError) cleanupMessage += " Some unused files may remain in storage.";
      }
      setMessage((error instanceof Error ? error.message : "Could not save this listing draft.") + cleanupMessage);
    } finally {
      setSaving(false);
    }
  };

  const kinds: { value: ListingKind; label: string }[] = [
    { value: "app", label: "App" },
    { value: "website", label: "Website" },
    { value: "ai_agent", label: "AI agent" },
    { value: "extension", label: "Browser extension" },
  ];

  return <ScrollView style={styles.content} contentContainerStyle={styles.contentContainer} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false}>
    <View style={styles.intro}>
      <Text style={styles.eyebrow}>PUBLISHING</Text>
      <Text style={styles.heading}>Create a listing</Text>
      <Text style={styles.subheading}>Start with a draft. Each published app or website costs MK1,000 per month or MK12,000 per year. Payment is available after submission for review; the paid period begins when published. Drafts and rejected listings do not incur a publishing period. Payment is managed in the MAS WebApp.</Text>
    </View>
    <View style={styles.panel}>
      <Text style={styles.label}>Listing type</Text>
      <View style={styles.wrap}>
        {kinds.map((item) => <TouchableOpacity key={item.value} onPress={() => { setKind(item.value); setPackageFile(null); }} style={[styles.chip, kind === item.value && styles.chipActive]}>
          <Text style={[styles.chipText, kind === item.value && styles.chipTextActive]}>{item.label}</Text>
        </TouchableOpacity>)}
      </View>
      <Text style={styles.label}>Name</Text>
      <TextInput value={name} onChangeText={setName} maxLength={60} placeholder="Listing name" style={styles.input} />
      <Text style={styles.label}>Tagline</Text>
      <TextInput value={tagline} onChangeText={setTagline} maxLength={90} placeholder="One line about your product" style={styles.input} />
      <Text style={styles.label}>Description</Text>
      <TextInput value={description} onChangeText={setDescription} maxLength={2000} multiline numberOfLines={5} textAlignVertical="top" placeholder="Describe what it does and who it helps" style={[styles.input, styles.multiline]} />
      <Text style={styles.label}>Category</Text>
      <View style={styles.wrap}>
        {CATEGORIES.map((item) => <TouchableOpacity key={item} onPress={() => setCategory(item)} style={[styles.chip, category === item && styles.chipActive]}>
          <Text style={[styles.chipText, category === item && styles.chipTextActive]}>{item}</Text>
        </TouchableOpacity>)}
      </View>
      {kind === "website" ? <>
        <Text style={styles.label}>Website URL</Text>
        <TextInput value={websiteUrl} onChangeText={setWebsiteUrl} autoCapitalize="none" keyboardType="url" placeholder="https://example.mw" style={styles.input} />
      </> : <>
        <Text style={styles.label}>{kind === "app" ? "Android APK package" : "ZIP package"}</Text>
        <TouchableOpacity style={styles.fileButton} onPress={() => void choosePackage()}>
          <Text style={styles.fileTitle}>{packageFile?.name || "Choose package"}</Text>
          <Text style={styles.helper}>{packageFile ? ((packageFile.size ?? 0) / 1048576).toFixed(1) + " MB selected" : "Maximum size 100 MB"}</Text>
        </TouchableOpacity>
      </>}
      <Text style={styles.label}>Icon</Text>
      <TouchableOpacity style={styles.fileButton} onPress={() => void chooseImages("icon")}>
        <Text style={styles.fileTitle}>{icon?.fileName || "Choose icon image"}</Text>
        <Text style={styles.helper}>Optional · 10 MB maximum</Text>
      </TouchableOpacity>
      <Text style={styles.label}>Screenshots</Text>
      <TouchableOpacity style={styles.fileButton} onPress={() => void chooseImages("screenshots")}>
        <Text style={styles.fileTitle}>{screenshots.length ? screenshots.length + " screenshot(s) selected" : "Choose screenshots"}</Text>
        <Text style={styles.helper}>Optional while drafting · Up to 8 images · 10 MB each</Text>
      </TouchableOpacity>
      <Text style={styles.label}>Age rating</Text>
      <View style={styles.wrap}>
        {["3+", "7+", "12+", "16+", "18+", "Not rated"].map((value) => <TouchableOpacity key={value} onPress={() => setAgeRating(value)} style={[styles.chip, ageRating === value && styles.chipActive]}><Text style={[styles.chipText, ageRating === value && styles.chipTextActive]}>{value}</Text></TouchableOpacity>)}
      </View>
      <Text style={styles.label}>Contains ads</Text>
      <View style={styles.wrap}>
        {[{label:"Yes",value:true},{label:"No",value:false}].map((item) => <TouchableOpacity key={item.label} onPress={() => setContainsAds(item.value)} style={[styles.chip, containsAds === item.value && styles.chipActive]}><Text style={[styles.chipText, containsAds === item.value && styles.chipTextActive]}>{item.label}</Text></TouchableOpacity>)}
      </View>
      <Text style={styles.label}>In-app purchases</Text>
      <View style={styles.wrap}>
        {[{label:"Yes",value:true},{label:"No",value:false}].map((item) => <TouchableOpacity key={item.label} onPress={() => setHasInAppPurchases(item.value)} style={[styles.chip, hasInAppPurchases === item.value && styles.chipActive]}><Text style={[styles.chipText, hasInAppPurchases === item.value && styles.chipTextActive]}>{item.label}</Text></TouchableOpacity>)}
      </View>
      <Text style={styles.label}>Permissions requested</Text>
      <TextInput value={permissionsText} onChangeText={setPermissionsText} placeholder="Camera, Location, Notifications" style={styles.input} />
      <Text style={styles.label}>Data safety declaration</Text>
      <Text style={styles.helper}>Comma-separated data types. Leave blank if not assessed. Enter None only when no data applies.</Text>
      <TextInput value={dataSharedText} onChangeText={setDataSharedText} placeholder="Data shared" style={styles.input} />
      <TextInput value={dataCollectedText} onChangeText={setDataCollectedText} placeholder="Data collected" style={styles.input} />
      <Text style={styles.label}>Data encrypted in transit</Text>
      <View style={styles.wrap}>
        {[{label:"Yes",value:true},{label:"No",value:false}].map((item) => <TouchableOpacity key={item.label} onPress={() => setEncryptedInTransit(item.value)} style={[styles.chip, encryptedInTransit === item.value && styles.chipActive]}><Text style={[styles.chipText, encryptedInTransit === item.value && styles.chipTextActive]}>{item.label}</Text></TouchableOpacity>)}
      </View>
      <Text style={styles.label}>Users can request data deletion</Text>
      <View style={styles.wrap}>
        {[{label:"Yes",value:true},{label:"No",value:false}].map((item) => <TouchableOpacity key={item.label} onPress={() => setDeletionAvailable(item.value)} style={[styles.chip, deletionAvailable === item.value && styles.chipActive]}><Text style={[styles.chipText, deletionAvailable === item.value && styles.chipTextActive]}>{item.label}</Text></TouchableOpacity>)}
      </View>
      <TextInput value={deletionUrl} onChangeText={setDeletionUrl} autoCapitalize="none" keyboardType="url" placeholder="Data deletion request URL" style={styles.input} />
      <Text style={styles.label}>Privacy policy URL</Text>
      <TextInput value={privacyPolicyUrl} onChangeText={setPrivacyPolicyUrl} autoCapitalize="none" keyboardType="url" placeholder="https://..." style={styles.input} />
      <Text style={styles.label}>Support email</Text>
      <TextInput value={supportEmail} onChangeText={setSupportEmail} autoCapitalize="none" keyboardType="email-address" placeholder="support@example.com" style={styles.input} />
      <Text style={styles.label}>Support address</Text>
      <TextInput value={supportAddress} onChangeText={setSupportAddress} placeholder="Business or postal address" style={styles.input} />
      <Text style={styles.label}>Promo video URL</Text>
      <TextInput value={videoUrl} onChangeText={setVideoUrl} autoCapitalize="none" keyboardType="url" placeholder="https://..." style={styles.input} />
      <Text style={styles.label}>Version</Text>
      <TextInput value={version} onChangeText={setVersion} autoCapitalize="none" placeholder="1.0.0" style={styles.input} />
      <TouchableOpacity disabled={saving} onPress={() => void saveDraft()} style={[styles.primaryButton, saving && styles.disabled]}>
        {saving ? <ActivityIndicator color="#FFF" /> : <Text style={styles.primaryText}>Save draft</Text>}
      </TouchableOpacity>
      {message ? <Text style={styles.message}>{message}</Text> : null}
    </View>
  </ScrollView>;
}

const styles = StyleSheet.create({
  content: { flex: 1, backgroundColor: "#FFFFFF" },
  contentContainer: { width: "100%", maxWidth: 760, alignSelf: "center", paddingHorizontal: 20, paddingTop: 20, paddingBottom: 48 },
  intro: { marginBottom: 20 },
  eyebrow: { fontFamily: "Roboto", color: "#667085", fontSize: 11, fontWeight: "600", letterSpacing: 0.7 },
  heading: { fontFamily: "Roboto", color: "#263449", fontSize: 24, lineHeight: 30, fontWeight: "600", marginTop: 5 },
  subheading: { fontFamily: "Roboto", color: "#667085", fontSize: 14, lineHeight: 21, marginTop: 8 },
  panel: { padding: 16, backgroundColor: "#FFFFFF", borderColor: "#D5DFEA", borderWidth: 1, borderRadius: 18 },
  label: { fontFamily: "Roboto", color: "#263449", fontSize: 14, fontWeight: "500", marginTop: 18, marginBottom: 8 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { minHeight: 40, justifyContent: "center", borderWidth: 1, borderColor: "#D5DFEA", backgroundColor: "#FFFFFF", borderRadius: 999, paddingHorizontal: 16, paddingVertical: 8 },
  chipActive: { backgroundColor: "#E8F0FE", borderColor: "#C7D8F0" },
  chipText: { fontFamily: "Roboto", color: "#667085", fontSize: 13, fontWeight: "500" },
  chipTextActive: { color: "#0875DF" },
  input: { fontFamily: "Roboto", minHeight: 50, borderWidth: 1, borderColor: "#D5DFEA", borderRadius: 10, paddingHorizontal: 15, color: "#263449", backgroundColor: "#FFFFFF", marginBottom: 2, fontSize: 14 },
  multiline: { minHeight: 120, paddingTop: 14 },
  fileButton: { borderWidth: 1, borderColor: "#D5DFEA", borderRadius: 12, paddingHorizontal: 16, paddingVertical: 12, backgroundColor: "#FFFFFF", minHeight: 56, justifyContent: "center" },
  fileTitle: { fontFamily: "Roboto", color: "#263449", fontSize: 14, fontWeight: "600" },
  helper: { fontFamily: "Roboto", color: "#667085", fontSize: 12, marginTop: 4 },
  primaryButton: { marginTop: 24, minHeight: 48, borderRadius: 999, borderWidth: 0, borderColor: "#0875DF", backgroundColor: "#0875DF", alignItems: "center", justifyContent: "center", paddingHorizontal: 20, elevation: 0 },
  primaryText: { fontFamily: "Roboto", color: "#FFFFFF", fontSize: 14, fontWeight: "700", letterSpacing: 0.2, textAlign: "center" },
  disabled: { opacity: 0.72 },
  message: { fontFamily: "Roboto", color: "#3C4043", fontSize: 13, lineHeight: 18, marginTop: 12 },
});
