import type { TextStyle, ViewStyle } from "react-native";

/** MAS native design tokens. Keep screen-specific layout decisions outside this file. */
export const COLORS = {
  background: "#FFFFFF",
  surface: "#F8F9FA",
  border: "#DADCE0",
  text: "#1F1F1F",
  textSecondary: "#444746",
  primary: "#0B57D0",
  selected: "#D3E3FD",
  warningBackground: "#FEF7E0",
  warningText: "#B06000",
  successBackground: "#E6F4EA",
  successText: "#137333",
  white: "#FFFFFF",
} as const;

export const TYPOGRAPHY = {
  display: "PlusJakartaSans_600SemiBold",
  body: "Roboto",
  bodyRegular: "400",
  bodyMedium: "500",
  displayWeight: "600",
  bodySize: 14,
  bodyLineHeight: 20,
} as const;

export const RADII = {
  card: 16,
  pill: 999,
  control: 12,
} as const;

export const SPACING = {
  cardPadding: 20,
} as const;

export const SURFACES: Record<"page" | "card", ViewStyle> = {
  page: { flex: 1, backgroundColor: COLORS.background },
  card: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.card,
    padding: SPACING.cardPadding,
  },
};

export const TEXT_STYLES: Record<"display" | "body" | "label", TextStyle> = {
  display: {
    color: COLORS.text,
    fontFamily: TYPOGRAPHY.display,
    fontSize: 24,
    fontWeight: "600",
  },
  body: {
    color: COLORS.textSecondary,
    fontFamily: TYPOGRAPHY.body,
    fontSize: TYPOGRAPHY.bodySize,
    fontWeight: "400",
    lineHeight: TYPOGRAPHY.bodyLineHeight,
  },
  label: {
    color: COLORS.textSecondary,
    fontFamily: TYPOGRAPHY.body,
    fontSize: 12,
    fontWeight: "500",
  },
};

/**
 * Android includes Roboto as its system font. Plus Jakarta Sans is declared
 * here as the intended display family but must be bundled and loaded through
 * expo-font before it can render; do not silently claim it is active otherwise.
 */
export const FONT_ASSET_REQUIREMENTS = {
  display: "Plus Jakarta Sans SemiBold 600 (local font asset required)",
  body: "Roboto Regular 400 and Medium 500 (Android system family)",
} as const;
