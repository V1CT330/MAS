import React, { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { supabase } from "../lib/supabase";

const BLUE = "#0B57D0";
const OPPORTUNITIES = [
  { title: "App Spotlight", detail: "A single product highlighted across the store surfaces." },
  { title: "Developer Spotlight", detail: "Your studio profile featured to the community." },
  { title: "Project Spotlight", detail: "Work in progress shared with early adopters." },
  { title: "Podcast Feature", detail: "Selected developers invited to talk about their work." },
  { title: "Made in Malawi Feature", detail: "Products celebrating local problem solving." },
];

type Listing = { id: string; name: string };
type Application = { id: string; opportunity: string; status: string; created_at: string };

export default function NativeSpotlightScreen({ onBack }: { onBack: () => void }) {
  const [userId, setUserId] = useState<string | null>(null);
  const [verified, setVerified] = useState(false);
  const [listings, setListings] = useState<Listing[]>([]);
  const [applications, setApplications] = useState<Application[]>([]);
  const [opportunity, setOpportunity] = useState(OPPORTUNITIES[0].title);
  const [listingId, setListingId] = useState("");
  const [pitch, setPitch] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");

  const load = async () => {
    setLoading(true);
    setMessage("");
    const auth = await supabase.auth.getUser();
    if (auth.error || !auth.data.user) {
      setMessage("Sign in to view Spotlight opportunities.");
      setLoading(false);
      return;
    }
    const id = auth.data.user.id;
    setUserId(id);
    const [profile, products, submitted] = await Promise.all([
      supabase.from("profiles").select("kyc_status").eq("id", id).maybeSingle(),
      supabase.from("listings").select("id,name").eq("developer_id", id).order("updated_at", { ascending: false }),
      supabase.from("spotlight_applications").select("id,opportunity,status,created_at").eq("developer_id", id).order("created_at", { ascending: false }),
    ]);
    if (profile.error) setMessage(profile.error.message);
    else setVerified(profile.data?.kyc_status === "approved");
    if (products.error) setMessage(products.error.message);
    else setListings(products.data ?? []);
    if (submitted.error) setMessage(submitted.error.message);
    else setApplications((submitted.data ?? []) as Application[]);
    setLoading(false);
  };

  useEffect(() => { void load(); }, []);

  const submit = async () => {
    if (!userId) { setMessage("Sign in to apply."); return; }
    if (pitch.trim().length < 30) { setMessage("Tell us more. Your pitch must contain at least 30 characters."); return; }
    setSubmitting(true);
    setMessage("");
    const { error } = await supabase.from("spotlight_applications").insert({
      developer_id: userId,
      listing_id: listingId || null,
      opportunity,
      pitch: pitch.trim(),
    });
    if (error) setMessage(error.message);
    else { setPitch(""); await load(); setMessage("Application submitted."); }
    setSubmitting(false);
  };

  return <ScrollView style={s.screen} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
    <TouchableOpacity onPress={onBack} style={s.back}><Ionicons name="arrow-back" size={19} color={BLUE}/><Text style={s.backText}>Developer dashboard</Text></TouchableOpacity>
    <Text style={s.eyebrow}>GROW YOUR VISIBILITY</Text>
    <Text style={s.title}>Spotlight</Text>
    <Text style={s.copy}>Apply for opportunities that introduce your products and work to the MAS community.</Text>
    <View style={s.panel}>
      <View style={s.row}><Text style={s.panelTitle}>Eligibility</Text><Text style={[s.badge, verified ? s.good : s.neutral]}>{verified ? "Verified" : "Not verified"}</Text></View>
      <Text style={s.copy}>Verified developers receive priority consideration for Spotlight and promotional opportunities. Applications are reviewed and are not guaranteed placement.</Text>
    </View>
    <View style={s.panel}>
      <Text style={s.panelTitle}>Opportunities</Text>
      {OPPORTUNITIES.map(item => <TouchableOpacity key={item.title} onPress={() => setOpportunity(item.title)} style={[s.option, opportunity === item.title && s.optionActive]}>
        <View style={s.flex}><Text style={s.optionTitle}>{item.title}</Text><Text style={s.small}>{item.detail}</Text></View>
        <Ionicons name={opportunity === item.title ? "radio-button-on" : "radio-button-off"} size={20} color={BLUE}/>
      </TouchableOpacity>)}
    </View>
    <View style={s.panel}>
      <Text style={s.panelTitle}>Apply for {opportunity}</Text>
      <Text style={s.label}>Related product (optional)</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
        <TouchableOpacity onPress={() => setListingId("")} style={[s.chip, !listingId && s.chipActive]}><Text style={[s.chipText, !listingId && s.chipTextActive]}>No product</Text></TouchableOpacity>
        {listings.map(item => <TouchableOpacity key={item.id} onPress={() => setListingId(item.id)} style={[s.chip, listingId === item.id && s.chipActive]}><Text style={[s.chipText, listingId === item.id && s.chipTextActive]}>{item.name}</Text></TouchableOpacity>)}
      </ScrollView>
      <Text style={s.label}>Your pitch</Text>
      <TextInput multiline value={pitch} onChangeText={setPitch} maxLength={800} placeholder="What are you building, who is it for in Malawi, and why should it be featured?" style={s.textarea}/>
      <Text style={s.small}>{pitch.length}/800 characters. Minimum 30.</Text>
      <TouchableOpacity disabled={submitting} onPress={() => void submit()} style={[s.primary, submitting && s.disabled]}><Text style={s.primaryText}>{submitting ? "Submitting…" : "Submit application"}</Text></TouchableOpacity>
    </View>
    <View style={s.panel}>
      <View style={s.row}><Text style={s.panelTitle}>Your applications</Text><TouchableOpacity onPress={() => void load()}><Ionicons name="refresh" size={19} color={BLUE}/></TouchableOpacity></View>
      {loading ? <ActivityIndicator color={BLUE}/> : applications.length ? applications.map(item => <View key={item.id} style={s.application}>
        <View style={s.flex}><Text style={s.optionTitle}>{item.opportunity}</Text><Text style={s.small}>{new Date(item.created_at).toLocaleDateString()}</Text></View>
        <Text style={s.badge}>{item.status}</Text>
      </View>) : <Text style={s.copy}>No applications yet.</Text>}
    </View>
    {message ? <Text style={s.message}>{message}</Text> : null}
  </ScrollView>;
}

const s = StyleSheet.create({
 screen: {flex:1,backgroundColor:"#FFFFFF"},content:{padding:16,paddingBottom:36,gap:13},
 back: {minHeight:44,flexDirection:"row",alignItems:"center",gap:7},backText:{ fontFamily: "Roboto",color:BLUE,fontSize:14,fontWeight:"700"},
 eyebrow: { fontFamily: "Roboto",color:"#444746",fontSize:12,fontWeight: "700",letterSpacing:1.1},title:{ fontFamily: "Roboto",fontSize: 24,fontWeight:"700",color:"#1F1F1F"},copy:{ fontFamily: "Roboto",fontSize:14,lineHeight:20,color:"#444746",marginTop:5},
 panel: {backgroundColor: "#FFFFFF",borderWidth:1,borderColor: "#E8EAED",borderRadius: 12,padding:15,gap:10},panelTitle:{ fontFamily: "Roboto",fontSize:18,fontWeight: "700",color:"#1F1F1F"},
 row: {flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:8},badge:{ fontFamily: "Roboto",overflow:"hidden",borderRadius:6,backgroundColor:"#E7F3FF",paddingHorizontal:10,paddingVertical:6,color:"#0866FF",fontSize:11,fontWeight:"700",textTransform:"capitalize"},good:{backgroundColor:"#E7F3FF",color:"#0866FF"},neutral:{backgroundColor:"#E7F3FF",color:"#0866FF"},
 option: {flexDirection:"row",alignItems:"center",gap:10,paddingVertical:11,paddingHorizontal:10,borderWidth:1,borderColor:"#DADCE0",borderRadius:12},optionActive:{borderColor:BLUE,backgroundColor:"#D3E3FD"},flex:{flex:1,minWidth:0},optionTitle:{ fontFamily: "Roboto",fontSize:13,fontWeight:"700",color:"#1F1F1F"},small:{ fontFamily: "Roboto",fontSize:12,lineHeight:16,color:"#444746",marginTop:3},
 label: { fontFamily: "Roboto",fontSize:13,fontWeight:"700",color:"#1F1F1F",marginTop:5},chips:{gap:7,paddingVertical:3},chip:{borderWidth:1,borderColor:"#DADCE0",borderRadius:20,paddingHorizontal:12,paddingVertical:8},chipActive:{backgroundColor:BLUE,borderColor:BLUE},chipText:{ fontFamily: "Roboto",fontSize:11,color:"#444746",fontWeight:"600"},chipTextActive:{color:"#FFF"},
 textarea: { fontFamily: "Roboto",minHeight:120,textAlignVertical:"top",borderWidth:1,borderColor:"#DADCE0",borderRadius:10,padding:12,color:"#1F1F1F",fontSize:13,backgroundColor:"#FFF"},primary:{minHeight:46,backgroundColor:BLUE,borderRadius:24,alignItems:"center",justifyContent:"center",marginTop:7},primaryText:{ fontFamily: "Roboto",color:"#FFF",fontSize:14,fontWeight: "700"},disabled:{opacity:.6},application:{flexDirection:"row",alignItems:"center",gap:8,paddingVertical:10,borderTopWidth:1,borderTopColor:"#EEF2F6"},message:{ fontFamily: "Roboto",color:"#334155",fontSize:13,lineHeight:18,backgroundColor:"#D3E3FD",padding:12,borderRadius:10}
});
