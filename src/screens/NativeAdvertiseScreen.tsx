import React, { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { supabase } from "../lib/supabase";

const BLUE = "#0B57D0";
type Creative = "app_listing" | "website_banner" | "custom";
type Listing = { id:string; name:string; slug:string; tagline:string|null; kind:string; status:string; icon_url:string|null; banner_url:string|null; website_url:string|null };
type Campaign = { id:string; name:string; headline:string; status:string; budget_mwk:number; duration_days:number; placements:string[]; created_at:string; review_notes:string|null };
type Stats = { impressions:number; clicks:number };

export default function NativeAdvertiseScreen({onBack}:{onBack:()=>void}) {
 const [userId,setUserId]=useState<string|null>(null);
 const [listings,setListings]=useState<Listing[]>([]);
 const [campaigns,setCampaigns]=useState<Campaign[]>([]);
 const [stats,setStats]=useState<Record<string,Stats>>({});
 const [creative,setCreative]=useState<Creative>("app_listing");
 const [listingId,setListingId]=useState("");
 const [name,setName]=useState("");
 const [headline,setHeadline]=useState("");
 const [body,setBody]=useState("");
 const [imageUrl,setImageUrl]=useState("");
 const [destinationUrl,setDestinationUrl]=useState("");
 const [budget,setBudget]=useState("5000");
 const [days,setDays]=useState("7");
 const [placements,setPlacements]=useState<string[]>(["store","social_feed"]);
 const [loading,setLoading]=useState(true);
 const [submitting,setSubmitting]=useState(false);
 const [message,setMessage]=useState("");

 const selected=listings.find(x=>x.id===listingId)??null;
 const activeCount=useMemo(()=>campaigns.filter(x=>x.status==="approved").length,[campaigns]);

 const load=async()=>{
  setLoading(true); setMessage("");
  const auth=await supabase.auth.getUser();
  if(auth.error||!auth.data.user){setMessage("Sign in to manage advertising campaigns.");setLoading(false);return;}
  const id=auth.data.user.id;setUserId(id);
  const [products,ads]=await Promise.all([
   supabase.from("listings").select("id,name,slug,tagline,kind,status,icon_url,banner_url,website_url").eq("developer_id",id).in("status",["draft","pending","published"]).in("kind",["app","website"]).order("updated_at",{ascending:false}),
   (supabase as any).from("ad_campaigns").select("id,name,headline,status,budget_mwk,duration_days,placements,created_at,review_notes").eq("advertiser_id",id).order("created_at",{ascending:false})
  ]);
  if(products.error)setMessage(products.error.message);else setListings((products.data??[]) as Listing[]);
  if(ads.error){setMessage(ads.error.message);setCampaigns([]);}else{
   const rows=(ads.data??[]) as Campaign[];setCampaigns(rows);
   if(rows.length){
    const events=await (supabase as any).from("ad_events").select("campaign_id,event_type").in("campaign_id",rows.map(x=>x.id));
    if(!events.error){const next:Record<string,Stats>={};for(const e of events.data??[]){const v=next[e.campaign_id]??{impressions:0,clicks:0};if(e.event_type==="impression")v.impressions++;if(e.event_type==="click")v.clicks++;next[e.campaign_id]=v;}setStats(next);}
   }else setStats({});
  }
  setLoading(false);
 };

 useEffect(()=>{void load();},[]);

 const chooseCreative=(value:Creative)=>{
  setCreative(value);setListingId("");setPlacements(value==="custom"?["social_feed"]:["store","social_feed"]);
 };
 const togglePlacement=(value:string)=>{
  setPlacements(current=>current.includes(value)?current.filter(x=>x!==value):[...current,value]);
 };
 const submit=async()=>{
  if(!userId){setMessage("Sign in to create a campaign.");return;}
  if(name.trim().length<3){setMessage("Campaign name must be at least 3 characters.");return;}
  if(creative==="app_listing"&&(!selected||selected.kind!=="app")){setMessage("Select one of your app listings.");return;}
  if(creative==="website_banner"&&listingId&&(!selected||selected.kind!=="website")){setMessage("Select a website listing.");return;}
  if(creative==="custom"&&placements.includes("store")){setMessage("Custom adverts can only appear in Social Mode.");return;}
  const destination=selected?(creative==="app_listing"?`https://malawian-app-store-j6pm.vercel.app/apps/${selected.slug}`:selected.website_url||destinationUrl.trim()):destinationUrl.trim();
  const image=imageUrl.trim()||(creative==="website_banner"?selected?.banner_url||selected?.icon_url:"")||"";
  if(!/^https:\/\/.+/.test(destination)){setMessage("Destination must be a secure https:// URL.");return;}
  if(imageUrl.trim()&&!/^https:\/\/.+/.test(imageUrl.trim())){setMessage("Custom image URL must start with https://.");return;}
  if(creative==="website_banner"&&!image){setMessage("Add a banner image for the website advert.");return;}
  if(creative==="website_banner"&&selected&&!selected.website_url&&!destinationUrl.trim()){setMessage("Add a website URL to the selected website listing.");return;}
  if(creative==="custom"&&!headline.trim()){setMessage("Add an advert headline.");return;}
  const amount=Number(budget),duration=Number(days);
  if(!Number.isInteger(amount)||amount<1000){setMessage("Minimum proposed budget is MK1,000.");return;}
  if(!Number.isInteger(duration)||duration<1||duration>90){setMessage("Campaign duration must be between 1 and 90 days.");return;}
  if(!placements.length){setMessage("Choose at least one placement.");return;}
  setSubmitting(true);setMessage("");
  const now=new Date();
  const {error}=await supabase.from("ad_campaigns").insert({
   advertiser_id:userId,name:name.trim(),creative_type:creative,listing_id:selected?.id??null,
   headline:headline.trim()||selected?.name||name.trim(),body:body.trim()||selected?.tagline||null,
   image_url:image||null,destination_url:destination,placements,duration_days:duration,budget_mwk:amount,
   starts_at:now.toISOString(),ends_at:new Date(now.getTime()+duration*86400000).toISOString(),status:"pending"
  });
  if(error)setMessage(error.message);else{
   setName("");setHeadline("");setBody("");setImageUrl("");setDestinationUrl("");setListingId("");
   setCreative("app_listing");setPlacements(["store","social_feed"]);
   await load();setMessage("Campaign submitted for MAS review. No payment has been collected.");
  }
  setSubmitting(false);
 };

 const field=(label:string,value:string,set:(v:string)=>void,placeholder:string,opts:{multiline?:boolean;keyboardType?:"default"|"numeric"|"url"}={})=><View style={s.field}>
  <Text style={s.label}>{label}</Text><TextInput value={value} onChangeText={set} placeholder={placeholder} keyboardType={opts.keyboardType??"default"} multiline={opts.multiline} style={[s.input,opts.multiline&&s.textarea]}/>
 </View>;
 const button=(label:string,onPress:()=>void,active:boolean)=> <TouchableOpacity onPress={onPress} style={[s.chip,active&&s.chipActive]}><Text style={[s.chipText,active&&s.chipTextActive]}>{label}</Text></TouchableOpacity>;

 return <ScrollView style={s.screen} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
  <TouchableOpacity onPress={onBack} style={s.back}><Ionicons name="arrow-back" size={19} color={BLUE}/><Text style={s.backText}>Developer dashboard</Text></TouchableOpacity>
  <Text style={s.eyebrow}>PROMOTE YOUR PRODUCTS</Text><Text style={s.title}>Ads Manager</Text>
  <Text style={s.copy}>Create campaigns, submit adverts for review and monitor campaign activity.</Text>
  <View style={s.notice}><Text style={s.noticeTitle}>Pilot mode. No payment is collected.</Text><Text style={s.copy}>Budgets are proposed amounts, not charges. Campaigns require manual approval. Checkout, billing and verified delivery are not connected yet.</Text></View>
  <View style={s.panel}>
   <Text style={s.panelTitle}>Create an advert</Text><Text style={s.copy}>Choose what you are promoting and where it should appear.</Text>
   <Text style={s.label}>Advert type</Text>
   <View style={s.chips}>{/* explicit controls keep each creative action clear */}{button("App",()=>chooseCreative("app_listing"),creative==="app_listing")}{button("Website",()=>chooseCreative("website_banner"),creative==="website_banner")}{button("Custom",()=>chooseCreative("custom"),creative==="custom")}</View>
   {creative!=="custom"?<><Text style={s.label}>Select your listing</Text><View style={s.chips}>{listings.filter(x=>creative==="app_listing"?x.kind==="app":x.kind==="website").map(x=>button(x.name,()=>setListingId(x.id),listingId===x.id))}</View>{!loading&&!listings.some(x=>creative==="app_listing"?x.kind==="app":x.kind==="website")?<Text style={s.small}>No eligible listing found. Create a listing first.</Text>:null}</>:null}
   {field("Campaign name",name,setName,"Product launch campaign")}
   {field("Advert headline",headline,setHeadline,"What should people notice?")}
   {field("Description",body,setBody,"Explain what you are promoting.",{multiline:true})}
   {field("Image URL (optional)",imageUrl,setImageUrl,"https://…",{keyboardType:"url"})}
   {field("Destination URL",destinationUrl,setDestinationUrl,"https://example.com",{keyboardType:"url"})}
   <Text style={s.label}>Placements</Text><View style={s.chips}>{creative!=="custom"?button("App Store",()=>togglePlacement("store"),placements.includes("store")):null}{button("Social Mode",()=>togglePlacement("social_feed"),placements.includes("social_feed"))}</View>
   {field("Proposed budget (MWK)",budget,setBudget,"5000",{keyboardType:"numeric"})}
   {field("Duration (days)",days,setDays,"7",{keyboardType:"numeric"})}
   <TouchableOpacity disabled={submitting} onPress={()=>void submit()} style={[s.primary,submitting&&s.disabled]}><Text style={s.primaryText}>{submitting?"Submitting…":"Submit for review"}</Text></TouchableOpacity>
  </View>
  <View style={s.panel}><View style={s.row}><Text style={s.panelTitle}>Your campaigns</Text><TouchableOpacity onPress={()=>void load()}><Ionicons name="refresh" size={19} color={BLUE}/></TouchableOpacity></View>
   <Text style={s.small}>{activeCount} approved campaign{activeCount===1?"":"s"}</Text>
   {loading?<ActivityIndicator color={BLUE}/>:campaigns.length?campaigns.map(c=><View key={c.id} style={s.campaign}>
    <View style={s.row}><View style={s.flex}><Text style={s.campaignTitle}>{c.name}</Text><Text style={s.small}>{c.headline}</Text></View><Text style={[s.status,c.status==="approved"?s.approved:c.status==="rejected"?s.rejected:s.pending]}>{c.status}</Text></View>
    <Text style={s.small}>MK{Number(c.budget_mwk??0).toLocaleString()} proposed · {c.duration_days} days · {(c.placements??[]).join(", ")}</Text>
    <View style={s.row}><Text style={s.small}>Impressions: {stats[c.id]?.impressions??0}</Text><Text style={s.small}>Clicks: {stats[c.id]?.clicks??0}</Text></View>
    {c.review_notes?<Text style={s.copy}>Review note: {c.review_notes}</Text>:null}
    {c.status==="approved"?<TouchableOpacity onPress={async()=>{const {error}=await supabase.from("ad_campaigns").update({status:"paused"}).eq("id",c.id);setMessage(error?.message??"Campaign paused.");if(!error)await load();}} style={s.pause}><Text style={s.pauseText}>Pause campaign</Text></TouchableOpacity>:null}
   </View>):<Text style={s.copy}>No campaigns yet. Your submitted campaigns will appear here.</Text>}
  </View>
  {message?<Text style={s.message}>{message}</Text>:null}
 </ScrollView>;
}

const s=StyleSheet.create({
 screen: {flex:1,backgroundColor:"#FFFFFF"},content:{padding:16,paddingBottom:36,gap:13},back:{minHeight:44,flexDirection:"row",alignItems:"center",gap:7},backText:{ fontFamily: "Roboto",color:BLUE,fontSize:14,fontWeight:"700"},eyebrow:{ fontFamily: "Roboto",color:"#444746",fontSize:12,fontWeight: "700",letterSpacing:1.1},title:{ fontFamily: "Roboto",fontSize: 24,fontWeight:"700",color:"#1F1F1F"},copy:{ fontFamily: "Roboto",fontSize:14,lineHeight:18,color:"#444746",marginTop:4},notice:{backgroundColor:"#FFF8E8",borderWidth:1,borderColor:"#F1D8A7",borderRadius:14,padding:14},noticeTitle:{ fontFamily: "Roboto",fontSize:13,fontWeight: "700",color:"#805B16"},panel:{backgroundColor:"#FFF",borderWidth:1,borderColor:"#DADCE0",borderRadius: 12,padding:15,gap:10},panelTitle:{ fontFamily: "Roboto",fontSize:18,fontWeight: "700",color:"#1F1F1F"},label:{ fontFamily: "Roboto",fontSize:13,fontWeight:"700",color:"#1F1F1F",marginTop:4},field:{gap:5},input:{ fontFamily: "Roboto",width:"100%",minHeight:44,borderWidth:1,borderColor:"#DADCE0",borderRadius:9,paddingHorizontal:11,color:"#1F1F1F",backgroundColor:"#FFF",fontSize:14},textarea:{minHeight:88,textAlignVertical:"top",paddingVertical:10},chips:{flexDirection:"row",flexWrap:"wrap",gap:7},chip:{borderWidth:1,borderColor:"#DADCE0",borderRadius:20,paddingHorizontal:12,paddingVertical:9},chipActive:{backgroundColor:BLUE,borderColor:BLUE},chipText:{ fontFamily: "Roboto",fontSize:11,color:"#444746",fontWeight:"600"},chipTextActive:{color:"#FFF"},primary:{minHeight:46,borderRadius:24,backgroundColor:BLUE,alignItems:"center",justifyContent:"center",marginTop:5},primaryText:{ fontFamily: "Roboto",fontSize:14,color:"#FFF",fontWeight: "700"},disabled:{opacity:.6},row:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:8},flex:{flex:1,minWidth:0},campaign:{paddingVertical:12,borderTopWidth:1,borderTopColor:"#EDF1F5",gap:7},campaignTitle:{ fontFamily: "Roboto",fontSize:13,fontWeight: "700",color:"#1F1F1F"},small:{ fontFamily: "Roboto",fontSize:12,lineHeight:16,color:"#444746"},status:{ fontFamily: "Roboto",overflow:"hidden",borderRadius:20,paddingHorizontal:9,paddingVertical:5,fontSize:12,fontWeight: "700",textTransform:"capitalize"},approved:{backgroundColor:"#E8F7EF",color:"#167347"},rejected:{backgroundColor:"#FDECEC",color:"#A33B36"},pending:{backgroundColor:"#FFF4DF",color:"#8A641E"},pause:{alignSelf:"flex-start",paddingVertical:6},pauseText:{ fontFamily: "Roboto",color:BLUE,fontSize:12,fontWeight:"700"},message:{ fontFamily: "Roboto",backgroundColor:"#D3E3FD",padding:12,borderRadius:10,color:"#334155",fontSize:13,lineHeight:18}
});
