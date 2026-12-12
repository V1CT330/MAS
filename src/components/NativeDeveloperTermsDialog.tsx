import React, { useState } from "react";
import { Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";

const TERMS = [
  ["1. Parties and authority", "This Developer Agreement is between you (the individual developer or organisation you are authorised to represent) and the operator of Malawian App Store (MAS). You must have legal capacity to agree. If you act for an organisation, you confirm you have authority to bind it. Anyone who needs a parent or guardian's consent under applicable law must obtain it before accepting."],
  ["2. Account accuracy and verification", "Provide truthful, current account, contact, business and product information; keep it updated; protect your credentials; and report suspected account compromise. You agree to complete identity, phone or product-ownership checks reasonably required for safety, payments or legal compliance. Verification is not a guarantee that a product is safe, endorsed or approved."],
  ["3. Publishing fees, billing and cancellation", "Developer accounts are free. Publishing costs MK1,000 per month or MK12,000 per year for each published app or website; each listing is billed separately. Drafts and rejected listings do not incur an active publishing period. Payment can be made once a listing is submitted for review, and the selected 30-day or 365-day period begins only when it is published. If a listing is rejected after payment, no publishing period starts; refund requests are handled under the Refund Policy and applicable law. Developer Pro and its premium tools are not currently available. Publishing fees are separate from any future premium tools and do not guarantee approval, downloads, rankings, sales or income. Before paying, review the checkout total and any payment-provider fees. There is no automatic renewal unless MAS clearly discloses it at checkout. Paid publishing benefits continue only through the selected paid period, subject to applicable law and the refund terms shown by MAS. Basic browsing and installing publicly available products are free."],
  ["4. Ownership and third-party rights", "You retain ownership of your software, name, branding, designs, documentation and other intellectual property. You confirm you own or have permission to upload, market, distribute and license each product and its included assets. Comply with third-party and open-source licences, and disclose material restrictions or third-party components where relevant. This agreement does not transfer ownership of your product to MAS."],
  ["5. Licence to operate MAS", "You grant MAS a non-exclusive, worldwide, royalty-free licence, for as long as reasonably needed to operate the marketplace, to host, reproduce, display, test, review, distribute and promote your submitted listing and product through MAS. This includes displaying its name, icon, screenshots, description and developer name. The licence is limited to operating, securing and marketing the marketplace; it does not make MAS the owner of your product. You may withdraw a listing, subject to existing user needs, legal duties, security and reasonable archival requirements."],
  ["6. Product standards and prohibited conduct", "Do not submit malware, spyware, deceptive products, stolen or infringing material, fraudulent claims, unlawful content, hidden charges, undisclosed tracking or products that misuse personal data. Do not manipulate ratings, installs or analytics; impersonate another person; bypass verification or review; or interfere with MAS, developers or users. Describe functionality, permissions, data collection, pricing, subscriptions and material limitations accurately. You are responsible for required licences and permissions."],
  ["7. Review, publication and enforcement", "Submission does not guarantee publication. MAS may run automated checks and human review, request evidence or changes, delay or reject a submission, suspend distribution, remove a listing or restrict an account when reasonably necessary for safety, rights, policy or legal compliance. MAS will provide a reason where reasonably practicable and may offer an appeal or resubmission route. A Pro subscription or verification badge does not bypass review requirements."],
  ["8. Developer responsibilities to users", "You are responsible for your product's functionality, support, truthful release notes, maintenance, security patches, pricing and promises you make to users. Do not imply that MAS endorses your product beyond any explicit written designation. If you stop maintaining a product or discover a material security issue, take reasonable steps to inform affected users and MAS."],
  ["9. Privacy and personal data", "Collect only personal data you need, explain your practices, obtain consent where required, protect data, honour applicable privacy rights and delete data when no longer needed unless retention is legally required. Do not send MAS personal data you have no right to share. Accurately disclose what your product collects, why, who receives it, retention periods and how users can exercise their rights. MAS's own handling of account and verification data should be explained in its Privacy Notice."],
  ["10. Security and incidents", "Do not distribute compromised builds or conceal harmful changes. Keep signing keys and credentials secure, provide accurate version information and cooperate with reasonable security investigations. Promptly notify MAS about a vulnerability, compromise or data incident affecting your product or users. MAS may retain submission, version, moderation and security records as reasonably needed to operate the service and meet legal obligations."],
  ["11. Fees, availability and liability", "MAS may change future prices or features with reasonable notice and will show applicable charges before a purchase. MAS does not promise uninterrupted availability, a minimum number of users, rankings, sales or earnings. To the extent permitted by law, MAS is not responsible for indirect losses arising from a developer's product or interruptions beyond its reasonable control. Nothing here excludes liability or rights that cannot lawfully be excluded, or excuses fraud, wilful misconduct or other non-excludable liability."],
  ["12. Suspension, termination and removal", "You may stop using developer features and request removal of your listings. MAS may suspend or terminate developer access for material breach, unlawful activity, security risk, fraud or repeated policy violations. Where appropriate, MAS will provide notice and a chance to remedy or appeal. Termination does not transfer your intellectual property to MAS or erase earlier obligations. Copies retained for security, legal, dispute or backup purposes may remain for a reasonable period."],
  ["13. Complaints and governing law", "Contact MAS through the support channel published on the platform to raise a complaint or request review of a decision. Both parties should first try in good faith to resolve disputes informally. This agreement is intended to be governed by the laws of Malawi, subject to mandatory laws and rights that apply. Nothing here removes the right to approach a competent regulator or court."],
  ["14. Changes and related policies", "MAS may update this agreement for service, security or legal changes. Material changes should be presented for renewed acceptance where required. If a provision is unenforceable, the remaining provisions continue to the extent permitted by law. This Developer Agreement does not replace the platform's user Terms of Service, Privacy Notice, Acceptable Use and Content Policy, Copyright/Takedown Policy or Refund Policy. Those documents must be made available separately and must not contradict this agreement."],
] as const;

export default function NativeDeveloperTermsDialog({
  visible, pending, onCancel, onAccept,
}: {
  visible: boolean;
  pending: boolean;
  onCancel: () => void;
  onAccept: () => void;
}) {
  const [agreed, setAgreed] = useState(false);
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={onCancel}>
      <View style={styles.root}>
        <View style={styles.header}>
          <Text style={styles.title}>MAS Developer Agreement</Text>
          <Text style={styles.subtitle}>Version 2026-12-04. Read the agreement before enabling Developer Mode.</Text>
        </View>
        <ScrollView style={styles.terms} contentContainerStyle={styles.termsContent}>
          {TERMS.map(([title, body]) => (
            <View key={title} style={styles.term}>
              <Text style={styles.termTitle}>{title}</Text>
              <Text style={styles.termBody}>{body}</Text>
            </View>
          ))}
        </ScrollView>
        <TouchableOpacity accessibilityRole="checkbox" accessibilityState={{ checked: agreed }} onPress={() => setAgreed(value => !value)} style={styles.agreementRow}>
          <View style={[styles.checkbox, agreed && styles.checkboxChecked]}>{agreed ? <Text style={styles.checkmark}>✓</Text> : null}</View>
          <Text style={styles.agreementText}>I have read and agree to the MAS Developer Agreement, version 2026-12-04. I confirm that I have authority to accept it, have the rights needed to distribute my products, and understand that publication and Pro benefits are not guaranteed.</Text>
        </TouchableOpacity>
        <View style={styles.actions}>
          <TouchableOpacity accessibilityRole="button" disabled={pending} onPress={onCancel} style={styles.cancel}><Text style={styles.cancelText}>Cancel</Text></TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" disabled={!agreed || pending} onPress={onAccept} style={[styles.accept, (!agreed || pending) && styles.disabled]}><Text style={styles.acceptText}>{pending ? "Saving agreement…" : "Agree and continue"}</Text></TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    minHeight: 0,
    backgroundColor: "#FFFFFF",
    paddingTop: 26,
    paddingHorizontal: 20,
    paddingBottom: 20,
  },
  header: { paddingBottom: 18 },
  title: {
    color: "#172B4D",
    fontSize: 25,
    lineHeight: 32,
    fontWeight: "800",
    letterSpacing: -0.35,
  },
  subtitle: {
    color: "#475569",
    fontSize: 14,
    lineHeight: 21,
    marginTop: 7,
  },
  terms: {
    flex: 1,
    minHeight: 0,
    borderWidth: 1,
    borderColor: "#D6E2F2",
    borderRadius: 14,
    backgroundColor: "#FFFFFF",
  },
  termsContent: { paddingHorizontal: 16, paddingVertical: 4 },
  term: {
    paddingVertical: 15,
    borderBottomWidth: 1,
    borderBottomColor: "#E2EAF5",
  },
  termTitle: {
    color: "#172B4D",
    fontSize: 16,
    lineHeight: 22,
    fontWeight: "800",
    marginBottom: 6,
  },
  termBody: {
    color: "#334155",
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "400",
  },
  agreementRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    marginTop: 14,
    marginBottom: 14,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#D6E2F2",
    backgroundColor: "#EFF6FF",
  },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: "#64748B",
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 1,
  },
  checkboxChecked: { backgroundColor: "#0B57D0", borderColor: "#0B57D0" },
  checkmark: { color: "#FFFFFF", fontSize: 16, fontWeight: "900" },
  agreementText: {
    flex: 1,
    color: "#172B4D",
    fontSize: 14,
    lineHeight: 21,
    fontWeight: "500",
  },
  actions: {
    flexDirection: "row",
    gap: 12,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: "#E2EAF5",
  },
  cancel: {
    flex: 1,
    minHeight: 50,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: "#0B57D0",
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  cancelText: { color: "#174EA6", fontSize: 15, fontWeight: "700" },
  accept: {
    flex: 1.4,
    minHeight: 50,
    borderRadius: 10,
    backgroundColor: "#0B57D0",
    borderWidth: 1,
    borderColor: "#0B57D0",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
  },
  acceptText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "800",
    textAlign: "center",
  },
  disabled: { backgroundColor: "#A9C3EA", borderColor: "#A9C3EA" },
});
