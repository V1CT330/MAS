import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { ActivityIndicator, Linking, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { supabase } from "../lib/supabase";

type RangeKey = "7d" | "30d" | "90d" | "custom";
type EventRow = { created_at: string; device: string | null; country: string | null; listing_id: string };
type Listing = { id: string; name: string; kind: string; category: string | null; status: string; downloads: number | null; rating_avg: number | null; rating_count: number | null };
type Subscription = { plan: string | null; status: string | null; current_period_end: string | null } | null;
type Bounds = { start: Date; end: Date; previousStart: Date; previousEnd: Date; duration: number };
type TrendRow = { key: string; label: string; installs: number; views: number };

const DAY = 24 * 60 * 60 * 1000;
const EMPTY_EVENTS = { installs: [] as EventRow[], views: [] as EventRow[] };

function hasProAccess(value: Subscription) {
  if (!value || value.plan !== "pro" || (value.status !== "active" && value.status !== "cancelled" && value.status !== "trialing")) return false;
  const end = value.current_period_end ? Date.parse(value.current_period_end) : NaN;
  return Number.isFinite(end) && end > Date.now();
}

function isoDate(value: Date) {
  return value.getFullYear() + "-" + String(value.getMonth() + 1).padStart(2, "0") + "-" + String(value.getDate()).padStart(2, "0");
}

function rangeFor(key: RangeKey, customStart: string, customEnd: string): Bounds {
  const end = new Date();
  end.setHours(23, 59, 59, 999);
  const isCustom = key === "custom";
  let start = new Date(end);
  start.setHours(0, 0, 0, 0);

  if (!isCustom) {
    const days = key === "7d" ? 7 : key === "90d" ? 90 : 30;
    start.setDate(start.getDate() - (days - 1));
  } else {
    if (customStart) {
      const selectedStart = new Date(customStart + "T00:00:00");
      if (Number.isFinite(selectedStart.getTime())) start = selectedStart;
    } else {
      start.setDate(start.getDate() - 29);
    }
    if (customEnd) {
      const selectedEnd = new Date(customEnd + "T23:59:59.999");
      if (Number.isFinite(selectedEnd.getTime())) end.setTime(selectedEnd.getTime());
    }
  }

  if (start > end) {
    start = new Date(end);
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - 29);
  }

  const calendarDay = (value: Date) => Date.UTC(value.getFullYear(), value.getMonth(), value.getDate());
  const rawDuration = Math.floor((calendarDay(end) - calendarDay(start)) / DAY) + 1;
  const duration = Math.min(365, Math.max(1, rawDuration));
  if (!isCustom || rawDuration > 365) {
    start = new Date(end);
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - (duration - 1));
  }

  const previousEnd = new Date(start.getTime() - 1);
  const previousStart = new Date(start);
  previousStart.setDate(previousStart.getDate() - duration);
  previousStart.setHours(0, 0, 0, 0);
  return { start, end, previousStart, previousEnd, duration };
}


function customDateError(start: string, end: string) {
  const datePattern = /^\d{4}-\d{2}-\d{2}$/;
  if (!datePattern.test(start) || !datePattern.test(end)) return "Enter both dates in YYYY-MM-DD format.";
  const parsedStart = new Date(start + "T00:00:00");
  const parsedEnd = new Date(end + "T00:00:00");
  if (!Number.isFinite(parsedStart.getTime()) || !Number.isFinite(parsedEnd.getTime()) || isoDate(parsedStart) !== start || isoDate(parsedEnd) !== end) {
    return "One of the selected dates is invalid.";
  }
  if (start > end) return "The start date must not be after the end date.";
  if (end > isoDate(new Date())) return "The end date cannot be in the future.";
  const calendarDay = (value: Date) => Date.UTC(value.getFullYear(), value.getMonth(), value.getDate());
  const days = Math.floor((calendarDay(parsedEnd) - calendarDay(parsedStart)) / DAY) + 1;
  if (days > 365) return "Choose a reporting period of 365 days or less.";
  return "";
}

async function fetchEvents(table: "install_events" | "view_events", listingIds: string[], startIso: string, endIso: string): Promise<EventRow[]> {
  const pageSize = 1000;
  const rows: EventRow[] = [];
  for (let offset = 0; ; offset += pageSize) {
    const result = table === "install_events"
      ? await supabase.from("install_events").select("created_at,device,country,listing_id").in("listing_id", listingIds).gte("created_at", startIso).lte("created_at", endIso).order("created_at", { ascending: true }).range(offset, offset + pageSize - 1)
      : await supabase.from("view_events").select("created_at,device,country,listing_id").in("listing_id", listingIds).gte("created_at", startIso).lte("created_at", endIso).order("created_at", { ascending: true }).range(offset, offset + pageSize - 1);
    if (result.error) throw result.error;
    const page = (result.data ?? []) as EventRow[];
    rows.push(...page);
    if (page.length < pageSize) break;
  }
  return rows;
}

function within(row: EventRow, start: Date, end: Date) {
  const time = Date.parse(row.created_at);
  return Number.isFinite(time) && time >= start.getTime() && time <= end.getTime();
}

function tally(rows: EventRow[], key: "device" | "country") {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const label = row[key]?.trim() || "Unknown";
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return [...counts.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
}

function makeTrend(installs: EventRow[], views: EventRow[], start: Date, end: Date, duration: number): TrendRow[] {
  const daily = duration <= 90;
  const count = daily
    ? duration
    : (end.getFullYear() - start.getFullYear()) * 12 + end.getMonth() - start.getMonth() + 1;
  const formatter = new Intl.DateTimeFormat("en", daily ? { month: "short", day: "numeric" } : { month: "short", year: "2-digit" });
  const rows: TrendRow[] = [];
  for (let index = 0; index < count; index += 1) {
    let from: Date;
    let to: Date;
    if (daily) {
      from = new Date(start);
      from.setDate(start.getDate() + index);
      from.setHours(0, 0, 0, 0);
      to = new Date(from);
      to.setHours(23, 59, 59, 999);
    } else {
      const monthStart = new Date(start.getFullYear(), start.getMonth() + index, 1);
      from = index === 0 ? new Date(start) : monthStart;
      to = new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 0, 23, 59, 59, 999);
    }
    if (from > end) break;
    const bucketEnd = to > end ? end : to;
    rows.push({
      key: from.toISOString(),
      label: formatter.format(from),
      installs: installs.filter((row) => within(row, from, bucketEnd)).length,
      views: views.filter((row) => within(row, from, bucketEnd)).length,
    });
  }
  return rows;
}

const number = (value: number) => new Intl.NumberFormat("en").format(value);

function kindLabel(kind: string) {
  if (kind === "website") return "Website";
  if (kind === "ai_agent") return "AI agent";
  if (kind === "extension") return "Browser extension";
  return "App";
}

export default function NativeAnalyticsScreen({ onBack }: { onBack: () => void }) {
  const [range, setRange] = useState<RangeKey>("30d");
  const initialEnd = isoDate(new Date());
  const initialStart = isoDate(new Date(Date.now() - 29 * DAY));
  const [customStart, setCustomStart] = useState(initialStart);
  const [customEnd, setCustomEnd] = useState(initialEnd);
  const [appliedStart, setAppliedStart] = useState(initialStart);
  const [appliedEnd, setAppliedEnd] = useState(initialEnd);
  const [productSearch, setProductSearch] = useState("");
  const [selectedProduct, setSelectedProduct] = useState("all");
  const [subscription, setSubscription] = useState<Subscription>(null);
  const [events, setEvents] = useState(EMPTY_EVENTS);
  const [listings, setListings] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");

  const bounds = useMemo(() => rangeFor(range, appliedStart, appliedEnd), [range, appliedStart, appliedEnd]);
  const dateError = range === "custom" ? customDateError(customStart, customEnd) : "";

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!auth.user) throw new Error("Sign in to view developer analytics.");
      const id = auth.user.id;
      const [subResult, listingResult] = await Promise.all([
        supabase.from("subscriptions").select("plan,status,current_period_end").eq("user_id", id).maybeSingle(),
        supabase.from("listings").select("id,name,kind,category,status,downloads,rating_avg,rating_count").eq("developer_id", id).order("updated_at", { ascending: false }),
      ]);
      if (subResult.error) throw subResult.error;
      if (listingResult.error) throw listingResult.error;
      const sub = (subResult.data ?? null) as Subscription;
      const products = (listingResult.data ?? []) as Listing[];
      setSubscription(sub);
      setListings(products);
      if (products.length === 0) { setEvents(EMPTY_EVENTS); return; }
      const ids = products.map((item) => item.id);
      const startIso = bounds.previousStart.toISOString();
      const endIso = bounds.end.toISOString();
      const [installs, views] = await Promise.all([
        fetchEvents("install_events", ids, startIso, endIso),
        fetchEvents("view_events", ids, startIso, endIso),
      ]);
      setEvents({ installs, views });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load analytics.");
      setEvents(EMPTY_EVENTS);
    } finally {
      setLoading(false);
    }
  }, [bounds]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (selectedProduct !== "all" && !listings.some((item) => item.id === selectedProduct)) setSelectedProduct("all");
  }, [listings, selectedProduct]);

  const selectedIds = useMemo(() => selectedProduct === "all" ? new Set(listings.map((item) => item.id)) : new Set([selectedProduct]), [listings, selectedProduct]);
  const currentInstalls = useMemo(() => events.installs.filter((row) => selectedIds.has(row.listing_id) && within(row, bounds.start, bounds.end)), [events, selectedIds, bounds]);
  const currentViews = useMemo(() => events.views.filter((row) => selectedIds.has(row.listing_id) && within(row, bounds.start, bounds.end)), [events, selectedIds, bounds]);
  const previousInstalls = useMemo(() => events.installs.filter((row) => selectedIds.has(row.listing_id) && within(row, bounds.previousStart, bounds.previousEnd)), [events, selectedIds, bounds]);
  const previousViews = useMemo(() => events.views.filter((row) => selectedIds.has(row.listing_id) && within(row, bounds.previousStart, bounds.previousEnd)), [events, selectedIds, bounds]);

  const selectedListings = listings.filter((item) => selectedIds.has(item.id));
  const appIds = new Set(listings.filter((item) => item.kind !== "website").map((item) => item.id));
  const websiteIds = new Set(listings.filter((item) => item.kind === "website").map((item) => item.id));
  const appInstalls = currentInstalls.filter((row) => appIds.has(row.listing_id));
  const websiteVisits = currentInstalls.filter((row) => websiteIds.has(row.listing_id));
  const appViews = currentViews.filter((row) => appIds.has(row.listing_id));
  const previousAppInstalls = previousInstalls.filter((row) => appIds.has(row.listing_id));
  const previousAppViews = previousViews.filter((row) => appIds.has(row.listing_id));
  const conversion = appViews.length ? appInstalls.length / appViews.length * 100 : 0;
  const previousConversion = previousAppViews.length ? previousAppInstalls.length / previousAppViews.length * 100 : 0;
  const ratingCount = selectedListings.reduce((sum, item) => sum + Number(item.rating_count ?? 0), 0);
  const weightedRating = selectedListings.reduce((sum, item) => sum + Number(item.rating_avg ?? 0) * Number(item.rating_count ?? 0), 0);
  const averageRating = ratingCount ? weightedRating / ratingCount : 0;
  const trend = useMemo(() => makeTrend(currentInstalls, currentViews, bounds.start, bounds.end, bounds.duration), [currentInstalls, currentViews, bounds]);
  const deviceData = tally([...currentInstalls, ...currentViews], "device").slice(0, 6);
  const countryData = tally([...currentInstalls, ...currentViews], "country").slice(0, 6);
  const maxDeviceCount = Math.max(1, ...deviceData.map((item) => item.value));
  const maxCountryCount = Math.max(1, ...countryData.map((item) => item.value));
  const productRows = selectedListings.map((item) => {
    const views = currentViews.filter((row) => row.listing_id === item.id).length;
    const installs = currentInstalls.filter((row) => row.listing_id === item.id).length;
    return { item, views, installs, conversion: views ? installs / views * 100 : 0 };
  }).sort((a, b) => b.installs - a.installs);
  const filteredProducts = listings.filter((item) => item.name.toLowerCase().includes(productSearch.trim().toLowerCase()));
  const maxValue = Math.max(1, ...trend.map((row) => Math.max(row.views, row.installs)));
  const pro = hasProAccess(subscription);
  const published = listings.filter((item) => item.status === "published").length;
  const periodLabel = isoDate(bounds.start) + " to " + isoDate(bounds.end);

  const exportCsv = async () => {
    if (productRows.length === 0 || exporting) return;
    setExportError("");
    setExporting(true);
    try {
      if (!(await Sharing.isAvailableAsync())) {
        throw new Error("File sharing is not available on this device.");
      }
      const rows = [
        ["Product", "Type", "Status", "Views in period", "Installs / visits in period", "Conversion rate", "Lifetime installs / visits", "Average rating", "Rating count"],
        ...productRows.map(({ item, views, installs, conversion: rate }) => [
          item.name,
          kindLabel(item.kind),
          item.status,
          String(views),
          String(installs),
          `${rate.toFixed(2)}%`,
          String(item.downloads ?? 0),
          String(item.rating_avg ?? 0),
          String(item.rating_count ?? 0),
        ]),
      ];
      const csv = "\uFEFF" + rows
        .map((row) => row.map((value) => `"${String(value).replace(/"/g, '""')}"`).join(","))
        .join("\r\n");
      const filename = `mas-analytics-${isoDate(bounds.start)}-to-${isoDate(bounds.end)}-${Date.now()}.csv`;
      const file = new File(Paths.cache, filename);
      file.create();
      await file.write(csv);
      await Sharing.shareAsync(file.uri, {
        dialogTitle: "Share MAS analytics report",
        mimeType: "text/csv",
      });
    } catch (e) {
      setExportError(e instanceof Error ? e.message : "Could not export the analytics report.");
    } finally {
      setExporting(false);
    }
  };

  const applyCustomRange = () => {
    if (dateError) {
      setError(dateError);
      return;
    }
    setError("");
    setAppliedStart(customStart);
    setAppliedEnd(customEnd);
  };

  return <ScrollView showsVerticalScrollIndicator={false} style={styles.root} contentContainerStyle={styles.content}>
    <TouchableOpacity accessibilityRole="button" onPress={onBack} style={styles.back}><Ionicons name="arrow-back" size={18} color="#0B57D0" /><Text style={styles.backText}>Developer dashboard</Text></TouchableOpacity>
    <View style={styles.headerRow}>
      <View style={styles.headerCopy}>
        <Text style={styles.kicker}>DEVELOPER MODE</Text>
        <Text style={styles.heading}>Analytics</Text>
        <Text style={styles.subtitle}>Product performance from your MAS developer account.</Text>
      </View>
      {!loading && !error ? <TouchableOpacity onPress={() => void exportCsv()} disabled={exporting || productRows.length === 0} style={[styles.exportButton, (exporting || productRows.length === 0) && styles.disabled]}>
        <Ionicons name="download-outline" size={16} color="#0B57D0" /><Text style={styles.exportText}>{exporting ? "Preparing…" : "Export CSV"}</Text>
      </TouchableOpacity> : null}
    </View>
    {loading ? <ActivityIndicator color="#0B57D0" style={{ marginTop: 28 }} /> : null}
    {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    {exportError ? <Text accessibilityRole="alert" style={styles.inlineError}>{exportError}</Text> : null}
    {!loading && !error ? <>
      <View style={styles.section}>
        <Text style={styles.sectionLabel}>REPORTING PERIOD</Text>
        <ScrollView showsVerticalScrollIndicator={false} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.ranges}>
          {(["7d", "30d", "90d", "custom"] as RangeKey[]).map((item) => <TouchableOpacity key={item} onPress={() => { setRange(item); setError(""); }} style={[styles.range, range === item && styles.rangeActive]}><Text style={[styles.rangeText, range === item && styles.rangeTextActive]}>{item === "custom" ? "Custom" : item.toUpperCase()}</Text></TouchableOpacity>)}
        </ScrollView>
        {range === "custom" ? <View style={styles.dateRow}>
          <View style={styles.dateField}><Text style={styles.inputLabel}>From</Text><TextInput value={customStart} onChangeText={setCustomStart} placeholder="YYYY-MM-DD" maxLength={10} autoCapitalize="none" keyboardType="numbers-and-punctuation" style={styles.dateInput} accessibilityLabel="Analytics start date" /></View>
          <View style={styles.dateField}><Text style={styles.inputLabel}>To</Text><TextInput value={customEnd} onChangeText={setCustomEnd} placeholder="YYYY-MM-DD" maxLength={10} autoCapitalize="none" keyboardType="numbers-and-punctuation" style={styles.dateInput} accessibilityLabel="Analytics end date" /></View>
          <TouchableOpacity onPress={applyCustomRange} disabled={Boolean(dateError)} style={[styles.applyButton, Boolean(dateError) && styles.disabled]}><Text style={styles.applyText}>Apply</Text></TouchableOpacity>
        </View> : null}
        {range === "custom" && dateError ? <Text style={styles.inlineError}>{dateError}</Text> : null}
        <Text style={styles.periodText}>{periodLabel} · Compared with the preceding {bounds.duration}-day period</Text>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionLabel}>PRODUCT FILTER</Text>
        <TextInput value={productSearch} onChangeText={setProductSearch} placeholder="Search your products" autoCapitalize="none" style={styles.searchInput} accessibilityLabel="Search analytics products" />
        <ScrollView showsVerticalScrollIndicator={false} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.productFilters}>
          <TouchableOpacity onPress={() => setSelectedProduct("all")} style={[styles.productFilter, selectedProduct === "all" && styles.productFilterActive]}><Text style={[styles.productFilterText, selectedProduct === "all" && styles.productFilterTextActive]}>All products</Text></TouchableOpacity>
          {filteredProducts.map((item) => <TouchableOpacity key={item.id} onPress={() => setSelectedProduct(item.id)} style={[styles.productFilter, selectedProduct === item.id && styles.productFilterActive]}><Text numberOfLines={1} style={[styles.productFilterText, selectedProduct === item.id && styles.productFilterTextActive]}>{item.name}</Text></TouchableOpacity>)}
        </ScrollView>
        {filteredProducts.length === 0 ? <Text style={styles.empty}>No products match that search.</Text> : null}
      </View>

      <View style={styles.metrics}>
        <View style={styles.metric}><Text style={styles.metricValue}>{number(appInstalls.length)}</Text><Text style={styles.metricLabel}>App installs</Text></View>
        <View style={styles.metric}><Text style={styles.metricValue}>{number(appViews.length)}</Text><Text style={styles.metricLabel}>Product views</Text></View>
        <View style={styles.metric}><Text style={styles.metricValue}>{appViews.length ? conversion.toFixed(1) + "%" : "—"}</Text><Text style={styles.metricLabel}>View to install · {previousConversion ? previousConversion.toFixed(1) + "% previous" : "no baseline"}</Text></View>
        <View style={styles.metric}><Text style={styles.metricValue}>{ratingCount ? averageRating.toFixed(2) : "—"}</Text><Text style={styles.metricLabel}>Average rating · {number(ratingCount)} reviews</Text></View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Performance over time</Text>
        <Text style={styles.subtitle}>Daily activity up to 90 days; longer periods are grouped by month.</Text>
        {trend.length ? <View style={styles.chartCard}><View style={styles.chartScale}><Text style={styles.axisLabel}>{number(maxValue)}</Text><Text style={styles.axisLabel}>{number(Math.round(maxValue / 2))}</Text><Text style={styles.axisLabel}>0</Text></View><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chartScroll}><View style={styles.plotArea}><View style={styles.gridLineTop}/><View style={styles.gridLineMiddle}/><View style={styles.gridLineBottom}/><View style={styles.columnGroupRow}>{trend.map((row) => <View key={row.key} style={styles.columnGroup}><View style={styles.columnPair}><View style={styles.columnTrack}><View style={[styles.column, styles.viewsColumn, { height: `${row.views / maxValue * 100}%` }]}/></View><View style={styles.columnTrack}><View style={[styles.column, styles.installsColumn, { height: `${row.installs / maxValue * 100}%` }]}/></View></View><Text numberOfLines={1} style={styles.columnLabel}>{row.label}</Text></View>)}</View></View></ScrollView></View> : <Text style={styles.empty}>No recorded events for this period.</Text>}
        <View style={styles.legend}><View style={styles.legendItem}><View style={styles.legendDotViews}/><Text style={styles.legendText}>Views</Text></View><View style={styles.legendItem}><View style={styles.legendDotInstalls}/><Text style={styles.legendText}>Installs / visits</Text></View></View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Audience breakdown</Text>
        <Text style={styles.subtitle}>Combined tracked views and install events, not unique people.</Text>
        <View style={styles.audienceRow}>
          <View style={styles.audienceColumn}>
            <Text style={styles.sectionLabel}>DEVICES</Text>
            {deviceData.length ? deviceData.map((item) => <View key={item.name} style={styles.breakdownItem}><View style={styles.breakdownRow}><Text numberOfLines={1} style={styles.breakdownName}>{item.name}</Text><Text style={styles.breakdownValue}>{number(item.value)}</Text></View><View style={styles.breakdownBarTrack}><View style={[styles.breakdownBar, styles.deviceBar, { width: `${item.value / maxDeviceCount * 100}%` }]} /></View></View>) : <Text style={styles.empty}>No device data yet.</Text>}
          </View>
          <View style={styles.audienceColumn}>
            <Text style={styles.sectionLabel}>COUNTRIES</Text>
            {countryData.length ? countryData.map((item) => <View key={item.name} style={styles.breakdownItem}><View style={styles.breakdownRow}><Text numberOfLines={1} style={styles.breakdownName}>{item.name}</Text><Text style={styles.breakdownValue}>{number(item.value)}</Text></View><View style={styles.breakdownBarTrack}><View style={[styles.breakdownBar, styles.countryBar, { width: `${item.value / maxCountryCount * 100}%` }]} /></View></View>) : <Text style={styles.empty}>No country data yet.</Text>}
          </View>
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Product performance</Text>
        <Text style={styles.subtitle}>{number(listings.length)} total products · {number(published)} published · {number(websiteVisits.length)} website visits in period</Text>
        {productRows.length ? productRows.map(({ item, views, installs, conversion: rate }) => <View key={item.id} style={styles.productRow}>
          <View style={styles.productHeader}>
            <View style={styles.productCopy}>
              <Text numberOfLines={1} style={styles.productName}>{item.name}</Text>
              <Text style={styles.productMeta}>{kindLabel(item.kind)} · {item.category || "Uncategorised"} · {item.status}</Text>
            </View>
          </View>
          <View style={styles.productMetrics}>
            <View style={styles.productStat}><Text style={styles.productValue}>{number(views)}</Text><Text style={styles.productMeta}>Views</Text></View>
            <View style={styles.productStat}><Text style={styles.productValue}>{number(installs)}</Text><Text style={styles.productMeta}>Installs</Text></View>
            <View style={styles.productStat}><Text style={styles.productValue}>{views ? rate.toFixed(1) + "%" : "—"}</Text><Text style={styles.productMeta}>Conversion</Text></View>
            <View style={styles.productStat}><Text style={styles.productValue}>{number(Number(item.downloads ?? 0))}</Text><Text style={styles.productMeta}>Lifetime</Text></View>
            <View style={styles.productStat}><Text style={styles.productValue}>{item.rating_count ? Number(item.rating_avg ?? 0).toFixed(1) : "—"}</Text><Text style={styles.productMeta}>Rating</Text></View>
          </View>
        </View>) : <Text style={styles.empty}>Publish products to see performance comparisons.</Text>}
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Tracking health</Text>
        <Text style={styles.subtitle}>{currentInstalls.length + currentViews.length ? "Event tracking is recording activity for this period." : "No install or view events were recorded for this period. This may mean low traffic or missing instrumentation."}</Text>
        <Text style={styles.footnote}>Only recorded events are included. Unique users, retention, revenue, search attribution and crash rates are not estimated.</Text>
      </View>
    </> : null}
    <TouchableOpacity onPress={() => void load()} style={styles.refresh}><Ionicons name="refresh-outline" size={16} color="#0B57D0" /><Text style={styles.refreshText}>Refresh analytics</Text></TouchableOpacity>
  </ScrollView>;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#FFFFFF" },
  content: { padding: 16, paddingBottom: 36 },
  back: { alignSelf: "flex-start", minHeight: 44, flexDirection: "row", alignItems: "center", gap: 7, paddingVertical: 8, paddingRight: 12 },
  backText: { fontFamily: "Roboto", color: "#0B57D0", fontSize: 14, fontWeight: "600" },
  headerRow: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 12, marginTop: 12 },
  headerCopy: { flex: 1, minWidth: 0 },
  exportButton: { flexDirection: "row", gap: 6, minHeight: 44, paddingHorizontal: 12, borderWidth: 1, borderColor: "#DADCE0", alignItems: "center", justifyContent: "center", marginTop: 2 },
  exportText: { fontFamily: "Roboto", color: "#0B57D0", fontSize: 12, fontWeight: "700" },
  kicker: { fontFamily: "Roboto", color: "#0B57D0", fontSize: 12, fontWeight: "700", letterSpacing: 1 },
  heading: { fontFamily: "Roboto", color: "#1F1F1F", fontSize: 25, fontWeight: "700", marginTop: 4 },
  subtitle: { fontFamily: "Roboto", color: "#444746", fontSize: 14, lineHeight: 18, marginTop: 5 },
  error: { fontFamily: "Roboto", color: "#B3261E", backgroundColor: "#FCE8E6", padding: 12, marginTop: 14, fontSize: 13 },
  inlineError: { fontFamily: "Roboto", color: "#B3261E", fontSize: 13, marginTop: 8 },
  section: { marginTop: 20, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: "#DADCE0" },
  proSection: { marginTop: 18, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: "#DADCE0" },
  proTag: { fontFamily: "Roboto", color: "#0B57D0", fontSize: 11, fontWeight: "700", letterSpacing: 1 },
  sectionTitle: { fontFamily: "Roboto", color: "#1F1F1F", fontSize: 18, fontWeight: "700" },
  sectionLabel: { fontFamily: "Roboto", color: "#444746", fontSize: 10, fontWeight: "700", letterSpacing: 0.8, marginBottom: 8 },
  ranges: { flexDirection: "row", gap: 8, paddingRight: 8 },
  range: { minHeight: 44, justifyContent: "center", paddingVertical: 8, paddingHorizontal: 13, backgroundColor: "#FFF", borderWidth: 1, borderColor: "#DADCE0" },
  rangeActive: { backgroundColor: "#D3E3FD", borderColor: "#AECBFA" },
  rangeText: { fontFamily: "Roboto", color: "#444746", fontSize: 12, fontWeight: "600" },
  rangeTextActive: { color: "#174EA6" },
  dateRow: { flexDirection: "row", alignItems: "flex-end", gap: 8, marginTop: 12 },
  dateField: { flex: 1, minWidth: 0 },
  inputLabel: { fontFamily: "Roboto", color: "#444746", fontSize: 12, marginBottom: 5 },
  dateInput: { fontFamily: "Roboto", height: 40, borderWidth: 1, borderColor: "#DADCE0", backgroundColor: "#FFF", paddingHorizontal: 8, color: "#1F1F1F", fontSize: 13 },
  applyButton: { minHeight: 44, paddingHorizontal: 12, alignItems: "center", justifyContent: "center", backgroundColor: "#0B57D0" , borderRadius: 999},
  applyText: { fontFamily: "Roboto", color: "#FFF", fontSize: 12, fontWeight: "700" },
  disabled: { opacity: 0.45 },
  periodText: { fontFamily: "Roboto", color: "#444746", fontSize: 12, marginTop: 10 },
  searchInput: { fontFamily: "Roboto", height: 42, borderWidth: 1, borderColor: "#DADCE0", backgroundColor: "#FFF", paddingHorizontal: 12, color: "#1F1F1F", fontSize: 14 },
  productFilters: { flexDirection: "row", gap: 7, paddingTop: 10, paddingRight: 8 },
  productFilter: { maxWidth: 180, minHeight: 44, justifyContent: "center", paddingVertical: 8, paddingHorizontal: 11, borderWidth: 1, borderColor: "#DADCE0", backgroundColor: "#FFF" },
  productFilterActive: { backgroundColor: "#D3E3FD", borderColor: "#AECBFA" },
  productFilterText: { fontFamily: "Roboto", color: "#444746", fontSize: 11, fontWeight: "600" },
  productFilterTextActive: { color: "#174EA6" },
  metrics: { flexDirection: "row", flexWrap: "wrap", marginTop: 14, borderBottomWidth: 1, borderBottomColor: "#DADCE0" },
  metric: { width: "50%", paddingVertical: 14, paddingHorizontal: 12, borderTopWidth: 1, borderTopColor: "#E8EAED", backgroundColor: "transparent", borderColor: "transparent", borderWidth: 0, borderRadius: 0 },
  metricValue: { fontFamily: "Roboto", color: "#1F1F1F", fontSize: 22, fontWeight: "700" },
  metricLabel: { fontFamily: "Roboto", color: "#444746", fontSize: 12, marginTop: 5 },
  chartCard: { marginTop: 14, padding: 12, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E8EAED", borderRadius: 12, flexDirection: "row" },
  chartScale: { width: 34, height: 152, justifyContent: "space-between", paddingBottom: 20 },
  axisLabel: { fontFamily: "Roboto", color: "#70757A", fontSize: 9, textAlign: "right" },
  chartScroll: { paddingRight: 12 }, plotArea: { height: 152, minWidth: 250, justifyContent: "flex-end" },
  gridLineTop: { position: "absolute", top: 0, left: 0, right: 0, borderTopWidth: 1, borderColor: "#EDF0F3" },
  gridLineMiddle: { position: "absolute", top: 62, left: 0, right: 0, borderTopWidth: 1, borderColor: "#EDF0F3" },
  gridLineBottom: { position: "absolute", top: 124, left: 0, right: 0, borderTopWidth: 1, borderColor: "#DADCE0" },
  columnGroupRow: { flexDirection: "row", alignItems: "flex-end", height: 152, gap: 9 }, columnGroup: { width: 24, alignItems: "center", justifyContent: "flex-end" },
  columnPair: { height: 124, flexDirection: "row", alignItems: "flex-end", gap: 3 }, columnTrack: { width: 9, height: 124, justifyContent: "flex-end" },
  column: { width: 9, borderTopLeftRadius: 3, borderTopRightRadius: 3 }, viewsColumn: { backgroundColor: "#1A73E8" }, installsColumn: { backgroundColor: "#34A853" },
  columnLabel: { fontFamily: "Roboto", width: 34, marginTop: 7, color: "#70757A", fontSize: 8, textAlign: "center" },
  legend: { flexDirection: "row", gap: 18, marginTop: 13 }, legendItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  legendDotViews: { width: 8, height: 8, borderRadius: 4, backgroundColor: "#1A73E8" }, legendDotInstalls: { width: 8, height: 8, borderRadius: 4, backgroundColor: "#34A853" }, legendText: { fontFamily: "Roboto", color: "#444746", fontSize: 10 },
  audienceRow: { flexDirection: "row", gap: 16, marginTop: 14 },
  audienceColumn: { flex: 1, minWidth: 0 },
  breakdownItem: { paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: "#DADCE0" },
  breakdownRow: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  breakdownBarTrack: { height: 6, borderRadius: 3, overflow: "hidden", backgroundColor: "#E8EEF7", marginTop: 6 },
  breakdownBar: { height: "100%", borderRadius: 3 },
  deviceBar: { backgroundColor: "#1A73E8" },
  countryBar: { backgroundColor: "#34A853" },
  breakdownName: { fontFamily: "Roboto", flex: 1, color: "#444746", fontSize: 12 },
  breakdownValue: { fontFamily: "Roboto", color: "#1F1F1F", fontSize: 12, fontWeight: "700" },
  productRow: { paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: "#DADCE0" },
  productHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  productCopy: { flex: 1, minWidth: 0 },
  productName: { fontFamily: "Roboto", color: "#1F1F1F", fontSize: 15, fontWeight: "700" },
  productMeta: { fontFamily: "Roboto", color: "#444746", fontSize: 12, marginTop: 3, textTransform: "capitalize" },
  productMetrics: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 10 },
  productStat: { flexGrow: 1, flexBasis: "28%", minWidth: 70, alignItems: "flex-start" },
  productValue: { fontFamily: "Roboto", color: "#1F1F1F", fontSize: 13, fontWeight: "700" },
  empty: { fontFamily: "Roboto", color: "#444746", fontSize: 13, paddingVertical: 12 , backgroundColor: "#F8F9FA", borderColor: "#DADCE0", borderWidth: 1, borderRadius: 16},
  footnote: { fontFamily: "Roboto", color: "#444746", fontSize: 12, lineHeight: 16, marginTop: 9 },
  primary: { minHeight: 44, backgroundColor: "#0B57D0", alignItems: "center", justifyContent: "center", marginTop: 16, paddingHorizontal: 16 , borderRadius: 999},
  primaryText: { fontFamily: "Roboto", color: "#FFF", fontSize: 14, fontWeight: "700" },
  refresh: { minHeight: 44, flexDirection: "row", gap: 6, alignItems: "center", justifyContent: "center", paddingHorizontal: 14, marginTop: 6 },
  refreshText: { fontFamily: "Roboto", color: "#0B57D0", fontSize: 13, fontWeight: "700" },
});
