import React, { useState } from "react";
import { FlatList, Image, Modal, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View, type StyleProp, type ViewStyle, type ImageStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";

export default function NativeScreenshotGallery({
  screenshots,
  title,
  frameStyle,
  imageStyle,
  showTitle = true,
}: {
  screenshots: Array<string | null | undefined>;
  title: string;
  frameStyle: StyleProp<ViewStyle>;
  imageStyle: StyleProp<ImageStyle>;
  showTitle?: boolean;
}) {
  const images = screenshots.filter((item): item is string => typeof item === "string" && /^https?:\/\//i.test(item));
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const { width, height } = useWindowDimensions();

  if (!images.length) return null;

  return (
    <>
      <View style={styles.section}>
        {showTitle ? <Text style={styles.sectionTitle}>Screenshots</Text> : null}
        <FlatList
          horizontal
          data={images}
          keyExtractor={(uri, index) => `${uri}-${index}`}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.strip}
          renderItem={({ item, index }) => (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={`Open ${title} screenshot ${index + 1}`}
              onPress={() => setActiveIndex(index)}
              activeOpacity={0.88}
              style={frameStyle}
            >
              <Image source={{ uri: item }} style={imageStyle} resizeMode="contain" />
              <View pointerEvents="none" style={styles.expandHint}>
                <Ionicons name="expand-outline" size={13} color="#FFFFFF" />
              </View>
            </TouchableOpacity>
          )}
        />
      </View>

      <Modal
        visible={activeIndex !== null}
        animationType="fade"
        presentationStyle="fullScreen"
        statusBarTranslucent
        onRequestClose={() => setActiveIndex(null)}
      >
        <View style={styles.viewer}>
          <View style={styles.viewerHeader}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Close screenshot preview"
              onPress={() => setActiveIndex(null)}
              style={styles.closeButton}
            >
              <Ionicons name="close" size={26} color="#FFFFFF" />
            </TouchableOpacity>
            <Text numberOfLines={1} style={styles.viewerTitle}>{title}</Text>
            <Text style={styles.counter}>{activeIndex === null ? "" : `${activeIndex + 1} / ${images.length}`}</Text>
          </View>
          {activeIndex !== null ? (
            <FlatList
              data={images}
              horizontal
              pagingEnabled
              initialScrollIndex={activeIndex}
              getItemLayout={(_, index) => ({ length: width, offset: width * index, index })}
              keyExtractor={(uri, index) => `${uri}-full-${index}`}
              showsHorizontalScrollIndicator={false}
              onMomentumScrollEnd={(event) => {
                const next = Math.round(event.nativeEvent.contentOffset.x / width);
                setActiveIndex(Math.max(0, Math.min(images.length - 1, next)));
              }}
              renderItem={({ item }) => (
                <View style={{ width, height: height - 86, alignItems: "center", justifyContent: "center", paddingHorizontal: 8 }}>
                  <Image source={{ uri: item }} style={{ width: "100%", height: "100%" }} resizeMode="contain" />
                </View>
              )}
            />
          ) : null}
          <Text style={styles.swipeHint}>Swipe to view more</Text>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: 20 },
  sectionTitle: { fontSize: 18, fontWeight: "800", color: "#111827", marginBottom: 10 },
  strip: { gap: 12, paddingVertical: 4, paddingRight: 8 },
  expandHint: { position: "absolute", right: 9, bottom: 9, width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(15,23,42,0.68)" },
  viewer: { flex: 1, backgroundColor: "#080B12", justifyContent: "space-between" },
  viewerHeader: { minHeight: 58, paddingTop: 7, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 10 },
  closeButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  viewerTitle: { flex: 1, color: "#FFFFFF", fontSize: 14, fontWeight: "700" },
  counter: { color: "#CBD5E1", fontSize: 12, fontWeight: "700", minWidth: 42, textAlign: "right" },
  swipeHint: { color: "#94A3B8", fontSize: 11, textAlign: "center", paddingBottom: 18 },
});
