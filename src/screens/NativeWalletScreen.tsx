import React from "react";
import { Ionicons } from "@expo/vector-icons";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";

type Props = { onBack: () => void; onOpenSubscription: () => void };

export default function NativeWalletScreen({ onBack, onOpenSubscription }: Props) {
  return (
    <ScrollView showsVerticalScrollIndicator={false} style={styles.root} contentContainerStyle={styles.content}>
      <TouchableOpacity accessibilityRole="button" onPress={onBack} style={styles.back}>
        <Ionicons name="arrow-back" size={18} color="#0B57D0" /><Text style={styles.backText}>Developer dashboard</Text>
      </TouchableOpacity>
      <View style={styles.intro}>
        <Text style={styles.eyebrow}>WALLET STATUS · SETUP PENDING</Text>
        <Text style={styles.heading}>Earnings ledger not connected</Text>
        <Text style={styles.body}>Confirmed earnings will appear here after MAS connects marketplace and Social transactions to a secure ledger. No sample balance is shown as real money.</Text>
      </View>
      <View style={styles.metrics}>
        <View style={styles.metric}><Text style={styles.metricTitle}>Available</Text><Text style={styles.body}>Your verified, withdrawable balance will appear here.</Text></View>
        <View style={styles.metric}><Text style={styles.metricTitle}>Pending</Text><Text style={styles.body}>Funds awaiting settlement or refund checks.</Text></View>
        <View style={styles.metric}><Text style={styles.metricTitle}>Transactions</Text><Text style={styles.body}>A complete history of earnings, fees and payouts.</Text></View>
      </View>
      <Text style={styles.section}>How earnings will work</Text>
      <View style={styles.infoRow}>
        <Text style={styles.infoTitle}>Payments</Text>
        <Text style={styles.body}>Developer Pro is postponed and no Pro checkout is available. Per-listing publishing fees are handled separately. Marketplace purchases and Social creator payments still need their own verified transaction flows.</Text>
        <TouchableOpacity accessibilityRole="button" onPress={onOpenSubscription} style={styles.subscriptionLink}><Text style={styles.link}>View premium tools status</Text><Ionicons name="chevron-forward" size={17} color="#0B57D0" /></TouchableOpacity>
      </View>
      <View style={styles.infoRow}>
        <Text style={styles.infoTitle}>Payout protection</Text>
        <Text style={styles.body}>Withdrawals should only open after identity and payout details are verified, funds are eligible, and payout support is confirmed.</Text>
        <Text style={styles.warning}>Withdrawals are not enabled</Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#FFFFFF" },
  content: { padding: 18, paddingBottom: 36 },
  back: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 7, paddingVertical: 10, marginBottom: 8 },
  backText: { fontFamily: "Roboto", color: "#0B57D0", fontSize: 14, fontWeight: "700" },
  intro: { paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: "#DADCE0" },
  eyebrow: { fontFamily: "Roboto", color: "#A16207", fontSize: 12, fontWeight: "700", letterSpacing: 0.6 },
  heading: { fontFamily: "Roboto", color: "#1F1F1F", fontSize: 25, fontWeight: "700", marginTop: 8 },
  body: { fontFamily: "Roboto", color: "#444746", fontSize: 14, lineHeight: 20, marginTop: 7 },
  metrics: { borderBottomWidth: 1, borderBottomColor: "#DADCE0" },
  metric: { paddingVertical: 15, borderBottomWidth: 1, borderBottomColor: "#DADCE0" , backgroundColor: "#F8F9FA", borderColor: "#DADCE0", borderWidth: 1, borderRadius: 12},
  metricTitle: { fontFamily: "Roboto", color: "#1F1F1F", fontSize: 14, fontWeight: "700" },
  section: { fontFamily: "Roboto", color: "#1F1F1F", fontSize: 19, fontWeight: "700", marginTop: 22, marginBottom: 5 },
  infoRow: { paddingVertical: 15, borderBottomWidth: 1, borderBottomColor: "#DADCE0" },
  infoTitle: { fontFamily: "Roboto", color: "#1F1F1F", fontSize: 16, fontWeight: "700" },
  link: { fontFamily: "Roboto", color: "#0B57D0", fontSize: 13, fontWeight: "700", marginTop: 9 },
  subscriptionLink: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  warning: { fontFamily: "Roboto", color: "#A16207", fontSize: 13, fontWeight: "700", marginTop: 9 },
});
