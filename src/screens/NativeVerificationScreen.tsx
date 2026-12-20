import React, { useCallback, useEffect, useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import { ActivityIndicator, Linking, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import { supabase } from "../lib/supabase";

type Props = { onBack: () => void };
type KycStatus = "none" | "pending" | "approved" | "rejected" | string;
const MAS_API_ORIGIN = "https://malawian-app-store-j6pm.vercel.app"; // API endpoint only; never used for page navigation.
// The production kyc-docs bucket is private, size-limited and restricted to
// the submitting user plus authorized administrators by Storage RLS policies.
const MANUAL_KYC_UPLOAD_ENABLED = true;
const MAX_KYC_DOCUMENT_BYTES = 10 * 1024 * 1024;

function getKycMimeType(asset: DocumentPicker.DocumentPickerAsset): string {
  const supplied = asset.mimeType?.toLowerCase().split(";")[0].trim();
  const byMime: Record<string, string> = {
    "image/jpeg": "image/jpeg",
    "image/jpg": "image/jpeg",
    "image/png": "image/png",
    "image/webp": "image/webp",
    "application/pdf": "application/pdf",
  };
  if (supplied && byMime[supplied]) return byMime[supplied];

  const extension = asset.name.split(".").pop()?.toLowerCase();
  const byExtension: Record<string, string> = {
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png",
    webp: "image/webp",
    pdf: "application/pdf",
  };
  if (extension && byExtension[extension]) return byExtension[extension];
  throw new Error("Choose a JPEG, PNG, WebP image or PDF identity document.");
}

async function uploadDocument(userId: string, asset: DocumentPicker.DocumentPickerAsset) {
  const contentType = getKycMimeType(asset);
  const response = await fetch(asset.uri);
  if (!response.ok) throw new Error("Could not read the selected identity document.");
  const body = await response.arrayBuffer();
  if (!body.byteLength || body.byteLength > MAX_KYC_DOCUMENT_BYTES) {
    throw new Error("Identity document must be larger than 0 bytes and no larger than 10 MB.");
  }
  const extension = contentType === "application/pdf" ? "pdf"
    : contentType === "image/png" ? "png"
    : contentType === "image/webp" ? "webp" : "jpg";
  const path = userId + "/kyc/" + Date.now() + "-" + Math.random().toString(36).slice(2, 8) + "." + extension;
  const { error } = await supabase.storage.from("kyc-docs").upload(path, body, {
    upsert: false,
    contentType,
  });
  if (error) throw error;
  return path;
}

export default function NativeVerificationScreen({ onBack }: Props) {
  const [userId, setUserId] = useState<string | null>(null);
  const [status, setStatus] = useState<KycStatus>("none");
  const [phone, setPhone] = useState("");
  const [fullName, setFullName] = useState("");
  const [idType, setIdType] = useState("National ID");
  const [idNumber, setIdNumber] = useState("");
  const [document, setDocument] = useState<DocumentPicker.DocumentPickerAsset | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    const { data: auth, error: authError } = await supabase.auth.getUser();
    if (authError || !auth.user) {
      setUserId(null);
      setMessage(authError?.message || "Sign in to manage developer verification.");
      setLoading(false);
      return;
    }
    setUserId(auth.user.id);
    const [profileResult, submissionResult] = await Promise.all([
      supabase.from("profiles").select("phone,kyc_status,is_developer,mode").eq("id", auth.user.id).maybeSingle(),
      supabase.from("kyc_submissions").select("status,created_at").eq("user_id", auth.user.id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    ]);
    if (profileResult.error) setMessage(profileResult.error.message);
    else if (!profileResult.data?.is_developer && profileResult.data?.mode !== "developer") setMessage("Activate your developer account before starting verification.");
    else {
      setPhone(profileResult.data.phone || "");
      // The profile status is server-authoritative. A manual submission is shown as pending
      // when its row is pending, without letting the mobile client change KYC status.
      const profileStatus = profileResult.data.kyc_status || "none";
      const submissionStatus = submissionResult.data?.status;
      setStatus(profileStatus === "none" && submissionStatus === "pending" ? "pending" : profileStatus);
      if (submissionResult.error) setMessage(submissionResult.error.message);
    }
    setLoading(false);
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const chooseDocument = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: ["image/jpeg", "image/png", "image/webp", "application/pdf"], copyToCacheDirectory: true, multiple: false });
      if (result.canceled) return;
      const asset = result.assets[0];
      try {
        getKycMimeType(asset);
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "Choose a supported identity document.");
        return;
      }
      if (!asset.size || asset.size > MAX_KYC_DOCUMENT_BYTES) {
        setMessage("Choose a JPEG, PNG, WebP image or PDF up to 10 MB.");
        return;
      }
      setDocument(asset);
      setMessage("Identity document selected.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not open the document picker.");
    }
  };

  const savePhone = async () => {
    const normalized = phone.trim();
    if (!/^\+[1-9]\d{7,14}$/.test(normalized)) {
      setMessage("Enter a valid international number, for example +265991234567.");
      return;
    }
    if (!userId) return;
    setBusy(true);
    setMessage("");
    try {
      const { error } = await supabase.from("profiles").update({ phone: normalized }).eq("id", userId);
      if (error) throw error;
      setMessage("WhatsApp contact number saved. This does not verify your identity.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save your number.");
    } finally { setBusy(false); }
  };

  const submitManual = async () => {
    if (!userId) return;
    if (fullName.trim().length < 3) { setMessage("Enter your full legal name."); return; }
    if (idNumber.trim().length < 4) { setMessage("Enter a valid document number."); return; }
    if (!document) { setMessage("Attach a national ID or passport photo, or a PDF."); return; }
    setBusy(true);
    setMessage("");
    let uploaded: string | null = null;
    try {
      uploaded = await uploadDocument(userId, document);
      const { error } = await supabase.from("kyc_submissions").insert({
        user_id: userId,
        full_name: fullName.trim(),
        id_type: idType.trim(),
        id_number: idNumber.trim(),
        document_url: uploaded,
        status: "pending",
      });
      if (error) throw error;
      // The server/admin review flow owns profiles.kyc_status.
      setStatus("pending");
      setDocument(null);
      setMessage("Verification submitted for manual review.");
    } catch (error) {
      if (uploaded) await supabase.storage.from("kyc-docs").remove([uploaded]);
      setMessage(error instanceof Error ? error.message : "Could not submit verification.");
    } finally { setBusy(false); }
  };

  const startDidit = async () => {
    if (!userId) return;
    setBusy(true);
    setMessage("");
    try {
      const { data, error } = await supabase.auth.getSession();
      if (error) throw error;
      const token = data.session?.access_token;
      if (!token) throw new Error("Your session has expired. Sign in again.");
      const response = await fetch(MAS_API_ORIGIN + "/api/public/didit/session", {
        method: "POST",
        headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const result = await response.json().catch(() => ({})) as { url?: string; error?: string };
      if (!response.ok) throw new Error(result.error || "Could not start Didit verification.");
      if (!result.url) throw new Error("Didit did not return a verification link.");
      const verificationUrl = new URL(result.url);
      if (verificationUrl.protocol !== "https:" || !(verificationUrl.hostname === "verify.didit.me" || verificationUrl.hostname.endsWith(".didit.me"))) {
        throw new Error("Didit returned an unexpected verification link.");
      }
      await Linking.openURL(verificationUrl.toString());
      setMessage("Didit opened securely. MAS updates your status after the provider result is received and validated. Return here and refresh your status.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not start automatic verification.");
    } finally { setBusy(false); }
  };

  const statusLabel = status === "approved" ? "Verified" : status === "pending" ? "Pending review" : status === "rejected" ? "Needs attention" : "Not started";

  if (loading) return <View style={s.center}><ActivityIndicator color="#0B57D0" /></View>;
  return <ScrollView showsVerticalScrollIndicator={false} style={s.root} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
    <TouchableOpacity accessibilityRole="button" onPress={onBack} style={s.back}><Ionicons name="arrow-back" size={18} color="#0B57D0" /><Text style={s.backText}>Developer dashboard</Text></TouchableOpacity>
    <Text style={s.eyebrow}>DEVELOPER ACCOUNT</Text>
    <Text style={s.title}>Verification</Text>
    <Text style={s.copy}>Verify your identity to build trust with users and meet MAS publishing requirements.</Text>
    <View style={s.statusRow}>
      <View style={s.statusCopy}>
        <Text style={s.label}>Verification status</Text>
        {status === "approved" ? <Text style={s.copy}>Your developer identity is verified. You do not need to submit another application.</Text> : status === "pending" ? <Text style={s.copy}>Your verification is awaiting review. Do not submit duplicate documents.</Text> : status === "rejected" ? <Text style={s.copy}>Your previous submission needs attention. Contact MAS support if you need clarification before resubmitting.</Text> : <Text style={s.copy}>Verify through Didit or submit an identity document for secure manual review.</Text>}
      </View>
      <View style={[s.statusBadge, status === "approved" ? s.statusBadgeApproved : status === "pending" ? s.statusBadgePending : status === "rejected" ? s.statusBadgeRejected : s.statusBadgeNeutral]}>
        <Text style={[s.statusBadgeText, status === "approved" ? s.statusBadgeApprovedText : status === "pending" ? s.statusBadgePendingText : status === "rejected" ? s.statusBadgeRejectedText : s.statusBadgeNeutralText]}>{statusLabel}</Text>
      </View>
    </View>
    <View style={s.panel}>
      <Text style={s.heading}>WhatsApp contact</Text>
      <Text style={s.copy}>Contact information only. Saving a phone number does not verify your identity.</Text>
      <TextInput value={phone} onChangeText={setPhone} placeholder="+265991234567" keyboardType="phone-pad" autoComplete="tel" style={s.input} />
      <Action title="Save number" disabled={busy} onPress={() => void savePhone()} />
    </View>
    {MANUAL_KYC_UPLOAD_ENABLED && status !== "approved" ? <View style={s.panel}>
      <Text style={s.heading}>Manual identity review</Text>
      <Text style={s.copy}>Submit your legal name and a clear national ID or passport document. Files are limited to 10 MB.</Text>
      <TextInput value={fullName} onChangeText={setFullName} maxLength={80} placeholder="Full legal name" style={s.input} />
      <TextInput value={idType} onChangeText={setIdType} maxLength={40} placeholder="Document type" style={s.input} />
      <TextInput value={idNumber} onChangeText={setIdNumber} maxLength={40} placeholder="Document number" style={s.input} />
      <TouchableOpacity onPress={() => void chooseDocument()} style={s.file}><Text style={s.fileText}>{document?.name || "Choose national ID or passport"}</Text></TouchableOpacity>
      <Action title={busy ? "Submitting…" : "Submit for verification"} disabled={busy || status === "pending"} onPress={() => void submitManual()} />
    </View> : null}
    {status !== "approved" && status !== "pending" ? <View style={s.panel}>
      <Text style={s.heading}>Identity verification</Text>
      <Text style={s.copy}>Verify securely through Didit. MAS updates your status only after the provider result is received and validated.</Text>
      {null}
      <Action title={busy ? "Preparing Didit…" : "Verify with Didit"} disabled={busy} onPress={() => void startDidit()} />
      <Text style={s.copy}>Didit opens in a secure hosted page. Your MAS status changes only after the verified provider result is received.</Text>
    </View> : null}
    <View style={s.whySection}>
      <Text style={s.heading}>Why verification matters</Text>
      <Text style={s.whyItem}>Users trust products from verified studios.</Text>
      <Text style={s.whyItem}>Verified developers get priority Spotlight consideration.</Text>
      <Text style={s.whyItem}>Verification is required for eligible local payment support.</Text>
    </View>
    <TouchableOpacity disabled={busy} onPress={() => void refresh()} style={s.refresh}><Text style={s.refreshText}>Refresh verification status</Text></TouchableOpacity>
    {message ? <Text accessibilityRole="alert" style={s.message}>{message}</Text> : null}
    <Text style={s.note}>Verification is free and separate from Developer Pro. A paid subscription cannot purchase a verified badge.</Text>
  </ScrollView>;
}

function Action({ title, onPress, disabled }: { title: string; onPress: () => void; disabled?: boolean }) {
  return <TouchableOpacity accessibilityRole="button" disabled={disabled} onPress={onPress} style={[s.button, disabled && s.disabled]}><Text style={s.buttonText}>{title}</Text></TouchableOpacity>;
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#FFFFFF" },
  content: { padding: 16, paddingBottom: 36 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  back: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 7, paddingVertical: 8, marginBottom: 12 },
  backText: { fontFamily: "Roboto", color: "#0B57D0", fontSize: 14, fontWeight: "600" },
  eyebrow: { fontFamily: "Roboto", color: "#0B57D0", fontSize: 12, fontWeight: "700", letterSpacing: 1 },
  title: { fontFamily: "Roboto", color: "#1F1F1F", fontSize: 24, fontWeight: "700", marginTop: 4 },
  copy: { fontFamily: "Roboto", color: "#444746", fontSize: 14, lineHeight: 18, marginTop: 6 },
  statusRow: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 12, paddingVertical: 14, marginTop: 8, borderBottomWidth: 1, borderBottomColor: "#DADCE0" },
  statusCopy: { flex: 1, minWidth: 0 },
  statusBadge: { flexShrink: 0, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 6, marginTop: 1 },
  statusBadgeText: { fontFamily: "Roboto", fontSize: 12, fontWeight: "700" },
  statusBadgeApproved: { backgroundColor: "#E8F5EF" , borderRadius: 999},
  statusBadgeApprovedText: { color: "#217653" },
  statusBadgePending: { backgroundColor: "#FFF4DF" , borderRadius: 999},
  statusBadgePendingText: { color: "#8A641E" },
  statusBadgeRejected: { backgroundColor: "#FCEDEA" , borderRadius: 999},
  statusBadgeRejectedText: { color: "#A33E36" },
  statusBadgeNeutral: { backgroundColor: "#DADCE0" , borderRadius: 999},
  statusBadgeNeutralText: { color: "#444746" },
  panel: { backgroundColor: "#FFFFFF", borderRadius: 0, paddingHorizontal: 0, paddingVertical: 16, marginTop: 14, borderWidth: 0, borderBottomWidth: 1, borderBottomColor: "#E8EAED" },
  label: { fontFamily: "Roboto", color: "#444746", fontSize: 13, fontWeight: "600" },
  heading: { fontFamily: "Roboto", color: "#1F1F1F", fontSize: 24, fontWeight: "700" },
  whySection: { marginTop: 20, paddingTop: 2, gap: 7 },
  whyItem: { fontFamily: "Roboto", color: "#444746", fontSize: 12, lineHeight: 18 },
  input: { minHeight: 44, borderWidth: 1, borderColor: "#DADCE0", borderRadius: 9, paddingHorizontal: 11, marginTop: 10, color: "#1F1F1F", backgroundColor: "#FFF" },
  file: { minHeight: 44, borderWidth: 1, borderColor: "#DADCE0", borderRadius: 9, paddingHorizontal: 11, justifyContent: "center", marginTop: 10 },
  fileText: { fontFamily: "Roboto", color: "#444746", fontSize: 13 },
  button: { backgroundColor: "#0B57D0", minHeight: 44, borderRadius: 999, alignItems: "center", justifyContent: "center", paddingHorizontal: 14, marginTop: 12 },
  buttonText: { fontFamily: "Roboto", color: "#FFF", fontSize: 14, fontWeight: "700" },
  disabled: { opacity: 0.55 },
  refresh: { minHeight: 44, paddingHorizontal: 15, alignItems: "center", justifyContent: "center" },
  refreshText: { fontFamily: "Roboto", color: "#0B57D0", fontSize: 13, fontWeight: "700" },
  message: { fontFamily: "Roboto", color: "#334155", fontSize: 13, lineHeight: 18, marginTop: 8 },
  note: { fontFamily: "Roboto", color: "#444746", fontSize: 12, lineHeight: 17, marginTop: 8 },
});
