import React from 'react';
import { View, StyleSheet, ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';

interface ItemImageProps {
  imageUrl: string; // Receives Cloudinary URL directly
  style?: ViewStyle;
  contentFit?: 'contain' | 'cover' | 'fill' | 'scale-down';
  showOriginalSize?: boolean;
  priority?: 'low' | 'normal' | 'high';
}

// Inject Cloudinary auto-optimizations (quality + format + width) if not already present.
// Only modifies Cloudinary URLs — all other URLs are returned unchanged.
function optimizeCloudinaryUrl(url: string, width: number): string {
  if (!url || !url.includes('res.cloudinary.com')) return url;
  if (url.includes('/upload/w_') || url.includes('/upload/q_')) return url;
  return url.replace('/upload/', `/upload/w_${width},q_auto,f_auto/`);
}

export default function ItemImage({
  imageUrl,
  style,
  contentFit = 'cover',
  showOriginalSize = false,
  priority = 'normal',
}: ItemImageProps) {
  if (!imageUrl) {
    return (
      <View style={[styles.itemImageContainer, style, styles.placeholderImage]}>
        <Ionicons name="image-outline" size={24} color="#9CA3AF" />
      </View>
    );
  }

  const containerStyle = showOriginalSize || style
    ? [styles.itemImageContainerFlexible, style]
    : styles.itemImageContainer;

  const imageContentFit = showOriginalSize ? 'contain' : contentFit;
  // 300px covers thumbnails at all densities (50–80px display size × up to 3× DPI)
  const optimizedUrl = optimizeCloudinaryUrl(imageUrl, 300);

  return (
    <View style={containerStyle}>
      <Image
        source={{ uri: optimizedUrl }}
        style={styles.itemImage}
        contentFit={imageContentFit}
        transition={300}
        priority={priority}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  itemImageContainer: {
    width: '100%',
    height: 50,
    borderRadius: 12,
    overflow: 'hidden',
  },
  itemImageContainerFlexible: {
    width: '100%',
    height: '100%',
    borderRadius: 0,
    overflow: 'hidden',
  },
  itemImage: {
    width: '100%',
    height: '100%',
  },
  placeholderImage: {
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
