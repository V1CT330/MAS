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
        <Text style={styles.heading}>Earnings are not available yet</Text>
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
        <Text style={styles.body}>You can review your publishing fees separately. Wallet balances, withdrawals and creator payments are not available yet. We’ll update this page when earning and payout features are ready.</Text>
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
  backText: { color: "#0B57D0", fontFamily: "Roboto", fontSize: 13, fontWeight: "600" },
  intro: { paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: "#DADCE0" },
  eyebrow: { color: "#A16207", fontFamily: "Roboto", fontSize: 11, fontWeight: "600", letterSpacing: 0.6 },
  heading: { color: "#1F1F1F", fontFamily: "Roboto", fontSize: 21, fontWeight: "600", marginTop: 8 },
  body: { color: "#444746", fontFamily: "Roboto", fontSize: 13, lineHeight: 20, marginTop: 7 },
  metrics: { borderBottomWidth: 1, borderBottomColor: "#DADCE0" },
  metric: { paddingVertical: 15, borderBottomWidth: 1, borderBottomColor: "#DADCE0" , backgroundColor: "#F8F9FA", borderColor: "#DADCE0", borderWidth: 1, borderRadius: 16},
  metricTitle: { color: "#1F1F1F", fontFamily: "Roboto", fontSize: 14, fontWeight: "600" },
  section: { color: "#1F1F1F", fontFamily: "Roboto", fontSize: 18, fontWeight: "600", marginTop: 22, marginBottom: 5 },
  infoRow: { paddingVertical: 15, borderBottomWidth: 1, borderBottomColor: "#DADCE0" },
  infoTitle: { color: "#1F1F1F", fontFamily: "Roboto", fontSize: 15, fontWeight: "600" },
  link: { color: "#0B57D0", fontFamily: "Roboto", fontSize: 13, fontWeight: "600", marginTop: 9 },
  subscriptionLink: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  warning: { color: "#A16207", fontFamily: "Roboto", fontSize: 12, fontWeight: "600", marginTop: 9 },
});
