import React, { useCallback, useEffect, useRef, useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { isSupabaseConfigured, supabase } from "../lib/supabase";

type Props = { onBack: () => void };
type FeatureRequest = {
  id: string;
  title: string;
  body: string | null;
  status: string;
  vote_count: number;
  created_at: string;
};

const GUIDES = [
  {
    title: "Publishing guidelines",
    body: "Every product is reviewed before it appears in the store. Your listing needs a clear name, a tagline, a description of at least 200 characters, an icon of 512 by 512 pixels and three screenshots. Apps must ship a signed build. Websites must use https. AI agents must state which model or provider they use. Browser extensions must list the permissions they request. Products that mislead users, harvest data without consent, or copy another developer's work are rejected.",
  },
  {
    title: "Design guidelines",
    body: "Use a square icon with no rounded corners baked in, the store applies the corner radius. Screenshots should be actual screens, not marketing collages, and the first screenshot should show the core task. Feature banners are 1024 by 500 pixels. Keep text on images short so it stays readable on small phones.",
  },
  {
    title: "Versioning and updates",
    body: "Use semantic versions such as 1.4.2. Ship a changelog with every release, and use release notes for the text shown to users in the store. Beta channel releases are only visible to invited testers. You can schedule a release for a future date, and roll back to any earlier version if a release causes problems.",
  },
  {
    title: "API documentation",
    body: "The store exposes an agent interface at /mcp using the Model Context Protocol. After signing in, a connected client can search apps, read a product, list your own products and notifications, and create a draft listing. All calls run as your signed in account, so you only ever see and change your own data.",
  },
  {
    title: "Tutorial: your first release",
    body: "1. Switch to developer mode in Account settings.
2. Verify your phone over WhatsApp and submit KYC.
3. Open Products and choose New product.
4. Fill in the listing, upload an icon and screenshots, add tags and keywords.
5. Use the AI publishing assistant to check quality and fix anything missing.
6. Save as a draft, then publish when the score is above 75.",
  },
];

const FAQS = [
  {
    question: "How long does review take?",
    answer: "Most products are reviewed within two working days. Subscribers go into the priority queue.",
  },
  {
    question: "What does Developer Pro cost and include?",
    answer: "Developer Pro costs MK5,000 per month and includes one active published listing. Additional listings cost MK1,000 per listing per month. Developer accounts remain free. One published listing included. Additional published listings at MK1,000 per listing/month. Priority review queue. Advanced analytics. AI publishing assistant. Featured developer profile opportunities. Beta testing tools. Team collaboration. Priority support. Early access to new platform features.",
  },
  {
    question: "Do I need KYC to publish?",
    answer: "Yes. KYC verification protects users and unlocks the verified developer badge on your profile.",
  },
  {
    question: "Can I publish a website instead of an app?",
    answer: "Yes. The store lists apps, websites, AI agents and browser extensions.",
  },
  {
    question: "How is my reputation score calculated?",
    answer: "It combines product quality, user ratings, update frequency, rule compliance, profile completeness and how quickly you respond to reviews.",
  },
];

export default function NativeResourcesScreen({ onBack }: Props) {
  const [userId, setUserId] = useState<string | null>(null);
  const [requests, setRequests] = useState<FeatureRequest[]>([]);
  const [votedRequestIds, setVotedRequestIds] = useState<string[]>([]);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [expandedGuide, setExpandedGuide] = useState<string | null>(null);
  const [expandedFaq, setExpandedFaq] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [votingId, setVotingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [voteError, setVoteError] = useState("");
  const requestGeneration = useRef(0);

  const load = useCallback(async () => {
    const requestId = ++requestGeneration.current;
    setLoading(true);
    setError("");
    setVoteError("");
    try {
      if (!isSupabaseConfigured) throw new Error("Configure the public MAS Supabase client to access developer resources.");

      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (requestId !== requestGeneration.current) return;
      if (authError || !auth.user) throw new Error(authError?.message || "Sign in to access developer resources.");

      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("mode")
        .eq("id", auth.user.id)
        .maybeSingle();
      if (requestId !== requestGeneration.current) return;
      if (profileError) throw profileError;
      if (profile?.mode !== "developer") throw new Error("Developer workspace access is no longer active.");

      const [requestResult, voteResult] = await Promise.all([
        supabase
          .from("feature_requests")
          .select("id,title,body,status,vote_count,created_at")
          .order("vote_count", { ascending: false })
          .limit(30),
        supabase
          .from("feature_votes")
          .select("request_id")
          .eq("user_id", auth.user.id),
      ]);
      if (requestId !== requestGeneration.current) return;
      if (requestResult.error) throw requestResult.error;

      setUserId(auth.user.id);
      setRequests((requestResult.data ?? []) as FeatureRequest[]);
      if (voteResult.error) {
        setVotedRequestIds([]);
        setVoteError("Could not load your voting status. Refresh before voting.");
      } else {
        setVotedRequestIds((voteResult.data ?? []).map((vote) => vote.request_id));
      }
    } catch (cause) {
      if (requestId !== requestGeneration.current) return;
      setUserId(null);
      setRequests([]);
      setVotedRequestIds([]);
      setError(cause instanceof Error ? cause.message : "Could not load developer resources. Check your connection and try again.");
    } finally {
      if (requestId === requestGeneration.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    return () => { requestGeneration.current += 1; };
  }, [load]);

  const submitRequest = async () => {
    if (!userId) {
      setError("Sign in to post a feature request.");
      return;
    }
    const cleanTitle = title.trim();
    const cleanBody = body.trim();
    if (cleanTitle.length < 5) {
      setError("Give your request a clear title of at least 5 characters.");
      return;
    }
    if (cleanTitle.length > 120 || cleanBody.length > 800) {
      setError("The title limit is 120 characters and the details limit is 800 characters.");
      return;
    }

    setSubmitting(true);
    setError("");
    try {
      const { error: insertError } = await supabase
        .from("feature_requests")
        .insert({ user_id: userId, title: cleanTitle, body: cleanBody || null });
      if (insertError) throw insertError;
      setTitle("");
      setBody("");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not post the request. Try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const castVote = async (requestId: string) => {
    if (!userId || voteError || votedRequestIds.includes(requestId) || votingId) return;
    setVotingId(requestId);
    setError("");
    try {
      const { error: insertError } = await supabase
        .from("feature_votes")
        .insert({ request_id: requestId, user_id: userId });
      if (insertError) {
        if ((insertError as { code?: string }).code === "23505") {
          await load();
          return;
        }
        throw insertError;
      }
      setVotedRequestIds((current) => current.includes(requestId) ? current : [...current, requestId]);
      await load();
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Could not record your vote. Try again.";
      await load();
      setError(message);
    } finally {
      setVotingId(null);
    }
  };

  return (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <TouchableOpacity accessibilityRole="button" onPress={onBack} style={styles.back}>
        <Ionicons name="arrow-back" size={18} color="#1A73E8" /><Text style={styles.backText}>Developer dashboard</Text>
      </TouchableOpacity>

      <View style={styles.header}>
        <Text style={styles.eyebrow}>DEVELOPER WORKSPACE</Text>
        <Text style={styles.title}>Resources</Text>
        <Text style={styles.copy}>Documentation, guidelines, tutorials and the community feature request portal.</Text>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Documentation</Text>
        {GUIDES.map((guide) => {
          const open = expandedGuide === guide.title;
          return (
            <View key={guide.title} style={styles.accordionItem}>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityState={{ expanded: open }}
                onPress={() => setExpandedGuide(open ? null : guide.title)}
                style={styles.accordionTrigger}
              >
                <Text style={styles.accordionTitle}>{guide.title}</Text>
                <Ionicons name={open ? "chevron-up" : "chevron-down"} size={18} color="#1A73E8" />
              </TouchableOpacity>
              {open ? <Text style={styles.guideBody}>{guide.body}</Text> : null}
            </View>
          );
        })}
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Frequently asked questions</Text>
        {FAQS.map((faq) => {
          const open = expandedFaq === faq.question;
          return (
            <View key={faq.question} style={styles.accordionItem}>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityState={{ expanded: open }}
                onPress={() => setExpandedFaq(open ? null : faq.question)}
                style={styles.accordionTrigger}
              >
                <Text style={styles.accordionTitle}>{faq.question}</Text>
                <Ionicons name={open ? "chevron-up" : "chevron-down"} size={18} color="#1A73E8" />
              </TouchableOpacity>
              {open ? <Text style={styles.guideBody}>{faq.answer}</Text> : null}
            </View>
          );
        })}
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Community and feature requests</Text>
        <Text style={styles.copy}>Post an idea, or back one you want built next. The store team reviews the top requests every month.</Text>
        <TextInput
          accessibilityLabel="Feature request title"
          value={title}
          onChangeText={setTitle}
          maxLength={120}
          placeholder="What should we build?"
          placeholderTextColor="#8794A6"
          returnKeyType="next"
          style={styles.input}
        />
        <TextInput
          accessibilityLabel="Feature request details"
          value={body}
          onChangeText={setBody}
          maxLength={800}
          multiline
          textAlignVertical="top"
          placeholder="Add any detail that helps"
          placeholderTextColor="#8794A6"
          style={[styles.input, styles.textarea]}
        />
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityState={{ disabled: submitting || !userId }}
          disabled={submitting || !userId}
          onPress={() => void submitRequest()}
          style={[styles.primaryButton, (submitting || !userId) && styles.buttonDisabled]}
        >
          <Text style={styles.primaryButtonText}>{submitting ? "Posting…" : "Post request"}</Text>
        </TouchableOpacity>

        {loading ? <ActivityIndicator color="#1A73E8" style={styles.loader} /> : requests.length ? requests.map((request) => {
          const voted = votedRequestIds.includes(request.id);
          const voting = votingId === request.id;
          return (
            <View key={request.id} style={styles.requestRow}>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={voted ? "You have voted for this request" : `Vote for ${request.title}`}
                accessibilityState={{ disabled: voted || Boolean(votingId) || Boolean(voteError) }}
                disabled={voted || Boolean(votingId) || Boolean(voteError)}
                onPress={() => void castVote(request.id)}
                style={[styles.voteButton, (voted || Boolean(votingId) || Boolean(voteError)) && styles.voteButtonDisabled]}
              >
                <View style={styles.voteContent}>{voting ? <ActivityIndicator size="small" color="#1A73E8" /> : voted ? <Ionicons name="checkmark-circle" size={15} color="#1765CC" /> : <Ionicons name="thumbs-up-outline" size={15} color="#53657D" />}<Text style={[styles.voteText, voted && styles.voteTextActive]}>{voted ? "Voted" : request.vote_count}</Text></View>
              </TouchableOpacity>
              <View style={styles.requestCopy}>
                <Text style={styles.requestTitle}>{request.title}</Text>
                {request.body ? <Text style={styles.copy}>{request.body}</Text> : null}
                <Text style={styles.requestMeta}>{request.status} · {new Date(request.created_at).toLocaleDateString()}</Text>
              </View>
            </View>
          );
        }) : (
          <View style={styles.empty}>
            <Text style={styles.requestTitle}>No feature requests yet</Text>
            <Text style={styles.copy}>Be the first to suggest an improvement for the developer community.</Text>
          </View>
        )}
        {voteError ? <Text accessibilityRole="alert" style={styles.errorText}>{voteError}</Text> : null}
      </View>

      {error ? (
        <View style={styles.errorBlock}>
          <Text accessibilityRole="alert" style={styles.errorText}>{error}</Text>
          <TouchableOpacity accessibilityRole="button" onPress={() => void load()} style={styles.retry}>
            <Text style={styles.backText}>Try again</Text>
          </TouchableOpacity>
        </View>
      ) : null}
      <TouchableOpacity accessibilityRole="button" onPress={() => void load()} style={styles.refresh}>
        <Text style={styles.backText}>Refresh resources</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 40, gap: 16, backgroundColor: "#FFFFFF" },
  back: { alignSelf: "flex-start", minHeight: 44, flexDirection: "row", alignItems: "center", gap: 7, paddingVertical: 8, paddingRight: 12 },
  backText: { color: "#1A73E8", fontSize: 14, fontWeight: "600" },
  header: { gap: 3, marginBottom: 4 },
  eyebrow: { color: "#5F78A0", fontSize: 11, fontWeight: "800", letterSpacing: 1 },
  title: { color: "#202A3A", fontSize: 24, fontWeight: "700", marginTop: 4 },
  copy: { color: "#475569", fontSize: 14, lineHeight: 20, marginTop: 4 },
  section: { paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: "#E2E8F0", gap: 10 },
  sectionTitle: { color: "#27364A", fontSize: 17, fontWeight: "700" },
  accordionItem: { borderBottomWidth: 1, borderBottomColor: "#E2E8F0" },
  accordionTrigger: { minHeight: 46, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, paddingVertical: 9 },
  accordionTitle: { flex: 1, color: "#334257", fontSize: 14, fontWeight: "600" },

  guideBody: { color: "#475569", fontSize: 13, lineHeight: 20, paddingBottom: 13 },
  input: { width: "100%", minHeight: 46, borderWidth: 1, borderColor: "#E2E8F0", borderRadius: 8, backgroundColor: "#FBFCFE", paddingHorizontal: 12, color: "#263448", fontSize: 14, marginTop: 3 },
  textarea: { minHeight: 96, paddingTop: 12 },
  primaryButton: { alignSelf: "flex-start", minHeight: 44, justifyContent: "center", paddingHorizontal: 16, borderRadius: 8, backgroundColor: "#1A73E8", marginTop: 2 },
  primaryButtonText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  buttonDisabled: { opacity: 0.55 },
  loader: { marginVertical: 18 },
  requestRow: { flexDirection: "row", alignItems: "flex-start", gap: 12, paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: "#E2E8F0" },
  voteButton: { minWidth: 76, minHeight: 44, alignItems: "center", justifyContent: "center", paddingHorizontal: 9, borderWidth: 1, borderColor: "#E2E8F0", borderRadius: 7, backgroundColor: "#FFFFFF" },
  voteButtonDisabled: { backgroundColor: "#F1F5F9" },
  voteContent: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5 },
  voteText: { color: "#53657D", fontSize: 12, fontWeight: "700" },
  voteTextActive: { color: "#1765CC" },
  requestCopy: { flex: 1, minWidth: 0 },
  requestTitle: { color: "#27364A", fontSize: 14, fontWeight: "700" },
  requestMeta: { color: "#526174", fontSize: 11, marginTop: 5, textTransform: "capitalize" },
  empty: { paddingVertical: 16, gap: 4 },
  errorBlock: { paddingVertical: 10, borderTopWidth: 1, borderTopColor: "#F2D4CC" },
  errorText: { color: "#9A3412", fontSize: 13, lineHeight: 19 },
  retry: { alignSelf: "flex-start", minHeight: 44, justifyContent: "center", paddingHorizontal: 8 },
  refresh: { alignSelf: "flex-start", minHeight: 44, justifyContent: "center", paddingHorizontal: 8 },
});
