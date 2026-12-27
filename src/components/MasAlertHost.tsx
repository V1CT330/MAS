import React, { useEffect, useState } from "react";
import { Modal, Pressable, StyleSheet, Text, TouchableOpacity, View } from "react-native";

export type MasAlertButton = {
  text?: string;
  onPress?: () => void;
  style?: "default" | "cancel" | "destructive";
  isPreferred?: boolean;
  isEnabled?: boolean;
};

export type MasAlertOptions = {
  cancelable?: boolean;
  onDismiss?: () => void;
};

type AlertRequest = {
  id: number;
  title: string;
  message?: string;
  buttons: MasAlertButton[];
  options?: MasAlertOptions;
};

let nextId = 1;
const listeners = new Set<(request: AlertRequest) => void>();
const pendingRequests: AlertRequest[] = [];

export const Alert = {
  alert(title: string, message?: string, buttons?: MasAlertButton[], options?: MasAlertOptions) {
    const request: AlertRequest = {
      id: nextId++,
      title,
      message,
      buttons: buttons?.length ? buttons : [{ text: "OK", style: "default" }],
      options,
    };
    if (listeners.size) listeners.forEach((listener) => listener(request));
    else pendingRequests.push(request);
  },
};

export function MasAlertHost() {
  const [queue, setQueue] = useState<AlertRequest[]>([]);
  const current = queue[0] ?? null;

  useEffect(() => {
    const listener = (request: AlertRequest) => setQueue((items) => [...items, request]);
    listeners.add(listener);
    if (pendingRequests.length) {
      const pending = pendingRequests.splice(0, pendingRequests.length);
      setQueue((items) => [...items, ...pending]);
    }
    return () => { listeners.delete(listener); };
  }, []);

  const dismiss = () => {
    if (!current) return;
    setQueue((items) => items.filter((item) => item.id !== current.id));
    current.options?.onDismiss?.();
  };

  const choose = (button: MasAlertButton) => {
    if (button.isEnabled === false) return;
    if (!current) return;
    setQueue((items) => items.filter((item) => item.id !== current.id));
    button.onPress?.();
  };

  return (
    <Modal
      visible={Boolean(current)}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={() => { if (current?.options?.cancelable) dismiss(); }}
    >
      <View style={styles.overlay}>
        {current?.options?.cancelable ? <Pressable accessibilityRole="button" accessibilityLabel="Dismiss dialog" style={StyleSheet.absoluteFill} onPress={dismiss} /> : null}
        {current ? (
          <View accessibilityViewIsModal style={styles.dialog}>
            <Text accessibilityRole="header" style={styles.title}>{current.title}</Text>
            {current.message ? <Text style={styles.message}>{current.message}</Text> : null}
            <View style={styles.actions}>
              {current.buttons.map((button, index) => (
                <TouchableOpacity
                  key={`${current.id}-${index}`}
                  accessibilityRole="button"
                  disabled={button.isEnabled === false}
                  onPress={() => choose(button)}
                  style={[styles.action, button.isEnabled === false && styles.actionDisabled]}
                >
                  <Text style={[
                    styles.actionText,
                    button.style === "cancel" && styles.cancelText,
                    button.style === "destructive" && styles.destructiveText,
                    button.isPreferred && styles.preferredText,
                  ]}>{button.text ?? "OK"}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
    backgroundColor: "rgba(32, 33, 36, 0.48)",
  },
  dialog: {
    width: "100%",
    maxWidth: 420,
    borderRadius: 28,
    paddingHorizontal: 24,
    paddingTop: 24,
    paddingBottom: 16,
    backgroundColor: "#FFFFFF",
    elevation: 12,
    shadowColor: "#202124",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.18,
    shadowRadius: 24,
  },
  title: {
    color: "#202124",
    fontFamily: "Roboto",
    fontSize: 20,
    lineHeight: 26,
    fontWeight: "600",
  },
  message: {
    marginTop: 12,
    color: "#5F6368",
    fontFamily: "Roboto",
    fontSize: 14,
    lineHeight: 21,
  },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-end",
    alignItems: "center",
    gap: 8,
    marginTop: 20,
  },
  action: {
    minHeight: 44,
    minWidth: 56,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 12,
    borderRadius: 22,
  },
  actionText: {
    color: "#1A73E8",
    fontFamily: "Roboto",
    fontSize: 14,
    fontWeight: "600",
  },
  cancelText: { color: "#5F6368" },
  destructiveText: { color: "#B3261E" },
  preferredText: { fontWeight: "700" },
  actionDisabled: { opacity: 0.38 },
});
