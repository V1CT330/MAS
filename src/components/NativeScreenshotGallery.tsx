import React, { useEffect, useState } from "react";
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
  const [imageSizes, setImageSizes] = useState<Record<string, { width: number; height: number }>>({});
  const { width, height } = useWindowDimensions();

  useEffect(() => {
    let mounted = true;
    images.forEach((uri) => {
      if (imageSizes[uri]) return;
      Image.getSize(
        uri,
        (imageWidth, imageHeight) => {
          if (!mounted || imageWidth <= 0 || imageHeight <= 0) return;
          setImageSizes((current) => current[uri] ? current : {
            ...current,
            [uri]: { width: imageWidth, height: imageHeight },
          });
        },
        () => {
          if (!mounted) return;
          setImageSizes((current) => current[uri] ? current : {
            ...current,
            [uri]: { width: 3, height: 4 },
          });
        },
      );
    });
    return () => { mounted = false; };
  }, [images.join("|")]);

  const previewFrameSize = (uri: string) => {
    if (!compact) return { width: 104, height: 185 };
    const dimensions = imageSizes[uri] ?? { width: 3, height: 4 };
    const scale = Math.min(240 / dimensions.width, 240 / dimensions.height);
    return {
      width: Math.max(1, Math.round(dimensions.width * scale)),
      height: Math.max(1, Math.round(dimensions.height * scale)),
    };
  };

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
              style={[
                frameStyle,
                previewFrameSize(item),
                { padding: 0, borderWidth: 0, borderRadius: 12, backgroundColor: "transparent", overflow: "hidden" },
              ]}
            >
              <Image
                source={{ uri: item }}
                style={[imageStyle, { width: "100%", height: "100%", borderRadius: 12, backgroundColor: "transparent" }]}
                resizeMode="cover"
              />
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
          {activeIndex !== null ? <View style={styles.viewerControls}>
            <Text accessibilityLiveRegion="polite" style={styles.viewerCounter}>{activeIndex + 1} / {images.length}</Text>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close screenshot viewer" onPress={() => setActiveIndex(null)} style={styles.viewerClose}>
              <Text style={styles.viewerCloseText}>Close</Text>
            </TouchableOpacity>
          </View> : null}
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: 12 },
  compactSection: { marginTop: 8 },
  sectionTitle: { fontSize: 18, fontWeight: "800", color: "#1F1F1F", marginBottom: 10 },
  strip: { gap: 8, paddingVertical: 2, paddingRight: 8 },
  viewer: { flex: 1, backgroundColor: "#F8FAFF", justifyContent: "center" },
  viewerControls: { position: "absolute", top: 36, left: 16, right: 16, zIndex: 2, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  viewerCounter: { color: "#202124", backgroundColor: "rgba(255,255,255,0.92)", paddingHorizontal: 12, paddingVertical: 8, borderRadius: 18, fontSize: 13, fontWeight: "700" },
  viewerClose: { minWidth: 64, minHeight: 40, alignItems: "center", justifyContent: "center", backgroundColor: "#202124", borderRadius: 20, paddingHorizontal: 14 },
  viewerCloseText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
});
