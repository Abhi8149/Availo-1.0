import React, { useCallback, useMemo } from "react";
import { View, Text, TouchableOpacity, StyleSheet, Alert } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Id } from "../../convex/_generated/dataModel";
import ShopImage from "../common/ShopImage";
import { DirectionsService } from "../../services/directionsService";

interface Shop {
  _id: Id<"shops">;
  name: string;
  category: string;
  location: {
    lat: number;
    lng: number;
    address?: string;
  };
  isOpen: boolean;
  lastUpdated: number;
  mobileNumber?: string;
  shopImageId?: string;
  estimatedTime?: {
    hours: number;
    minutes: number;
    action: "opening" | "closing";
  };
  businessHours?: {
    openTime: string;
    closeTime: string;
  };
  hasDelivery?: boolean;
  deliveryRange?: number;
  distance?: number | null;
  isVerified?: boolean;
  verifiedAt?: number;
}

interface ShopCardProps {
  shop: Shop;
  onViewInventory?: () => void;
  showInventoryButton?: boolean;
}

// ─── Pure helper functions (defined once, never recreated on render) ───────────

function formatLastUpdated(timestamp: number) {
  const date = new Date(timestamp);
  const now = new Date();
  const diffInMinutes = Math.floor((now.getTime() - date.getTime()) / (1000 * 60));
  if (diffInMinutes < 1) return "Just now";
  if (diffInMinutes < 60) return `${diffInMinutes}m ago`;
  if (diffInMinutes < 1440) return `${Math.floor(diffInMinutes / 60)}h ago`;
  return date.toLocaleDateString();
}

function formatEstimatedTime(estimatedTime: { hours: number; minutes: number; action: "opening" | "closing" }) {
  const { hours, minutes, action } = estimatedTime;
  const totalMinutes = hours * 60 + minutes;
  if (totalMinutes === 0) return null;
  return {
    text: `${action === "opening" ? "Opening" : "Closing"} in ${totalMinutes} min`,
    isUrgent: totalMinutes <= 10,
    isOpening: action === "opening",
    totalMinutes,
  };
}

function formatBusinessHours(businessHours: { openTime: string; closeTime: string }) {
  const fmt = (time: string) => {
    const [h, m] = time.split(":");
    const hour = parseInt(h, 10);
    const minute = parseInt(m, 10);
    const period = hour >= 12 ? "PM" : "AM";
    const display = hour === 0 ? 12 : hour > 12 ? hour - 12 : hour;
    return `${display}:${minute.toString().padStart(2, "0")} ${period}`;
  };
  return `${fmt(businessHours.openTime)} - ${fmt(businessHours.closeTime)}`;
}

function getUrgencyLevel(totalMinutes: number): "critical" | "urgent" | "warning" | "normal" {
  if (totalMinutes <= 5) return "critical";
  if (totalMinutes <= 10) return "urgent";
  if (totalMinutes <= 30) return "warning";
  return "normal";
}

function formatDistance(distance: number | null | undefined) {
  if (distance === null || distance === undefined) return null;
  if (distance < 1) return `${Math.round(distance * 1000)}m away`;
  return `${distance}km away`;
}

function getCategoryIcon(category: string): string {
  const icons: Record<string, string> = {
    grocery: "basket",
    restaurant: "restaurant",
    pharmacy: "medical",
    clothing: "shirt",
    electronics: "phone-portrait",
    bakery: "cafe",
    hardware: "hammer",
    beauty: "sparkles",
    books: "book",
    other: "storefront",
  };
  return icons[category] || "storefront";
}

// ─── Styles (defined before lookup tables so they can reference style objects) ─

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: "#E5E7EB",
    elevation: 3,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    zIndex: 1,
  },
  imageContainer: {
    width: "100%",
    height: 120,
    borderRadius: 12,
    overflow: "hidden",
    marginBottom: 12,
  },
  shopImage: {
    width: "100%",
    height: "100%",
  },
  header: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: 12,
  },
  iconContainer: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: "#EFF6FF",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  shopInfo: {
    flex: 1,
    marginRight: 12,
  },
  shopName: {
    fontSize: 16,
    fontWeight: "600",
    color: "#1F2937",
    marginBottom: 2,
  },
  category: {
    fontSize: 14,
    color: "#6B7280",
    marginBottom: 2,
  },
  address: {
    fontSize: 12,
    color: "#9CA3AF",
    marginBottom: 4,
  },
  businessHoursContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 4,
  },
  businessHoursText: {
    fontSize: 11,
    color: "#6B7280",
    fontStyle: "italic",
  },
  statusBadge: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 16,
    gap: 4,
  },
  statusOpen: { backgroundColor: "#DCFCE7" },
  statusClosed: { backgroundColor: "#FEE2E2" },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  statusDotOpen: { backgroundColor: "#16A34A" },
  statusDotClosed: { backgroundColor: "#DC2626" },
  statusText: { fontSize: 11, fontWeight: "600" },
  statusTextOpen: { color: "#16A34A" },
  statusTextClosed: { color: "#DC2626" },

  // ── Estimated Time Styles ──────────────────────────────────────────────────
  estimatedTimeNormalOpening: {
    flexDirection: "row", alignItems: "center", gap: 4,
    marginBottom: 12, paddingHorizontal: 10, paddingVertical: 6,
    backgroundColor: "#EFF6FF", borderRadius: 10, alignSelf: "flex-start",
    borderWidth: 1, borderColor: "#DBEAFE",
  },
  estimatedTimeTextNormalOpening: { fontSize: 12, color: "#2563EB", fontWeight: "500" },

  estimatedTimeWarningOpening: {
    flexDirection: "row", alignItems: "center", gap: 4,
    marginBottom: 12, paddingHorizontal: 10, paddingVertical: 6,
    backgroundColor: "#F0FDF4", borderRadius: 10, alignSelf: "flex-start",
    borderWidth: 1, borderColor: "#BBF7D0",
  },
  estimatedTimeTextWarningOpening: { fontSize: 12, color: "#65A30D", fontWeight: "600" },

  estimatedTimeUrgentOpening: {
    flexDirection: "row", alignItems: "center", gap: 4,
    marginBottom: 12, paddingHorizontal: 10, paddingVertical: 6,
    backgroundColor: "#F0FDF4", borderRadius: 10, alignSelf: "flex-start",
    borderWidth: 1, borderColor: "#16A34A",
    shadowColor: "#16A34A", shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2, shadowRadius: 2, elevation: 2,
  },
  estimatedTimeTextUrgentOpening: { fontSize: 12, color: "#16A34A", fontWeight: "700" },

  estimatedTimeCriticalOpening: {
    flexDirection: "row", alignItems: "center", gap: 4,
    marginBottom: 12, paddingHorizontal: 12, paddingVertical: 8,
    backgroundColor: "#ECFDF5", borderRadius: 12, alignSelf: "flex-start",
    borderWidth: 2, borderColor: "#059669",
    shadowColor: "#059669", shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3, shadowRadius: 4, elevation: 4,
  },
  estimatedTimeTextCriticalOpening: { fontSize: 13, color: "#059669", fontWeight: "800" },

  estimatedTimeNormalClosing: {
    flexDirection: "row", alignItems: "center", gap: 4,
    marginBottom: 12, paddingHorizontal: 10, paddingVertical: 6,
    backgroundColor: "#EFF6FF", borderRadius: 10, alignSelf: "flex-start",
    borderWidth: 1, borderColor: "#DBEAFE",
  },
  estimatedTimeTextNormalClosing: { fontSize: 12, color: "#2563EB", fontWeight: "500" },

  estimatedTimeWarningClosing: {
    flexDirection: "row", alignItems: "center", gap: 4,
    marginBottom: 12, paddingHorizontal: 10, paddingVertical: 6,
    backgroundColor: "#FFFBEB", borderRadius: 10, alignSelf: "flex-start",
    borderWidth: 1, borderColor: "#FED7AA",
  },
  estimatedTimeTextWarningClosing: { fontSize: 12, color: "#D97706", fontWeight: "600" },

  estimatedTimeUrgentClosing: {
    flexDirection: "row", alignItems: "center", gap: 4,
    marginBottom: 12, paddingHorizontal: 10, paddingVertical: 6,
    backgroundColor: "#FFF7ED", borderRadius: 10, alignSelf: "flex-start",
    borderWidth: 1, borderColor: "#EA580C",
    shadowColor: "#EA580C", shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2, shadowRadius: 2, elevation: 2,
  },
  estimatedTimeTextUrgentClosing: { fontSize: 12, color: "#EA580C", fontWeight: "700" },

  estimatedTimeCriticalClosing: {
    flexDirection: "row", alignItems: "center", gap: 4,
    marginBottom: 12, paddingHorizontal: 12, paddingVertical: 8,
    backgroundColor: "#FEF2F2", borderRadius: 12, alignSelf: "flex-start",
    borderWidth: 2, borderColor: "#DC2626",
    shadowColor: "#DC2626", shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3, shadowRadius: 4, elevation: 4,
  },
  estimatedTimeTextCriticalClosing: { fontSize: 13, color: "#DC2626", fontWeight: "800" },

  // Legacy (kept for safety)
  estimatedTimeContainer: {
    flexDirection: "row", alignItems: "center", gap: 4,
    marginBottom: 12, paddingHorizontal: 8, paddingVertical: 4,
    backgroundColor: "#EFF6FF", borderRadius: 8, alignSelf: "flex-start",
  },
  estimatedTime: { fontSize: 12, color: "#2563EB", fontWeight: "500" },

  distanceContainer: {
    flexDirection: "row", alignItems: "center", gap: 4,
    marginBottom: 12, paddingHorizontal: 8, paddingVertical: 4,
    backgroundColor: "#F0FDF4", borderRadius: 8, alignSelf: "flex-start",
  },
  distanceText: { fontSize: 12, color: "#16A34A", fontWeight: "500" },
  footer: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  lastUpdated: { fontSize: 12, color: "#9CA3AF" },
  actions: { flexDirection: "row", gap: 8 },
  directionSection: { alignItems: "flex-end", gap: 4 },
  inventoryButton: {
    flexDirection: "row", alignItems: "center",
    paddingHorizontal: 12, paddingVertical: 6,
    borderRadius: 8, backgroundColor: "#EFF6FF", gap: 4,
  },
  inventoryText: { fontSize: 12, color: "#2563EB", fontWeight: "500" },
  directionsButton: {
    flexDirection: "row", alignItems: "center",
    paddingHorizontal: 12, paddingVertical: 6,
    borderRadius: 8, backgroundColor: "#EFF6FF", gap: 4,
  },
  directionsText: { fontSize: 12, color: "#2563EB", fontWeight: "500" },
  deliveryContainer: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4 },
  deliveryText: { fontSize: 12, color: "#2563EB", fontWeight: "500" },
  shopNameRow: { flexDirection: "row", alignItems: "center", marginBottom: 4 },
  verifiedBadge: {
    flexDirection: "row", alignItems: "center",
    backgroundColor: "#D1FAE5", paddingHorizontal: 8, paddingVertical: 3,
    borderRadius: 12, gap: 3, marginLeft: 4,
    shadowColor: "#10B981", shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2, shadowRadius: 2, elevation: 2,
  },
  verifiedText: { fontSize: 11, color: "#10B981", fontWeight: "600" },
  verifiedIconContainer: {
    marginLeft: 6, backgroundColor: "#F0FDF4",
    borderRadius: 12, padding: 2,
    borderWidth: 1, borderColor: "#10B981",
    shadowColor: "#10B981", shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.3, shadowRadius: 2, elevation: 3,
  },
});

// ─── Static lookup tables (reference styles directly — fully type-safe) ────────
type UrgencyLevel = "critical" | "urgent" | "warning" | "normal";
type Direction = "opening" | "closing";

const CONTAINER_STYLE: Record<Direction, Record<UrgencyLevel, object>> = {
  opening: {
    critical: styles.estimatedTimeCriticalOpening,
    urgent:   styles.estimatedTimeUrgentOpening,
    warning:  styles.estimatedTimeWarningOpening,
    normal:   styles.estimatedTimeNormalOpening,
  },
  closing: {
    critical: styles.estimatedTimeCriticalClosing,
    urgent:   styles.estimatedTimeUrgentClosing,
    warning:  styles.estimatedTimeWarningClosing,
    normal:   styles.estimatedTimeNormalClosing,
  },
};

const TEXT_STYLE: Record<Direction, Record<UrgencyLevel, object>> = {
  opening: {
    critical: styles.estimatedTimeTextCriticalOpening,
    urgent:   styles.estimatedTimeTextUrgentOpening,
    warning:  styles.estimatedTimeTextWarningOpening,
    normal:   styles.estimatedTimeTextNormalOpening,
  },
  closing: {
    critical: styles.estimatedTimeTextCriticalClosing,
    urgent:   styles.estimatedTimeTextUrgentClosing,
    warning:  styles.estimatedTimeTextWarningClosing,
    normal:   styles.estimatedTimeTextNormalClosing,
  },
};

const ICON_COLOR: Record<Direction, Record<UrgencyLevel, string>> = {
  opening: { critical: "#059669", urgent: "#16A34A", warning: "#65A30D", normal: "#2563EB" },
  closing: { critical: "#DC2626", urgent: "#EA580C", warning: "#D97706", normal: "#2563EB" },
};

// ─── Component ─────────────────────────────────────────────────────────────────

const ShopCard = React.memo(function ShopCard({
  shop,
  onViewInventory,
  showInventoryButton = false,
}: ShopCardProps) {
  const handleGetDirections = useCallback(async () => {
    const { lat, lng, address } = shop.location;
    try {
      await DirectionsService.openDirections({ latitude: lat, longitude: lng, shopName: shop.name, address });
    } catch (error) {
      console.error("Error opening directions:", error);
      Alert.alert("Error", "Unable to open directions");
    }
  }, [shop.location, shop.name]);

  const estimatedTimeInfo = useMemo(() => {
    if (!shop.estimatedTime) return null;
    const info = formatEstimatedTime(shop.estimatedTime);
    if (!info) return null;
    const urgencyLevel = getUrgencyLevel(info.totalMinutes);
    const dir: Direction = info.isOpening ? "opening" : "closing";
    return {
      ...info,
      containerStyle: CONTAINER_STYLE[dir][urgencyLevel],
      textStyle: TEXT_STYLE[dir][urgencyLevel],
      iconColor: ICON_COLOR[dir][urgencyLevel],
      iconName: urgencyLevel === "critical" ? (info.isOpening ? "flash" : "warning") : "time-outline",
    };
  }, [shop.estimatedTime]);

  const formattedDistance    = useMemo(() => formatDistance(shop.distance),   [shop.distance]);
  const formattedLastUpdated = useMemo(() => formatLastUpdated(shop.lastUpdated), [shop.lastUpdated]);
  const formattedBusinessHours = useMemo(
    () => shop.businessHours ? formatBusinessHours(shop.businessHours) : null,
    [shop.businessHours]
  );
  const categoryIcon = useMemo(() => getCategoryIcon(shop.category), [shop.category]);

  return (
    <TouchableOpacity
      style={styles.card}
      onPress={onViewInventory}
      activeOpacity={onViewInventory ? 0.8 : 1}
      disabled={!onViewInventory}
    >
      {shop.shopImageId && (
        <View style={styles.imageContainer}>
          <ShopImage imageUrl={shop.shopImageId} />
        </View>
      )}

      <View style={styles.header}>
        <View style={styles.iconContainer}>
          <Ionicons name={categoryIcon as any} size={24} color="#2563EB" />
        </View>
        <View style={styles.shopInfo}>
          <View style={styles.shopNameRow}>
            <Text style={styles.shopName}>{shop.name}</Text>
            {shop.isVerified && (
              <View style={styles.verifiedBadge}>
                <Ionicons name="shield-checkmark" size={14} color="#10B981" />
              </View>
            )}
          </View>
          <Text style={styles.category}>
            {shop.category.charAt(0).toUpperCase() + shop.category.slice(1)}
          </Text>
          {shop.location.address && (
            <Text style={styles.address} numberOfLines={1}>{shop.location.address}</Text>
          )}
          {formattedBusinessHours && (
            <View style={styles.businessHoursContainer}>
              <Ionicons name="time-outline" size={12} color="#6B7280" />
              <Text style={styles.businessHoursText}>Regular hours: {formattedBusinessHours}</Text>
            </View>
          )}
          {shop.hasDelivery && shop.deliveryRange !== undefined && shop.distance !== undefined && (
            <View style={styles.deliveryContainer}>
              <Ionicons name="bicycle" size={12} color="#2563EB" />
              <Text style={styles.deliveryText}>
                Delivers up to {shop.deliveryRange}km
                {shop.distance !== null && shop.distance <= shop.deliveryRange
                  ? " (Available here)" : " (Out of range)"}
              </Text>
            </View>
          )}
        </View>
        <View style={[styles.statusBadge, shop.isOpen ? styles.statusOpen : styles.statusClosed]}>
          <View style={[styles.statusDot, shop.isOpen ? styles.statusDotOpen : styles.statusDotClosed]} />
          <Text style={[styles.statusText, shop.isOpen ? styles.statusTextOpen : styles.statusTextClosed]}>
            {shop.isOpen ? "Open" : "Closed"}
          </Text>
        </View>
      </View>

      {estimatedTimeInfo && (
        <View style={estimatedTimeInfo.containerStyle as any}>
          <Ionicons name={estimatedTimeInfo.iconName as any} size={14} color={estimatedTimeInfo.iconColor} />
          <Text style={estimatedTimeInfo.textStyle as any}>{estimatedTimeInfo.text}</Text>
        </View>
      )}

      {formattedDistance && (
        <View style={styles.distanceContainer}>
          <Ionicons name="location-outline" size={14} color="#16A34A" />
          <Text style={styles.distanceText}>{formattedDistance}</Text>
        </View>
      )}

      <View style={styles.footer}>
        <Text style={styles.lastUpdated}>Updated {formattedLastUpdated}</Text>
        <View style={styles.actions}>
          {showInventoryButton && onViewInventory && (
            <TouchableOpacity style={styles.inventoryButton} onPress={onViewInventory}>
              <Ionicons name="cube-outline" size={16} color="#2563EB" />
              <Text style={styles.inventoryText}>Items</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity style={styles.directionsButton} onPress={handleGetDirections}>
            <Ionicons name="navigate" size={16} color="#2563EB" />
            <Text style={styles.directionsText}>Directions</Text>
          </TouchableOpacity>
        </View>
      </View>
    </TouchableOpacity>
  );
});

export default ShopCard;
