import React, { useState } from "react";
import { FlatList, Image, Modal, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View, type StyleProp, type ViewStyle, type ImageStyle } from "react-native";

export default function NativeScreenshotGallery({
  screenshots,
  title,
  frameStyle,
  imageStyle,
  showTitle = true,
  compact = false,
}: {
  screenshots: Array<string | null | undefined>;
  title: string;
  frameStyle: StyleProp<ViewStyle>;
  imageStyle: StyleProp<ImageStyle>;
  showTitle?: boolean;
  compact?: boolean;
}) {
  const images = screenshots.filter((item): item is string => typeof item === "string" && /^https?:\/\//i.test(item));
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const { width, height } = useWindowDimensions();

  if (!images.length) return null;

  return (
    <>
      <View style={[styles.section, compact && styles.compactSection]}>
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
                <View style={{ width, height, alignItems: "center", justifyContent: "center", paddingHorizontal: 8 }}>
                  <Image source={{ uri: item }} style={{ width: "100%", height: "100%" }} resizeMode="contain" />
                </View>
              )}
            />
          ) : null}
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: 12 },
  compactSection: { marginTop: 8 },
  sectionTitle: { fontFamily: "Roboto", fontSize: 18, fontWeight: "600", color: "#1F1F1F", marginBottom: 10 },
  strip: { gap: 8, paddingVertical: 2, paddingRight: 8 },
  viewer: { flex: 1, backgroundColor: "#F8FAFF", justifyContent: "center" },
});
