import React from "react";
import { Ionicons } from "@expo/vector-icons";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";

type Props = { onBack: () => void; onOpenSubscription: () => void };

export default function NativeWalletScreen({ onBack: _onBack, onOpenSubscription }: Props) {
  return (
    <ScrollView showsVerticalScrollIndicator={false} style={styles.root} contentContainerStyle={styles.content}>
      <View style={styles.headingBlock}>
        <Text style={styles.eyebrow}>DEVELOPER WALLET</Text>
        <Text style={styles.heading}>Wallet & earnings</Text>
        <Text style={styles.body}>Track developer earnings, pending funds, withdrawals and refunds.</Text>
      </View>

      <View style={styles.balanceCard}>
        <View style={styles.balanceTop}>
          <View>
            <Text style={styles.balanceLabel}>Available balance</Text>
            <Text style={styles.balanceAmount}>MKW 0.0</Text>
          </View>
          <View style={styles.walletIcon}><Ionicons name="wallet-outline" size={24} color="#0875DF" /></View>
        </View>
        <View style={styles.statusLine}>
          <View style={styles.statusDot} />
          <Text style={styles.statusText}>Wallet setup pending</Text>
        </View>
        <Text style={styles.balanceNote}>The earnings ledger is not connected yet. MKW 0.0 is a display placeholder, not a confirmed account balance.</Text>
        <View style={styles.actionRow}>
          <TouchableOpacity accessibilityRole="button" accessibilityState={{ disabled: true }} disabled style={[styles.primaryAction, styles.disabledAction]}>
            <Ionicons name="arrow-up-outline" size={17} color="#FFFFFF" />
            <Text style={styles.primaryActionText}>Withdraw</Text>
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" accessibilityState={{ disabled: true }} disabled style={styles.secondaryAction}>
            <Ionicons name="receipt-outline" size={17} color="#0875DF" />
            <Text style={styles.secondaryActionText}>Refunds</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.metrics}>
        <View style={styles.metric}>
          <Text style={styles.metricLabel}>Pending</Text>
          <Text style={styles.metricValue}>Not available</Text>
          <Text style={styles.metricHint}>Settlement data is not connected.</Text>
        </View>
        <View style={styles.metric}>
          <Text style={styles.metricLabel}>Transactions</Text>
          <Text style={styles.metricValue}>Not available</Text>
          <Text style={styles.metricHint}>No verified ledger history is available.</Text>
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Recent transactions</Text>
        <View style={styles.emptyState}>
          <View style={styles.emptyIcon}><Ionicons name="receipt-outline" size={23} color="#667085" /></View>
          <Text style={styles.emptyTitle}>No transaction history yet</Text>
          <Text style={styles.body}>Marketplace purchases, creator payments, publishing fees and payouts will appear here when their transaction services are connected.</Text>
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Withdrawals & refunds</Text>
        <View style={styles.infoRow}>
          <View style={styles.infoIcon}><Ionicons name="arrow-up-circle-outline" size={21} color="#0875DF" /></View>
          <View style={styles.infoCopy}>
            <Text style={styles.infoTitle}>Withdrawals</Text>
            <Text style={styles.body}>Unavailable until the earnings ledger, verified identity, payout details and supported payout processing are connected.</Text>
          </View>
          <Text style={styles.pendingTag}>Pending setup</Text>
        </View>
        <View style={styles.infoRow}>
          <View style={styles.infoIcon}><Ionicons name="refresh-circle-outline" size={21} color="#0875DF" /></View>
          <View style={styles.infoCopy}>
            <Text style={styles.infoTitle}>Refunds</Text>
            <Text style={styles.body}>Refund records and status will be shown here after marketplace transaction processing is enabled.</Text>
          </View>
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Developer tools</Text>
        <Text style={styles.body}>Developer Pro checkout is postponed. Per-listing publishing fees are managed separately through the MAS WebApp.</Text>
        <TouchableOpacity accessibilityRole="button" onPress={onOpenSubscription} style={styles.subscriptionLink}>
          <Text style={styles.link}>View premium tools status</Text>
          <Ionicons name="chevron-forward" size={18} color="#0875DF" />
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#FFFFFF" },
  content: { padding: 18, paddingBottom: 36 },
  headingBlock: { paddingBottom: 18 },
  eyebrow: { fontFamily: "Roboto", color: "#0875DF", fontSize: 11, fontWeight: "700", letterSpacing: 0.8 },
  heading: { fontFamily: "Roboto", color: "#263449", fontSize: 24, fontWeight: "600", marginTop: 5 },
  body: { fontFamily: "Roboto", color: "#667085", fontSize: 13, lineHeight: 19, marginTop: 5 },
  balanceCard: { padding: 18, borderRadius: 20, borderWidth: 1, borderColor: "#D5DFEA", backgroundColor: "#F7FAFF" },
  balanceTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  balanceLabel: { fontFamily: "Roboto", color: "#667085", fontSize: 13, fontWeight: "600" },
  balanceAmount: { fontFamily: "Roboto", color: "#263449", fontSize: 30, fontWeight: "700", marginTop: 7 },
  walletIcon: { width: 46, height: 46, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: "#E8F0FE" },
  statusLine: { flexDirection: "row", alignItems: "center", gap: 7, marginTop: 13 },
  statusDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: "#D99B2B" },
  statusText: { fontFamily: "Roboto", color: "#8A5A00", fontSize: 11, fontWeight: "700" },
  balanceNote: { fontFamily: "Roboto", color: "#667085", fontSize: 11, lineHeight: 16, marginTop: 7 },
  actionRow: { flexDirection: "row", gap: 9, marginTop: 16 },
  primaryAction: { flex: 1, minHeight: 43, borderRadius: 999, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, backgroundColor: "#0875DF" },
  primaryActionText: { fontFamily: "Roboto", color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  disabledAction: { opacity: 0.48 },
  secondaryAction: { flex: 1, minHeight: 43, borderRadius: 999, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, backgroundColor: "#E8F0FE" },
  secondaryActionText: { fontFamily: "Roboto", color: "#0875DF", fontSize: 13, fontWeight: "700" },
  metrics: { flexDirection: "row", gap: 10, marginTop: 12 },
  metric: { flex: 1, minWidth: 0, padding: 14, borderWidth: 1, borderColor: "#D5DFEA", borderRadius: 16, backgroundColor: "#FFFFFF" },
  metricLabel: { fontFamily: "Roboto", color: "#667085", fontSize: 11, fontWeight: "600" },
  metricValue: { fontFamily: "Roboto", color: "#263449", fontSize: 15, fontWeight: "700", marginTop: 8 },
  metricHint: { fontFamily: "Roboto", color: "#667085", fontSize: 10, lineHeight: 15, marginTop: 5 },
  section: { marginTop: 22 },
  sectionTitle: { fontFamily: "Roboto", color: "#263449", fontSize: 17, fontWeight: "700", marginBottom: 10 },
  emptyState: { alignItems: "center", paddingHorizontal: 18, paddingVertical: 22, borderWidth: 1, borderColor: "#D5DFEA", borderRadius: 16, backgroundColor: "#FFFFFF" },
  emptyIcon: { width: 44, height: 44, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: "#F1F5FB" },
  emptyTitle: { fontFamily: "Roboto", color: "#263449", fontSize: 14, fontWeight: "700", marginTop: 10 },
  infoRow: { flexDirection: "row", alignItems: "flex-start", gap: 10, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: "#E8EDF4" },
  infoIcon: { width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: "#E8F0FE" },
  infoCopy: { flex: 1, minWidth: 0 },
  infoTitle: { fontFamily: "Roboto", color: "#263449", fontSize: 13, fontWeight: "700" },
  pendingTag: { fontFamily: "Roboto", color: "#8A5A00", fontSize: 9, fontWeight: "700", backgroundColor: "#FFF4D9", borderRadius: 8, overflow: "hidden", paddingHorizontal: 7, paddingVertical: 5 },
  subscriptionLink: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 5 },
  link: { fontFamily: "Roboto", color: "#0875DF", fontSize: 13, fontWeight: "700" },
});
