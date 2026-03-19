import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { Image } from "expo-image";
import { router } from "expo-router";
import React, { useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import Colors from "@/constants/colors";
import { getApiUrl } from "@/utils/api";

const EXAMPLE_PROMPTS = [
  "GenZ casual outfit for 22-year-old woman, Goa beach trip",
  "Office-to-dinner look for 28-year-old man, corporate but stylish",
  "Festive Diwali outfit for 30-year-old woman, traditional with a modern twist",
  "Street style winter fit for 20-year-old, Delhi cold weather",
  "Budget resort wear for honeymoon in Maldives, couple under ₹5000 each",
];

const BG_IMAGES = [
  {
    uri: "https://images.unsplash.com/photo-1652796374179-224cba07d78e?w=400&q=80&fit=crop",
    top: -20,
    left: -30,
    rotate: "-8deg",
  },
  {
    uri: "https://images.unsplash.com/photo-1763823183722-bba1c4f14c4f?w=400&q=80&fit=crop",
    top: 60,
    right: -30,
    rotate: "6deg",
  },
];

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const [prompt, setPrompt] = useState("");
  const [focused, setFocused] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const bgOpacity = useRef(new Animated.Value(1)).current;
  const inputRef = useRef<TextInput>(null);

  const handleFocus = () => {
    setFocused(true);
    Animated.timing(bgOpacity, {
      toValue: 0.15,
      duration: 400,
      useNativeDriver: true,
    }).start();
  };

  const handleBlur = () => {
    setFocused(false);
    Animated.timing(bgOpacity, {
      toValue: 1,
      duration: 400,
      useNativeDriver: true,
    }).start();
  };

  const handleSubmit = async () => {
    if (!prompt.trim() || submitting) return;
    Keyboard.dismiss();
    setSubmitError(null);
    setSubmitting(true);
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      const response = await fetch(getApiUrl("/api/outfit/start"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: prompt.trim() }),
      });
      if (!response.ok) throw new Error(`Server error: ${response.status}`);
      const data = (await response.json()) as { jobId: string };
      router.push({
        pathname: "/results",
        params: { jobId: data.jobId, prompt: prompt.trim() },
      });
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Failed to connect. Please try again.");
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setSubmitting(false);
    }
  };

  const handleExamplePress = (example: string) => {
    setPrompt(example);
    inputRef.current?.focus();
    Haptics.selectionAsync();
  };

  const isWeb = Platform.OS === "web";

  return (
    <View style={[styles.container, { paddingTop: isWeb ? 67 : insets.top }]}>
      {/* Background fashion images */}
      {!isWeb && (
        <Animated.View style={[styles.bgContainer, { opacity: bgOpacity }]}>
          {BG_IMAGES.map((img, i) => (
            <View
              key={i}
              style={[
                styles.bgImage,
                {
                  top: img.top,
                  left: img.left,
                  right: img.right,
                  transform: [{ rotate: img.rotate }],
                },
              ]}
            >
              <Image
                source={{ uri: img.uri }}
                style={{ width: "100%", height: "100%" }}
                contentFit="cover"
              />
            </View>
          ))}
        </Animated.View>
      )}

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Logo */}
        <View style={styles.header}>
          <Text style={styles.logo}>
            Styld<Text style={styles.logoAccent}>.ai</Text>
          </Text>
          <Text style={styles.logoSub}>AI Fashion Curator</Text>
        </View>

        {/* Hero text */}
        <View style={styles.hero}>
          <Text style={styles.eyebrow}>India&apos;s AI Style Assistant</Text>
          <Text style={styles.heroHeading}>Describe your{"\n"}perfect look.</Text>
          <Text style={styles.heroSub}>
            Get personalized outfit recommendations with products from Myntra &amp; Amazon.
          </Text>
        </View>

        {/* Search box */}
        <View style={[styles.searchBox, focused && styles.searchBoxFocused]}>
          <TextInput
            ref={inputRef}
            style={styles.searchInput}
            placeholder="e.g. Casual summer look for beach trip in Goa..."
            placeholderTextColor={Colors.light.textTertiary}
            value={prompt}
            onChangeText={setPrompt}
            onFocus={handleFocus}
            onBlur={handleBlur}
            multiline
            maxLength={300}
            returnKeyType="done"
            onSubmitEditing={handleSubmit}
          />
          <View style={styles.searchFooter}>
            <Text style={styles.charCount}>
              {prompt.length > 0 ? `${prompt.length} chars` : "Press Enter or tap to search"}
            </Text>
            <Pressable
              onPress={handleSubmit}
              disabled={!prompt.trim() || submitting}
              style={({ pressed }) => [
                styles.searchBtn,
                (!prompt.trim() || submitting) && styles.searchBtnDisabled,
                pressed && styles.searchBtnPressed,
              ]}
            >
              {submitting ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Feather name="zap" size={14} color="#fff" />
              )}
              <Text style={styles.searchBtnText}>
                {submitting ? "Finding..." : "Find My Outfit"}
              </Text>
              {!submitting && <Feather name="arrow-right" size={14} color="#fff" />}
            </Pressable>
          </View>
        </View>
        {submitError ? (
          <View style={styles.errorBox}>
            <Feather name="alert-circle" size={14} color={Colors.light.error} />
            <Text style={styles.errorText}>{submitError}</Text>
          </View>
        ) : null}

        {/* Example prompts */}
        <View style={styles.examples}>
          <Text style={styles.examplesLabel}>Try these</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.examplesRow}
          >
            {EXAMPLE_PROMPTS.map((example, i) => (
              <Pressable
                key={i}
                onPress={() => handleExamplePress(example)}
                style={({ pressed }) => [
                  styles.exampleChip,
                  pressed && styles.exampleChipPressed,
                ]}
              >
                <Text style={styles.exampleChipText}>{example}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>

        {/* Footer */}
        <Text style={styles.footer}>
          Powered by Claude AI · 4-star rated products only · Prices from Myntra &amp; Amazon
        </Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.light.background,
  },
  bgContainer: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 0,
  },
  bgImage: {
    position: "absolute",
    width: 130,
    height: 190,
    borderRadius: 16,
    overflow: "hidden",
  },
  scroll: { flex: 1, zIndex: 1 },
  scrollContent: {
    paddingHorizontal: 24,
    paddingBottom: Platform.OS === "web" ? 34 : 100,
    flexGrow: 1,
    justifyContent: "center",
  },
  header: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    marginBottom: 40,
    marginTop: 8,
  },
  logo: {
    fontFamily: "Inter_700Bold",
    fontSize: 22,
    color: Colors.light.text,
    letterSpacing: -0.5,
  },
  logoAccent: { color: Colors.light.tint },
  logoSub: {
    fontFamily: "Inter_400Regular",
    fontSize: 11,
    color: Colors.light.textTertiary,
    letterSpacing: 1.5,
    textTransform: "uppercase",
  },
  hero: { marginBottom: 32 },
  eyebrow: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 11,
    color: Colors.light.tint,
    letterSpacing: 2,
    textTransform: "uppercase",
    marginBottom: 12,
  },
  heroHeading: {
    fontFamily: "Inter_700Bold",
    fontSize: 38,
    color: Colors.light.text,
    lineHeight: 44,
    letterSpacing: -1,
    marginBottom: 12,
  },
  heroSub: {
    fontFamily: "Inter_400Regular",
    fontSize: 15,
    color: Colors.light.textSecondary,
    lineHeight: 22,
  },
  searchBox: {
    backgroundColor: Colors.light.background,
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: Colors.light.border,
    marginBottom: 24,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 20,
    elevation: 4,
  },
  searchBoxFocused: {
    borderColor: Colors.light.tint,
    shadowOpacity: 0.12,
  },
  searchInput: {
    fontFamily: "Inter_400Regular",
    fontSize: 15,
    color: Colors.light.text,
    padding: 20,
    minHeight: 100,
    textAlignVertical: "top",
    lineHeight: 22,
  },
  searchFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingBottom: 14,
    paddingTop: 4,
    borderTopWidth: 1,
    borderTopColor: Colors.light.borderLight,
  },
  charCount: {
    fontFamily: "Inter_400Regular",
    fontSize: 11,
    color: Colors.light.textTertiary,
  },
  searchBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: Colors.light.tint,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 50,
  },
  searchBtnDisabled: { backgroundColor: Colors.light.textTertiary },
  searchBtnPressed: { opacity: 0.85, transform: [{ scale: 0.97 }] },
  searchBtnText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
    color: "#fff",
  },
  examples: { marginBottom: 32 },
  examplesLabel: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 11,
    color: Colors.light.textTertiary,
    letterSpacing: 1.5,
    textTransform: "uppercase",
    marginBottom: 12,
  },
  examplesRow: { gap: 8, paddingRight: 4 },
  exampleChip: {
    backgroundColor: Colors.light.backgroundSecondary,
    borderWidth: 1,
    borderColor: Colors.light.border,
    borderRadius: 50,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  exampleChipPressed: {
    backgroundColor: Colors.light.tintLight,
    borderColor: Colors.light.tint + "40",
  },
  exampleChipText: {
    fontFamily: "Inter_400Regular",
    fontSize: 13,
    color: Colors.light.textSecondary,
  },
  footer: {
    fontFamily: "Inter_400Regular",
    fontSize: 11,
    color: Colors.light.textTertiary,
    textAlign: "center",
  },
  errorBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#FEF2F2",
    borderWidth: 1,
    borderColor: "#FECACA",
    borderRadius: 12,
    padding: 12,
    marginBottom: 16,
  },
  errorText: {
    fontFamily: "Inter_400Regular",
    fontSize: 13,
    color: Colors.light.error,
    flex: 1,
  },
});
