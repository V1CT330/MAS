import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { supabase } from "../lib/supabase";

type LoginEvent={id:string;device:string|null;platform:string|null;country:string|null;created_at:string};
const BLUE="#0B57D0";

export default function NativeSecurityScreen({onBack}:{onBack:()=>void}) {
 const [userId,setUserId]=useState<string|null>(null);
 const [recovery,setRecovery]=useState("");
 const [events,setEvents]=useState<LoginEvent[]>([]);
 const [loading,setLoading]=useState(true);
 const [saving,setSaving]=useState(false);
 const [message,setMessage]=useState("");

 const load=useCallback(async()=>{
  setLoading(true);setMessage("");
  const auth=await supabase.auth.getUser();
  if(auth.error||!auth.data.user){setMessage("Sign in to manage account security.");setLoading(false);return;}
  const id=auth.data.user.id;setUserId(id);
  const [settings,activity]=await Promise.all([
   supabase.from("security_settings").select("recovery_email").eq("user_id",id).maybeSingle(),
   supabase.from("login_events").select("id,device,platform,country,created_at").eq("user_id",id).order("created_at",{ascending:false}).limit(20)
  ]);
  if(settings.error)setMessage(settings.error.message);else setRecovery(settings.data?.recovery_email??"");
  if(activity.error)setMessage(activity.error.message);else setEvents((activity.data??[]) as LoginEvent[]);
  setLoading(false);
 },[]);

 useEffect(()=>{void load();},[load]);

 const save=async()=>{
  if(!userId){setMessage("Sign in to save a recovery email.");return;}
  const email=recovery.trim().toLowerCase();
  if(email.length>254||(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))){setMessage("Enter a valid recovery email address.");return;}
  setSaving(true);setMessage("");
  const {error}=await supabase.from("security_settings").upsert({user_id:userId,recovery_email:email||null},{onConflict:"user_id"});
  setMessage(error?.message??"Recovery email saved.");
  setSaving(false);
  if(!error){await load();setMessage("Recovery email saved.");}
 };

 return <ScrollView style={s.root} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
  <TouchableOpacity onPress={onBack} style={s.back}><Ionicons name="arrow-back" size={19} color={BLUE}/><Text style={s.backText}>Developer dashboard</Text></TouchableOpacity>
  <Text style={s.eyebrow}>ACCOUNT PROTECTION</Text><Text style={s.title}>Security</Text><Text style={s.copy}>Manage account recovery information and review recorded sign-ins.</Text>
  <View style={s.panel}>
   <View style={s.row}><Text style={s.panelTitle}>Multi-factor authentication</Text><Text style={s.badge}>Not enabled</Text></View>
   <Text style={s.copy}>MAS does not currently enforce an additional authentication factor during sign-in. The previous controls were placeholders, not active protection. Do not rely on them as a second factor. Proper authenticator enrollment and verification must be added before this status can change.</Text>
  </View>
  <View style={s.panel}>
   <Text style={s.panelTitle}>Account recovery</Text><Text style={s.copy}>Add an email address that can be used for account recovery when the recovery workflow is enabled.</Text>
   <Text style={s.label}>Recovery email</Text><TextInput value={recovery} onChangeText={setRecovery} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} maxLength={254} placeholder="backup@example.mw" style={s.input}/>
   <TouchableOpacity disabled={saving} onPress={()=>void save()} style={[s.primary,saving&&s.disabled]}><Text style={s.primaryText}>{saving?"Saving…":"Save recovery email"}</Text></TouchableOpacity>
  </View>
  <View style={s.panel}>
   <View style={s.row}><Text style={s.panelTitle}>Recorded sign-in activity</Text><TouchableOpacity onPress={()=>void load()}><Ionicons name="refresh" size={19} color={BLUE}/></TouchableOpacity></View>
   <Text style={s.copy}>These records help you review recent activity. They do not prove that a session is currently active and cannot remotely revoke a device session.</Text>
   {loading?<ActivityIndicator color={BLUE}/>:events.length?events.map(event=><View key={event.id} style={s.event}>
    <View style={s.eventIcon}><Ionicons name="phone-portrait-outline" size={18} color={BLUE}/></View>
    <View style={s.flex}><Text style={s.eventTitle}>{event.device??"Unknown device"} · {event.platform??"Unknown platform"}</Text><Text style={s.small}>{event.country??"Unknown location"} · {new Date(event.created_at).toLocaleString()}</Text></View>
    <Text style={s.eventBadge}>Recorded</Text>
   </View>):<Text style={s.copy}>No sign-ins recorded yet.</Text>}
  </View>
  {message?<Text style={s.message}>{message}</Text>:null}
 </ScrollView>;
}

const s=StyleSheet.create({
 root: {flex:1,backgroundColor: "#FFFFFF"},content:{padding:16,paddingBottom:36,gap:13},back:{minHeight:44,flexDirection:"row",alignItems:"center",gap:7},backText:{color:BLUE,fontFamily: "Roboto", fontSize:13,fontWeight: "600"},eyebrow:{fontFamily: "Roboto", fontSize:10,fontWeight: "600",letterSpacing:1,color:"#444746"},title:{fontFamily: "Roboto", fontSize:27,fontWeight: "600",color:"#1F1F1F"},copy:{fontFamily: "Roboto", fontSize:12,lineHeight:19,color:"#444746",marginTop:5},panel:{backgroundColor:"#FFF",borderWidth:1,borderColor:"#DADCE0",borderRadius:15,padding:15,gap:9},row:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:8},panelTitle:{fontFamily: "Roboto", fontSize:15,fontWeight: "600",color:"#1F1F1F",flexShrink:1},badge:{overflow:"hidden",borderRadius:20,backgroundColor:"#FFF4DF",color:"#8A641E",paddingHorizontal:9,paddingVertical:6,fontFamily: "Roboto", fontSize:10,fontWeight: "600"},label:{fontFamily: "Roboto", fontSize:12,fontWeight: "600",color:"#1F1F1F",marginTop:5},input:{minHeight:46,borderWidth:1,borderColor:"#DADCE0",borderRadius:9,paddingHorizontal:12,color:"#1F1F1F",fontFamily: "Roboto", fontSize:13,backgroundColor:"#FFF"},primary:{minHeight:46,borderRadius:24,backgroundColor:BLUE,alignItems:"center",justifyContent:"center",marginTop:4},primaryText:{color:"#FFF",fontFamily: "Roboto", fontSize:13,fontWeight: "600"},disabled:{opacity:.6},event:{flexDirection:"row",alignItems:"center",gap:9,paddingVertical:10,borderTopWidth:1,borderTopColor:"#EEF2F6"},eventIcon:{width:34,height:34,borderRadius:17,backgroundColor:"#D3E3FD",alignItems:"center",justifyContent:"center"},flex:{flex:1,minWidth:0},eventTitle:{fontFamily: "Roboto", fontSize:12,fontWeight: "600",color:"#1F1F1F"},small:{fontFamily: "Roboto", fontSize:10,color:"#444746",marginTop:3,lineHeight:15},eventBadge:{fontFamily: "Roboto", fontSize:9,fontWeight: "600",color:"#444746",backgroundColor:"#EFF2F6",borderRadius:20,paddingHorizontal:8,paddingVertical:5},message:{fontFamily: "Roboto", fontSize:12,lineHeight:18,color:"#334155",backgroundColor:"#D3E3FD",borderRadius:10,padding:11}
});
