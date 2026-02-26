import React from "react";
import {
  View,
  Text,
  StyleSheet,
  Modal,
  Linking,
  TouchableOpacity,
  Image,
  BackHandler,
  Platform,
} from "react-native";
import { useEffect } from "react";
import { Ionicons } from "@expo/vector-icons";

interface ForceUpdateModalProps {
  visible: boolean;
  currentVersion: string;
  minVersion: string | null;
}

const PLAY_STORE_URL =
  "https://play.google.com/store/apps/details?id=com.shopstatus.app";

export default function ForceUpdateModal({
  visible,
  currentVersion,
  minVersion,
}: ForceUpdateModalProps) {
  // Block hardware back button on Android so user can't dismiss
  useEffect(() => {
    if (!visible) return;

    const backHandler = BackHandler.addEventListener(
      "hardwareBackPress",
      () => true // returning true prevents default back behavior
    );

    return () => backHandler.remove();
  }, [visible]);

  const handleUpdate = () => {
    if (Platform.OS === "android") {
      Linking.openURL(PLAY_STORE_URL);
    }
    // For iOS, replace with App Store URL when needed
  };

  return (
    <Modal
      visible={visible}
      animationType="fade"
      transparent={false}
      statusBarTranslucent
      onRequestClose={() => {
        // Do nothing — prevent dismissal
      }}
    >
      <View style={styles.container}>
        <View style={styles.card}>
          {/* Icon */}
          <View style={styles.iconContainer}>
            <Ionicons name="cloud-download-outline" size={72} color="#4F46E5" />
          </View>

          {/* Title */}
          <Text style={styles.title}>Update Required</Text>

          {/* Message */}
          <Text style={styles.message}>
            A new version of Availo is available. Please update to continue
            using the app.
          </Text>

          {/* Version info */}
          <View style={styles.versionRow}>
            <Text style={styles.versionLabel}>Your version:</Text>
            <Text style={styles.versionValue}>{currentVersion}</Text>
          </View>
          {minVersion && (
            <View style={styles.versionRow}>
              <Text style={styles.versionLabel}>Required version:</Text>
              <Text style={[styles.versionValue, { color: "#4F46E5" }]}>
                {minVersion}+
              </Text>
            </View>
          )}

          {/* Update button */}
          <TouchableOpacity
            style={styles.updateButton}
            onPress={handleUpdate}
            activeOpacity={0.85}
          >
            <Ionicons
              name="logo-google-playstore"
              size={22}
              color="#fff"
              style={{ marginRight: 8 }}
            />
            <Text style={styles.updateButtonText}>Update Now</Text>
          </TouchableOpacity>

          {/* Footer note */}
          <Text style={styles.footerNote}>
            This update includes important improvements and bug fixes.
          </Text>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F0F0FF",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 24,
  },
  card: {
    backgroundColor: "#fff",
    borderRadius: 20,
    paddingVertical: 36,
    paddingHorizontal: 28,
    alignItems: "center",
    width: "100%",
    maxWidth: 380,
    elevation: 8,
    shadowColor: "#4F46E5",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
  },
  iconContainer: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: "#EEF2FF",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 20,
  },
  title: {
    fontSize: 24,
    fontWeight: "bold",
    color: "#1F2937",
    marginBottom: 12,
    textAlign: "center",
  },
  message: {
    fontSize: 15,
    color: "#6B7280",
    textAlign: "center",
    lineHeight: 22,
    marginBottom: 20,
  },
  versionRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    width: "100%",
    paddingVertical: 8,
    paddingHorizontal: 12,
    backgroundColor: "#F9FAFB",
    borderRadius: 8,
    marginBottom: 6,
  },
  versionLabel: {
    fontSize: 14,
    color: "#6B7280",
  },
  versionValue: {
    fontSize: 14,
    fontWeight: "600",
    color: "#1F2937",
  },
  updateButton: {
    flexDirection: "row",
    backgroundColor: "#4F46E5",
    paddingVertical: 14,
    paddingHorizontal: 32,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    width: "100%",
    marginTop: 20,
    marginBottom: 16,
  },
  updateButtonText: {
    color: "#fff",
    fontSize: 17,
    fontWeight: "bold",
  },
  footerNote: {
    fontSize: 12,
    color: "#9CA3AF",
    textAlign: "center",
  },
});
