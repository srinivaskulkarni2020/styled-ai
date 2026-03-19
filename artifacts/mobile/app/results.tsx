import { Icon } from "@/components/Icon";
import * as Haptics from "expo-haptics";
import { Image } from "expo-image";
import * as Linking from "expo-linking";
import { router, useLocalSearchParams } from "expo-router";
import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import Colors from "@/constants/colors";
import { getApiUrl } from "@/utils/api";

type PortalProduct = {
  portal: string;
  portalColor: string;
  productName: string;
  brand: string;
  price: number;
  originalPrice: number;
  discountPercent: number;
  rating: number;
  reviewCount: number;
  productUrl: string;
  isBestBuy: boolean;
  bestBuyReason: string;
};

type OutfitItem = {
  id: string;
  category: string;
  description: string;
  color: string;
  whyRecommended: string;
  portalProducts: PortalProduct[];
};

type Outfit = {
  outfitTitle: string;
  styleDescription: string;
  occasion: string;
  targetProfile: string;
  totalBudgetMin: number;
  totalBudgetMax: number;
  items: OutfitItem[];
  outfitImage?: string | null;
};

type JobData = {
  jobId: string;
  status: string;
  prompt: string;
  outfits: Outfit[];
  error?: string | null;
};

const LOADING_MSGS = [
  "Understanding your style...",
  "Building your outfit plan...",
  "Scanning Myntra for matches...",
  "Browsing Amazon Fashion...",
  "Filtering 4-star products...",
  "Almost there...",
];

function StarRating({ rating }: { rating: number }) {
  return (
    <View style={starStyles.row}>
      {[1, 2, 3, 4, 5].map((s) => (
        <Icon
          key={s}
          name="star"
          size={10}
          color={s <= Math.round(rating) ? "#F59E0B" : Colors.light.border}
          style={{ marginRight: 1 }}
        />
      ))}
      <Text style={starStyles.label}>{rating.toFixed(1)}</Text>
    </View>
  );
}

const starStyles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center" },
  label: {
    fontFamily: "Inter_500Medium",
    fontSize: 11,
    color: Colors.light.textSecondary,
    marginLeft: 3,
  },
});

function formatINR(value: number | undefined | null): string {
  const n = Number(value);
  if (!isFinite(n)) return "—";
  return n.toLocaleString("en-IN");
}

function PortalCard({ product }: { product: PortalProduct }) {
  const scaleAnim = useRef(new Animated.Value(1)).current;

  const handlePress = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (Platform.OS === "web") {
      window.open(product.productUrl, "_blank");
    } else {
      Linking.openURL(product.productUrl);
    }
  };

  const onPressIn = () => {
    Animated.spring(scaleAnim, {
      toValue: 0.97,
      useNativeDriver: true,
      tension: 100,
    }).start();
  };

  const onPressOut = () => {
    Animated.spring(scaleAnim, {
      toValue: 1,
      useNativeDriver: true,
      tension: 100,
    }).start();
  };

  const initials = (product.portal ?? "??").substring(0, 2).toUpperCase();
  const price = Number(product.price) || 0;
  const originalPrice = Number(product.originalPrice) || 0;
  const savings = originalPrice - price;

  return (
    <Pressable onPress={handlePress} onPressIn={onPressIn} onPressOut={onPressOut}>
      <Animated.View
        style={[
          portalStyles.card,
          product.isBestBuy && portalStyles.bestBuyCard,
          { transform: [{ scale: scaleAnim }] },
        ]}
      >
        {product.isBestBuy && (
          <View style={portalStyles.bestBuyBadge}>
            <Icon name="award" size={10} color="#fff" />
            <Text style={portalStyles.bestBuyBadgeText}>Best Buy</Text>
          </View>
        )}
        <View style={portalStyles.header}>
          <View style={[portalStyles.portalBadge, { backgroundColor: product.portalColor }]}>
            <Text style={portalStyles.portalBadgeText}>{initials}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={portalStyles.portalName}>{product.portal}</Text>
            <Text style={portalStyles.brand}>{product.brand}</Text>
          </View>
        </View>
        <Text style={portalStyles.productName} numberOfLines={2}>
          {product.productName}
        </Text>
        <View style={portalStyles.priceRow}>
          <Text style={[portalStyles.price, product.isBestBuy && { color: Colors.light.success }]}>
            ₹{formatINR(price)}
          </Text>
          {savings > 0 && (
            <>
              <Text style={portalStyles.originalPrice}>
                ₹{formatINR(originalPrice)}
              </Text>
              <Text style={portalStyles.discount}>{product.discountPercent ?? 0}% off</Text>
            </>
          )}
        </View>
        <View style={portalStyles.metaRow}>
          <StarRating rating={Number(product.rating) || 0} />
          <Text style={portalStyles.reviews}>
            {formatINR(product.reviewCount)} reviews
          </Text>
        </View>
        {product.isBestBuy && product.bestBuyReason ? (
          <Text style={portalStyles.bestBuyReason}>{product.bestBuyReason}</Text>
        ) : null}
        <View style={portalStyles.shopBtn}>
          <Text style={portalStyles.shopBtnText}>Find on Portal</Text>
          <Icon name="external-link" size={12} color={Colors.light.tint} />
        </View>
      </Animated.View>
    </Pressable>
  );
}

const portalStyles = StyleSheet.create({
  card: {
    backgroundColor: Colors.light.card,
    borderRadius: 16,
    padding: 16,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: Colors.light.border,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  bestBuyCard: {
    borderColor: Colors.light.tint,
    borderWidth: 2,
    shadowOpacity: 0.1,
    shadowColor: Colors.light.tint,
  },
  bestBuyBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: Colors.light.tint,
    alignSelf: "flex-start",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 50,
    marginBottom: 10,
  },
  bestBuyBadgeText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 11,
    color: "#fff",
  },
  header: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 10 },
  portalBadge: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  portalBadgeText: {
    fontFamily: "Inter_700Bold",
    fontSize: 12,
    color: "#fff",
  },
  portalName: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
    color: Colors.light.text,
  },
  brand: {
    fontFamily: "Inter_400Regular",
    fontSize: 11,
    color: Colors.light.textTertiary,
  },
  productName: {
    fontFamily: "Inter_500Medium",
    fontSize: 14,
    color: Colors.light.text,
    lineHeight: 20,
    marginBottom: 8,
  },
  priceRow: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 6,
    marginBottom: 8,
  },
  price: {
    fontFamily: "Inter_700Bold",
    fontSize: 18,
    color: Colors.light.text,
  },
  originalPrice: {
    fontFamily: "Inter_400Regular",
    fontSize: 13,
    color: Colors.light.textTertiary,
    textDecorationLine: "line-through",
  },
  discount: {
    fontFamily: "Inter_500Medium",
    fontSize: 12,
    color: Colors.light.success,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  reviews: {
    fontFamily: "Inter_400Regular",
    fontSize: 11,
    color: Colors.light.textTertiary,
  },
  bestBuyReason: {
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    color: Colors.light.tint,
    backgroundColor: Colors.light.tintLight,
    borderRadius: 8,
    padding: 10,
    lineHeight: 18,
    marginBottom: 10,
  },
  shopBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderWidth: 1.5,
    borderColor: Colors.light.tint,
    borderRadius: 10,
    paddingVertical: 10,
  },
  shopBtnText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
    color: Colors.light.tint,
  },
});

function OutfitItemCard({ item }: { item: OutfitItem }) {
  const [expanded, setExpanded] = useState(true);
  return (
    <View style={itemStyles.container}>
      <Pressable
        style={itemStyles.header}
        onPress={() => {
          setExpanded(!expanded);
          Haptics.selectionAsync();
        }}
      >
        <View style={{ flex: 1 }}>
          <Text style={itemStyles.category}>{item.category}</Text>
          <Text style={itemStyles.description} numberOfLines={expanded ? undefined : 1}>
            {item.description}
          </Text>
          <Text style={itemStyles.color}>{item.color}</Text>
        </View>
        <Icon
          name={expanded ? "chevron-up" : "chevron-down"}
          size={18}
          color={Colors.light.textTertiary}
        />
      </Pressable>
      {expanded && (
        <View style={itemStyles.body}>
          <Text style={itemStyles.whyLabel}>Why this works</Text>
          <Text style={itemStyles.why}>{item.whyRecommended}</Text>
          <View style={itemStyles.products}>
            {item.portalProducts.length > 0 ? (
              item.portalProducts.map((p, i) => (
                <PortalCard key={i} product={p} />
              ))
            ) : (
              <View style={itemStyles.productsLoading}>
                <ActivityIndicator size="small" color={Colors.light.tint} />
                <Text style={itemStyles.productsLoadingText}>Finding best prices…</Text>
              </View>
            )}
          </View>
        </View>
      )}
    </View>
  );
}

const itemStyles = StyleSheet.create({
  container: {
    backgroundColor: Colors.light.backgroundSecondary,
    borderRadius: 20,
    marginBottom: 12,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: Colors.light.border,
  },
  header: {
    flexDirection: "row",
    alignItems: "flex-start",
    padding: 18,
    gap: 12,
  },
  category: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    color: Colors.light.tint,
    textTransform: "uppercase",
    letterSpacing: 1,
    marginBottom: 4,
  },
  description: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 15,
    color: Colors.light.text,
    marginBottom: 2,
  },
  color: {
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    color: Colors.light.textSecondary,
  },
  body: { paddingHorizontal: 16, paddingBottom: 16 },
  whyLabel: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 11,
    color: Colors.light.textTertiary,
    textTransform: "uppercase",
    letterSpacing: 1,
    marginBottom: 6,
  },
  why: {
    fontFamily: "Inter_400Regular",
    fontSize: 13,
    color: Colors.light.textSecondary,
    lineHeight: 19,
    marginBottom: 14,
  },
  products: {},
  productsLoading: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 16,
    paddingHorizontal: 4,
  },
  productsLoadingText: {
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    color: Colors.light.textTertiary,
  },
});

function LoadingScreen({ prompt }: { prompt: string }) {
  const [msgIndex, setMsgIndex] = useState(0);
  const fadeAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const interval = setInterval(() => {
      Animated.sequence([
        Animated.timing(fadeAnim, { toValue: 0, duration: 300, useNativeDriver: true }),
        Animated.timing(fadeAnim, { toValue: 1, duration: 300, useNativeDriver: true }),
      ]).start();
      setMsgIndex((i) => (i + 1) % LOADING_MSGS.length);
    }, 2000);
    return () => clearInterval(interval);
  }, []);

  return (
    <View style={loadingStyles.container}>
      <ActivityIndicator size="large" color={Colors.light.tint} />
      <Animated.Text style={[loadingStyles.msg, { opacity: fadeAnim }]}>
        {LOADING_MSGS[msgIndex]}
      </Animated.Text>
      <Text style={loadingStyles.prompt} numberOfLines={2}>
        &ldquo;{prompt}&rdquo;
      </Text>
    </View>
  );
}

const loadingStyles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 40,
    gap: 16,
  },
  msg: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 17,
    color: Colors.light.text,
    textAlign: "center",
  },
  prompt: {
    fontFamily: "Inter_400Regular",
    fontSize: 13,
    color: Colors.light.textSecondary,
    textAlign: "center",
    lineHeight: 20,
  },
});

export default function ResultsScreen() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ jobId: string; prompt: string }>();
  const { jobId, prompt } = params;
  const [job, setJob] = useState<JobData | null>(null);
  const [activeTab, setActiveTab] = useState(0);
  const [outfitImages, setOutfitImages] = useState<Record<number, string>>({});
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const productsPollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const imageFetchedRef = useRef<Set<number>>(new Set());

  const isWeb = Platform.OS === "web";

  useEffect(() => {
    if (!jobId) return;

    const poll = async () => {
      try {
        const res = await fetch(getApiUrl(`/api/outfit/poll/${jobId}`));
        if (!res.ok) return;
        const data = (await res.json()) as JobData;
        setJob(data);
        if (data.status === "done" || data.status === "error") {
          if (pollRef.current) clearInterval(pollRef.current);
          if (data.status === "done") {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          }
        }
      } catch (e) {
        console.error("Poll error:", e);
      }
    };

    poll();
    pollRef.current = setInterval(poll, 3000);
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [jobId]);

  // Lazy-load outfit images after outfit data arrives.
  // Images may still be generating in the background, so we retry with
  // exponential backoff until available (max ~90 seconds).
  useEffect(() => {
    if (!jobId || !job || job.status !== "done") return;

    const fetchWithRetry = (idx: number, attempt = 0) => {
      fetch(getApiUrl(`/api/outfit/${jobId}/image/${idx}`))
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { outfitImage?: string } | null) => {
          if (d?.outfitImage) {
            setOutfitImages((prev) => ({ ...prev, [idx]: d.outfitImage! }));
          } else if (attempt < 8) {
            // Image still generating — retry with backoff (3s, 5s, 8s, 12s …)
            const delay = Math.min(3000 + attempt * 2000, 15000);
            setTimeout(() => fetchWithRetry(idx, attempt + 1), delay);
          }
        })
        .catch(() => {
          if (attempt < 5) {
            setTimeout(() => fetchWithRetry(idx, attempt + 1), 5000);
          }
        });
    };

    job.outfits.forEach((_, idx) => {
      if (imageFetchedRef.current.has(idx)) return;
      imageFetchedRef.current.add(idx);
      fetchWithRetry(idx);
    });
  }, [jobId, job?.status, job?.outfits?.length]);

  // Re-poll outfit data until portal products arrive (Phase 2 is background).
  // Stops once all outfits have at least one item with products populated.
  useEffect(() => {
    if (!jobId || !job || job.status !== "done") return;

    const hasProducts = job.outfits.every(
      (o) => (o.items?.[0]?.portalProducts?.length ?? 0) > 0
    );
    if (hasProducts) {
      if (productsPollRef.current) clearInterval(productsPollRef.current);
      return;
    }

    const pollProducts = async () => {
      try {
        const res = await fetch(getApiUrl(`/api/outfit/poll/${jobId}`));
        if (!res.ok) return;
        const data = (await res.json()) as JobData;
        const ready = data.outfits.every(
          (o) => (o.items?.[0]?.portalProducts?.length ?? 0) > 0
        );
        setJob(data);
        if (ready && productsPollRef.current) {
          clearInterval(productsPollRef.current);
        }
      } catch {}
    };

    productsPollRef.current = setInterval(pollProducts, 4000);
    return () => {
      if (productsPollRef.current) clearInterval(productsPollRef.current);
    };
  }, [jobId, job?.status, job?.outfits]);

  const outfits = job?.outfits ?? [];
  const currentOutfit = outfits[activeTab] ?? outfits[0];
  const currentImage = outfitImages[activeTab] ?? null;

  return (
    <View
      style={[
        resultStyles.container,
        { paddingTop: isWeb ? 67 : insets.top },
      ]}
    >
      {/* Header */}
      <View style={resultStyles.header}>
        <Pressable
          onPress={() => router.back()}
          style={({ pressed }) => [resultStyles.backBtn, pressed && { opacity: 0.6 }]}
        >
          <Icon name="arrow-left" size={20} color={Colors.light.text} />
        </Pressable>
        <View style={{ flex: 1 }}>
          {job?.status === "done" && currentOutfit ? (
            outfits.length > 1 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={{ flexGrow: 0 }}
              >
                <View style={{ flexDirection: "row", gap: 8 }}>
                  {outfits.map((o, i) => (
                    <Pressable
                      key={i}
                      onPress={() => {
                        setActiveTab(i);
                        Haptics.selectionAsync();
                      }}
                      style={[
                        resultStyles.tabPill,
                        activeTab === i && resultStyles.tabPillActive,
                      ]}
                    >
                      <Text
                        style={[
                          resultStyles.tabPillText,
                          activeTab === i && resultStyles.tabPillTextActive,
                        ]}
                      >
                        Look {i + 1}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </ScrollView>
            ) : (
              <Text style={resultStyles.title} numberOfLines={1}>
                {currentOutfit.outfitTitle}
              </Text>
            )
          ) : (
            <Text style={resultStyles.titleMuted}>Generating outfit...</Text>
          )}
        </View>
        <Pressable
          onPress={() => router.back()}
          style={({ pressed }) => [resultStyles.newSearchBtn, pressed && { opacity: 0.6 }]}
        >
          <Icon name="plus" size={18} color={Colors.light.tint} />
        </Pressable>
      </View>

      {/* Content */}
      {!job || job.status === "analyzing" ? (
        <LoadingScreen prompt={prompt ?? ""} />
      ) : job.status === "error" ? (
        <View style={resultStyles.errorContainer}>
          <Icon name="alert-circle" size={40} color={Colors.light.error} />
          <Text style={resultStyles.errorText}>Something went wrong</Text>
          <Text style={resultStyles.errorSub}>{job.error ?? "Please try again."}</Text>
          <Pressable style={resultStyles.retryBtn} onPress={() => router.back()}>
            <Text style={resultStyles.retryBtnText}>Try Again</Text>
          </Pressable>
        </View>
      ) : currentOutfit ? (
        <ScrollView
          style={resultStyles.scroll}
          contentContainerStyle={[
            resultStyles.scrollContent,
            { paddingBottom: isWeb ? 34 : insets.bottom + 100 },
          ]}
          showsVerticalScrollIndicator={false}
        >
          {/* Outfit image — loads lazily via a separate API call */}
          <View style={resultStyles.outfitImageContainer}>
            {currentImage ? (
              <>
                <Image
                  source={{ uri: currentImage }}
                  style={resultStyles.outfitImage}
                  contentFit="cover"
                />
                <View style={resultStyles.outfitImageBadge}>
                  <Icon name="zap" size={10} color="#fff" />
                  <Text style={resultStyles.outfitImageBadgeText}>AI Generated Look</Text>
                </View>
              </>
            ) : (
              <View style={resultStyles.outfitImagePlaceholder}>
                <ActivityIndicator size="small" color={Colors.light.tint} />
                <Text style={resultStyles.outfitImagePlaceholderText}>Generating look...</Text>
              </View>
            )}
          </View>

          {/* Outfit overview */}
          <View style={resultStyles.overview}>
            <Text style={resultStyles.outfitTitle}>{currentOutfit.outfitTitle}</Text>
            <Text style={resultStyles.styleDesc}>{currentOutfit.styleDescription}</Text>
            <View style={resultStyles.metaRow}>
              <View style={resultStyles.metaBadge}>
                <Icon name="map-pin" size={11} color={Colors.light.textSecondary} />
                <Text style={resultStyles.metaBadgeText}>{currentOutfit.occasion}</Text>
              </View>
              <View style={resultStyles.metaBadge}>
                <Icon name="user" size={11} color={Colors.light.textSecondary} />
                <Text style={resultStyles.metaBadgeText}>{currentOutfit.targetProfile}</Text>
              </View>
              <View style={resultStyles.metaBadge}>
                <Icon name="tag" size={11} color={Colors.light.textSecondary} />
                <Text style={resultStyles.metaBadgeText}>
                  ₹{formatINR(currentOutfit.totalBudgetMin)} – ₹{formatINR(currentOutfit.totalBudgetMax)}
                </Text>
              </View>
            </View>
          </View>

          {/* Items */}
          <Text style={resultStyles.sectionLabel}>Your Closet</Text>
          {(currentOutfit.items ?? []).length === 0 ? (
            <View style={resultStyles.emptyItems}>
              <ActivityIndicator size="small" color={Colors.light.tint} />
              <Text style={resultStyles.emptyItemsText}>Loading outfit details...</Text>
            </View>
          ) : (
            (currentOutfit.items ?? []).map((item, i) => (
              <OutfitItemCard key={i} item={item} />
            ))
          )}
        </ScrollView>
      ) : null}
    </View>
  );
}

const resultStyles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.light.background,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: Colors.light.border,
    gap: 12,
    backgroundColor: Colors.light.background,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Colors.light.backgroundSecondary,
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    fontFamily: "Inter_700Bold",
    fontSize: 17,
    color: Colors.light.text,
    letterSpacing: -0.3,
  },
  titleMuted: {
    fontFamily: "Inter_500Medium",
    fontSize: 15,
    color: Colors.light.textSecondary,
  },
  tabPill: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 50,
    backgroundColor: Colors.light.backgroundSecondary,
  },
  tabPillActive: { backgroundColor: Colors.light.tint },
  tabPillText: {
    fontFamily: "Inter_500Medium",
    fontSize: 13,
    color: Colors.light.textSecondary,
  },
  tabPillTextActive: { color: "#fff" },
  newSearchBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Colors.light.tintLight,
    alignItems: "center",
    justifyContent: "center",
  },
  scroll: { flex: 1 },
  scrollContent: { paddingHorizontal: 16, paddingTop: 16 },
  overview: {
    backgroundColor: Colors.light.backgroundSecondary,
    borderRadius: 20,
    padding: 20,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: Colors.light.border,
  },
  outfitTitle: {
    fontFamily: "Inter_700Bold",
    fontSize: 22,
    color: Colors.light.text,
    letterSpacing: -0.5,
    marginBottom: 8,
  },
  styleDesc: {
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    color: Colors.light.textSecondary,
    lineHeight: 21,
    marginBottom: 14,
  },
  metaRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  metaBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: Colors.light.background,
    borderWidth: 1,
    borderColor: Colors.light.border,
    borderRadius: 50,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  metaBadgeText: {
    fontFamily: "Inter_400Regular",
    fontSize: 11,
    color: Colors.light.textSecondary,
  },
  sectionLabel: {
    fontFamily: "Inter_700Bold",
    fontSize: 18,
    color: Colors.light.text,
    marginBottom: 14,
    letterSpacing: -0.3,
  },
  errorContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 40,
    gap: 12,
  },
  errorText: {
    fontFamily: "Inter_700Bold",
    fontSize: 20,
    color: Colors.light.text,
  },
  errorSub: {
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    color: Colors.light.textSecondary,
    textAlign: "center",
  },
  retryBtn: {
    backgroundColor: Colors.light.tint,
    borderRadius: 50,
    paddingHorizontal: 24,
    paddingVertical: 12,
    marginTop: 8,
  },
  outfitImageContainer: {
    borderRadius: 20,
    overflow: "hidden",
    marginBottom: 20,
    position: "relative",
    aspectRatio: 1,
  },
  outfitImage: {
    width: "100%",
    height: "100%",
  },
  outfitImageBadge: {
    position: "absolute",
    bottom: 12,
    left: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "rgba(0,0,0,0.55)",
    borderRadius: 20,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  outfitImageBadgeText: {
    fontFamily: "Inter_500Medium",
    fontSize: 11,
    color: "#fff",
  },
  outfitImagePlaceholder: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: Colors.light.backgroundSecondary,
  },
  outfitImagePlaceholderText: {
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    color: Colors.light.textTertiary,
  },
  emptyItems: {
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    paddingVertical: 40,
  },
  emptyItemsText: {
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    color: Colors.light.textSecondary,
  },
  retryBtnText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 15,
    color: "#fff",
  },
});
