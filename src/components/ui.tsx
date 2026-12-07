import React from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import { COLORS, RADII, SPACING, TEXT_STYLES } from "../theme";

type AppTextProps = {
  children: React.ReactNode;
  variant?: "display" | "body" | "label";
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
};

export function AppText({ children, variant = "body", style, numberOfLines }: AppTextProps) {
  return (
    <Text numberOfLines={numberOfLines} style={[TEXT_STYLES[variant], style]}>
      {children}
    </Text>
  );
}

type CardProps = {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
};

export function Card({ children, style }: CardProps) {
  return <View style={[styles.card, style]}>{children}</View>;
}

type PrimaryButtonProps = {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function PrimaryButton({ label, onPress, disabled = false, style }: PrimaryButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.primaryButton,
        disabled && styles.disabled,
        pressed && !disabled && styles.pressed,
        style,
      ]}
    >
      <Text style={styles.primaryButtonText}>{label}</Text>
    </Pressable>
  );
}

type StatusBadgeProps = {
  label: string;
  status: "success" | "warning";
  style?: StyleProp<ViewStyle>;
};

export function StatusBadge({ label, status, style }: StatusBadgeProps) {
  const warning = status === "warning";
  return (
    <View style={[styles.badge, warning ? styles.warningBadge : styles.successBadge, style]}>
      <Text style={warning ? styles.warningText : styles.successText}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: RADII.card,
    padding: SPACING.cardPadding,
  },
  primaryButton: {
    minHeight: 44,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.primary,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 20,
  },
  primaryButtonText: {
    color: COLORS.white,
    fontFamily: "Roboto",
    fontSize: 14,
    fontWeight: "500",
  },
  pressed: { opacity: 0.88 },
  disabled: { opacity: 0.5 },
  badge: {
    alignSelf: "flex-start",
    borderRadius: RADII.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  warningBadge: { backgroundColor: COLORS.warningBackground },
  successBadge: { backgroundColor: COLORS.successBackground },
  warningText: {
    color: COLORS.warningText,
    fontFamily: "Roboto",
    fontSize: 12,
    fontWeight: "500",
  },
  successText: {
    color: COLORS.successText,
    fontFamily: "Roboto",
    fontSize: 12,
    fontWeight: "500",
  },
});
