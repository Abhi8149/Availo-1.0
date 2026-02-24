import React from 'react';
import { View, StyleSheet, ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';

interface ShopImageProps {
  imageUrl?: string; // Receives Cloudinary URL directly
  style?: ViewStyle;
  contentFit?: 'contain' | 'cover' | 'fill' | 'scale-down';
  showOriginalSize?: boolean;
  priority?: 'low' | 'normal' | 'high';
}

// Inject Cloudinary auto-optimizations (quality + format + width) if not already present.
// Only modifies Cloudinary URLs — all other URLs are returned unchanged.
function optimizeCloudinaryUrl(url: string, width: number): string {
  if (!url || !url.includes('res.cloudinary.com')) return url;
  // Skip if transformations are already applied
  if (url.includes('/upload/w_') || url.includes('/upload/q_')) return url;
  return url.replace('/upload/', `/upload/w_${width},q_auto,f_auto/`);
}

export default function ShopImage({
  imageUrl,
  style,
  contentFit = 'cover',
  showOriginalSize = false,
  priority = 'normal',
}: ShopImageProps) {
  if (!imageUrl) {
    return (
      <View style={[styles.shopImageContainer, style, styles.placeholderContainer]}>
        <Ionicons name="storefront-outline" size={32} color="#9CA3AF" />
      </View>
    );
  }

  const containerStyle = showOriginalSize || style
    ? [styles.shopImageContainerFlexible, style]
    : styles.shopImageContainer;

  const imageContentFit = showOriginalSize ? 'contain' : contentFit;
  // Use 800px width for shop hero images (fits most device widths at 1×–2× density)
  const optimizedUrl = optimizeCloudinaryUrl(imageUrl, 800);

  return (
    <View style={containerStyle}>
      <Image
        source={{ uri: optimizedUrl }}
        style={styles.shopImage}
        contentFit={imageContentFit}
        transition={300}
        priority={priority}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  shopImageContainer: {
    width: '100%',
    height: 120,
    borderRadius: 12,
    overflow: 'hidden',
    marginBottom: 16,
  },
  shopImageContainerFlexible: {
    width: '100%',
    height: '100%',
    borderRadius: 0,
    overflow: 'hidden',
    marginBottom: 0,
  },
  shopImage: {
    width: '100%',
    height: '100%',
  },
  placeholderContainer: {
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
