import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Image, KeyboardAvoidingView, Platform, ScrollView, type ScrollViewInstance, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { supabase } from "../lib/supabase";

type Message = { id: string; sender_id: string; recipient_id: string; body: string; created_at: string; read_at: string | null };
type Person = { id: string; display_name: string | null; developer_name: string | null; avatar_url: string | null };

export default function NativeDeveloperInboxScreen({ onBack, initialRecipientId = null, audience = "developer" }: { onBack: () => void; initialRecipientId?: string | null; audience?: "developer" | "customer" }) {
  const [userId, setUserId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [people, setPeople] = useState<Record<string, Person>>({});
  const [selectedPerson, setSelectedPerson] = useState<string | null>(initialRecipientId);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const threadScrollRef = useRef<ScrollViewInstance | null>(null);

  const load = useCallback(async () => {
    try {
      const { data: auth, error: authError } = await supabase.auth.getSession();
      if (authError) throw authError;
      const me = auth.session?.user?.id;
      if (!me) { setUserId(null); setMessages([]); setPeople({}); setError("Sign in to use your inbox."); return; }
      setUserId(me);
      const { data, error: messageError } = await supabase.from("developer_messages")
        .select("id,sender_id,recipient_id,body,created_at,read_at")
        .or("sender_id.eq." + me + ",recipient_id.eq." + me)
        .order("created_at", { ascending: true }).limit(500);
      if (messageError) throw messageError;
      const rows = (data ?? []) as Message[];
      setMessages(rows);
      const ids = [...new Set(rows.flatMap(row => [row.sender_id, row.recipient_id]).filter(id => id !== me))];
      if (initialRecipientId && !ids.includes(initialRecipientId)) ids.push(initialRecipientId);
      if (ids.length) {
        const { data: profiles, error: profileError } = await supabase.from("public_profiles")
          .select("id,display_name,developer_name,avatar_url").in("id", ids);
        if (profileError) throw profileError;
        const profileRows = (profiles ?? []) as Person[];
        const signedPeople = await Promise.all(profileRows.map(async (person) => {
          const avatarPath = person.avatar_url;
          if (!avatarPath || /^https:\/\//i.test(avatarPath)) return person;
          try {
            const { data: signed, error: signError } = await supabase.storage.from("app-assets").createSignedUrl(avatarPath, 60 * 60);
            return { ...person, avatar_url: signError ? null : signed?.signedUrl ?? null };
          } catch {
            return { ...person, avatar_url: null };
          }
        }));
        setPeople(Object.fromEntries(signedPeople.map(person => [person.id, person])));
      } else setPeople({});
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load messages.");
    } finally { setLoading(false); }
  }, [initialRecipientId]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const channel = supabase.channel("mas-developer-inbox")
      .on("postgres_changes", { event: "*", schema: "public", table: "developer_messages" }, () => { void load(); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [load]);

  const conversations = useMemo(() => {
    if (!userId) return [];
    const latest = new Map<string, Message>();
    messages.forEach(message => {
      const other = message.sender_id === userId ? message.recipient_id : message.sender_id;
      const previous = latest.get(other);
      if (!previous || Date.parse(message.created_at) > Date.parse(previous.created_at)) latest.set(other, message);
    });
    return [...latest.entries()].sort((a,b) => Date.parse(b[1].created_at)-Date.parse(a[1].created_at));
  }, [messages, userId]);

  const thread = useMemo(() => messages.filter(m => selectedPerson && ((m.sender_id===userId && m.recipient_id===selectedPerson) || (m.sender_id===selectedPerson && m.recipient_id===userId))), [messages, selectedPerson, userId]);

  useEffect(() => {
    if (!userId || !selectedPerson) return;
    const unread = thread.filter(m => m.sender_id === selectedPerson && m.recipient_id === userId && !m.read_at).map(m => m.id);
    if (!unread.length) return;
    const readAt = new Date().toISOString();
    void supabase.from("developer_messages").update({ read_at: readAt }).in("id", unread).eq("recipient_id", userId).then(({ error: e }) => {
      if (e) {
        setError("Messages were loaded, but read receipts could not be updated. " + e.message);
        return;
      }
      setMessages(current => current.map(m => unread.includes(m.id) ? { ...m, read_at: readAt } : m));
    });
  }, [thread, selectedPerson, userId]);

  const send = async () => {
    if (!userId || !selectedPerson || !draft.trim() || busy) return;
    if (draft.trim().length > 4000) { setError("Messages are limited to 4,000 characters."); return; }
    setBusy(true); setError("");
    try {
      const { error: sendError } = await supabase.from("developer_messages").insert({ sender_id: userId, recipient_id: selectedPerson, body: draft.trim() });
      if (sendError) throw sendError;
      setDraft("");
      await load();
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : "Could not send this message.");
    } finally {
      setBusy(false);
    }
  };

  const personName = (id: string) => people[id]?.developer_name || people[id]?.display_name || "MAS member";
  const unreadFor = (id: string) => messages.filter(m => m.sender_id === id && m.recipient_id === userId && !m.read_at).length;

  return <View style={s.root}>
    <View style={s.header}>
      <TouchableOpacity onPress={() => selectedPerson ? setSelectedPerson(null) : onBack()} style={s.back}><Ionicons name="arrow-back" size={22} color="#263449" /></TouchableOpacity>
      <Text style={s.title}>{selectedPerson ? personName(selectedPerson) : audience === "customer" ? "Messages" : "Inbox"}</Text>
      {selectedPerson ? <Text style={s.private}>{audience === "customer" ? "Developer conversation" : "Private conversation"}</Text> : null}
    </View>
    {error ? <Text style={s.error}>{error}</Text> : null}
    {loading ? <ActivityIndicator color="#0875DF" style={{ marginTop: 20 }} /> : selectedPerson ? <KeyboardAvoidingView style={s.threadHost} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <ScrollView ref={threadScrollRef} style={s.thread} contentContainerStyle={s.threadContent} keyboardShouldPersistTaps="handled" onContentSizeChange={() => threadScrollRef.current?.scrollToEnd({ animated: true })}>
        {thread.length ? thread.map(m => <View key={m.id} style={[s.bubble, m.sender_id===userId ? s.mine : s.theirs]}><Text style={m.sender_id===userId ? s.mineText : s.theirText}>{m.body}</Text><Text style={s.time}>{new Date(m.created_at).toLocaleString()}</Text></View>) : <Text style={s.empty}>Start a private conversation with {personName(selectedPerson)}.</Text>}
      </ScrollView>
      <View style={s.composer}><TextInput value={draft} onChangeText={setDraft} placeholder="Write a message…" placeholderTextColor="#6B7280" multiline maxLength={4000} style={s.input}/><TouchableOpacity accessibilityRole="button" accessibilityLabel="Send message" accessibilityState={{ disabled: !draft.trim() || busy }} disabled={!draft.trim() || busy} onPress={() => void send()} style={[s.send, (!draft.trim() || busy) && s.sendDisabled]}><Ionicons name="send" size={18} color="#FFFFFF"/></TouchableOpacity></View>
    </KeyboardAvoidingView> : <ScrollView contentContainerStyle={s.list}>
      {!conversations.length ? <Text style={s.empty}>{audience === "customer" ? "Your messages with app and website developers will appear here. Open a developer profile and tap Message to start a conversation." : "Your inbox is empty. Messages from customers and developers will appear here."}</Text> : conversations.map(([id,last]) => <TouchableOpacity key={id} onPress={() => setSelectedPerson(id)} style={s.person}>
        <View style={s.avatar}>{people[id]?.avatar_url ? <Image source={{uri:people[id].avatar_url}} style={s.avatarImage}/> : <Text style={s.avatarLetter}>{personName(id).slice(0,1).toUpperCase()}</Text>}</View>
        <View style={s.personCopy}><Text style={s.personName}>{personName(id)}</Text><Text numberOfLines={1} style={s.preview}>{last.sender_id===userId ? "You: " : ""}{last.body}</Text></View>
        <View style={s.trailing}>{unreadFor(id)>0 ? <View style={s.badge}><Text style={s.badgeText}>{unreadFor(id)}</Text></View> : null}<Text style={s.time}>{new Date(last.created_at).toLocaleDateString()}</Text></View>
      </TouchableOpacity>)}
    </ScrollView>}
  </View>;
}

const s = StyleSheet.create({
  root:{flex:1,minHeight:0,backgroundColor:"#FFFFFF"},
  header:{minHeight:58,flexDirection:"row",alignItems:"center",paddingHorizontal:14,borderBottomWidth:1,borderBottomColor:"#D5DFEA",gap:12},
  back:{width:38,height:42,alignItems:"center",justifyContent:"center"},
  title:{fontFamily:"Roboto",fontSize:20,fontWeight:"700",color:"#263449",flexShrink:1},
  private:{fontFamily:"Roboto",fontSize:11,color:"#667085",marginLeft:"auto"},
  error:{fontFamily:"Roboto",fontSize:12,color:"#B3261E",padding:12},
  threadHost:{flex:1,minHeight:0},
  thread:{flex:1},
  threadContent:{padding:16,gap:10,flexGrow:1,justifyContent:"flex-end"},
  bubble:{maxWidth:"84%",padding:11,borderRadius: 12},
  mine:{alignSelf:"flex-end",backgroundColor:"#E8F0FE",borderBottomRightRadius:4},
  theirs:{alignSelf:"flex-start",backgroundColor:"#F1F5FA",borderBottomLeftRadius:4},
  mineText:{fontFamily:"Roboto",fontSize:14,color:"#263449"},
  theirText:{fontFamily:"Roboto",fontSize:14,color:"#263449"},
  time:{fontFamily:"Roboto",fontSize:10,color:"#667085",marginTop:5},
  empty:{fontFamily:"Roboto",fontSize:14,color:"#667085",padding:20,lineHeight:21},
  composer:{flexDirection:"row",alignItems:"flex-end",gap:8,padding:12,borderTopWidth:1,borderTopColor:"#D5DFEA"},
  input:{flex:1,maxHeight:110,minHeight:44,padding:11,borderRadius:20,backgroundColor:"#F1F5FA",color:"#263449",fontFamily:"Roboto",fontSize:14},
  send:{width:44,height:44,borderRadius:22,alignItems:"center",justifyContent:"center",backgroundColor:"#0875DF"},
  sendDisabled:{opacity:0.45},
  list:{paddingHorizontal:16},
  person:{minHeight:76,flexDirection:"row",alignItems:"center",gap:12,borderBottomWidth:1,borderBottomColor:"#D5DFEA"},
  avatar:{width:46,height:46,borderRadius:23,backgroundColor:"#E8F0FE",alignItems:"center",justifyContent:"center",overflow:"hidden"},
  avatarImage:{width:46,height:46,borderRadius:23},
  avatarLetter:{fontFamily:"Roboto",fontSize:17,fontWeight:"700",color:"#0875DF"},
  personCopy:{flex:1,minWidth:0},
  personName:{fontFamily:"Roboto",fontSize:14,fontWeight:"700",color:"#263449"},
  preview:{fontFamily:"Roboto",fontSize:12,color:"#667085",marginTop:4},
  trailing:{alignItems:"flex-end",gap:5},
  badge:{minWidth:20,height:20,borderRadius:10,backgroundColor:"#0875DF",alignItems:"center",justifyContent:"center",paddingHorizontal:5},
  badgeText:{fontFamily:"Roboto",fontSize:10,fontWeight:"700",color:"#FFFFFF"}
});
