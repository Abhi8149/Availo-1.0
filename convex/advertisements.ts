import { query, mutation, action } from "./_generated/server";
import { v } from "convex/values";
import { api } from "./_generated/api";
import { Doc, Id } from "./_generated/dataModel";

export const createAdvertisement = mutation({
  args: {
    shopId: v.id("shops"),
    shopOwnerId: v.id("users"),
    message: v.string(),
    imageIds: v.optional(v.array(v.string())),
    videoIds: v.optional(v.array(v.string())),
    hasDiscount: v.optional(v.boolean()),
    discountPercentage: v.optional(v.number()),
    discountText: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const advertisementId = await ctx.db.insert("advertisements", {
      shopId: args.shopId,
      shopOwnerId: args.shopOwnerId,
      message: args.message,
      imageIds: args.imageIds,
      videoIds: args.videoIds,
      isActive: true,
      notificationsSent: 0,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      hasDiscount: args.hasDiscount,
      discountPercentage: args.discountPercentage,
      discountText: args.discountText,
    });

    return advertisementId;
  },
});

export const getAdvertisementsByShop = query({
  args: { shopId: v.id("shops") },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("advertisements")
      .withIndex("by_shop", (q) => q.eq("shopId", args.shopId))
      .order("desc")
      .collect();
  },
});

export const getActiveAdvertisementByShop = query({
  args: { shopId: v.id("shops") },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("advertisements")
      .withIndex("by_shop", (q) => q.eq("shopId", args.shopId))
      .filter((q) => q.eq(q.field("isActive"), true))
      .first();
  },
});

export const updateAdvertisement = mutation({
  args: {
    advertisementId: v.id("advertisements"),
    message: v.optional(v.string()),
    imageIds: v.optional(v.array(v.string())),
    videoIds: v.optional(v.array(v.string())),
    hasDiscount: v.optional(v.boolean()),
    discountPercentage: v.optional(v.number()),
    discountText: v.optional(v.string()),
    notificationsSent: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const updates: any = {
      updatedAt: Date.now(),
    };

    if (args.message !== undefined) updates.message = args.message;
    if (args.imageIds !== undefined) updates.imageIds = args.imageIds;
    if (args.videoIds !== undefined) updates.videoIds = args.videoIds;
    if (args.hasDiscount !== undefined) updates.hasDiscount = args.hasDiscount;
    if (args.discountPercentage !== undefined) updates.discountPercentage = args.discountPercentage;
    if (args.discountText !== undefined) updates.discountText = args.discountText;
    if (args.notificationsSent !== undefined) updates.notificationsSent = args.notificationsSent;

    await ctx.db.patch(args.advertisementId, updates);
  },
});

export const deleteAdvertisement = mutation({
  args: { advertisementId: v.id("advertisements") },
  handler: async (ctx, args) => {
    // First, delete all notifications related to this advertisement
    const relatedNotifications = await ctx.db
      .query("notifications")
      .withIndex("by_advertisement", (q) => q.eq("advertisementId", args.advertisementId))
      .collect();
    
    // Delete all related notifications in parallel
    await Promise.all(relatedNotifications.map(n => ctx.db.delete(n._id)));
    
    // Then delete the advertisement itself
    await ctx.db.delete(args.advertisementId);
    
    return { 
      success: true, 
      deletedNotifications: relatedNotifications.length 
    };
  },
});

export const sendNotificationsToNearbyUsers = mutation({
  args: {
    advertisementId: v.id("advertisements"),
    shopLat: v.number(),
    shopLng: v.number(),
    radiusKm: v.number(),
  },
  handler: async (ctx, args): Promise<{
    sent: number;
    skipped: number;
    total: number;
    nearbyUsersCount: number;
  }> => {
    // Get the advertisement
    const advertisement = await ctx.db.get(args.advertisementId);
    if (!advertisement) {
      throw new Error("Advertisement not found");
    }

    // Get nearby users within the specified radius (matching push notification logic)
    const nearbyUsers: {
      _id: Id<"users">;
      name: string;
      location: {
        address?: string | undefined;
        lat: number;
        lng: number;
        lastUpdated: number;
      } | undefined;
    }[] = await ctx.runQuery(api.users.getNearbyUsersForInApp, {
      shopLat: args.shopLat,
      shopLng: args.shopLng,
      radiusKm: args.radiusKm,
    });

    console.log(`📍 Found ${nearbyUsers.length} nearby users within ${args.radiusKm}km radius for in-app notifications`);

    // Insert all notifications for nearby users in parallel
    await Promise.all(
      nearbyUsers.map(user =>
        ctx.db.insert("notifications", {
          advertisementId: args.advertisementId,
          recipientUserId: user._id,
          shopId: advertisement.shopId,
          message: advertisement.message,
          isRead: false,
          sentAt: Date.now(),
        })
      )
    );
    const notificationCount = nearbyUsers.length;

    // Update advertisement with notification count
    await ctx.db.patch(args.advertisementId, {
      notificationsSent: notificationCount,
      updatedAt: Date.now(),
    });

    console.log(`✅ Created ${notificationCount} in-app notifications for nearby users`);

    return {
      sent: notificationCount,
      skipped: 0,
      total: notificationCount,
      nearbyUsersCount: nearbyUsers.length
    };
  },
});

export const getNotificationsByUser = query({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    // Get all notifications where user is direct recipient
    // This will include all advertisements sent to customers (including shopkeepers in customer mode)
    const notifications = await ctx.db
      .query("notifications")
      .withIndex("by_recipient", (q) => q.eq("recipientUserId", args.userId))
      .collect();

    // Sort by sent time (newest first)
    notifications.sort((a, b) => b.sentAt - a.sentAt);

    // Fetch related data for each notification
    return Promise.all(
      notifications.map(async (notification) => {
        const advertisement = await ctx.db.get(notification.advertisementId);
        if (!advertisement) return { ...notification, advertisement: null };

        const shop = notification.shopId ? await ctx.db.get(notification.shopId) : null;
        
        return {
          ...notification,
          advertisement: {
            ...advertisement,
            shop,
          },
        };
      })
    );
  },
});

export const markNotificationAsRead = mutation({
  args: { notificationId: v.id("notifications") },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.notificationId, {
      isRead: true,
    });
  },
});
//function to check which one is sbubsribed and which one is not
// Add this new action to your advertisements.ts file
export const checkPlayerSubscription = action({
  args: {
    playerId: v.string(),
  },
  handler: async (ctx, args): Promise<{
    isSubscribed: boolean;
    isValid: boolean;
    notificationTypes: number;
    error?: string;
  }> => {
    try {
      // Use correct environment variable names
      const oneSignalAppId = process.env.ONESIGNAL_APP_ID;
      const oneSignalRestApiKey = process.env.ONESIGNAL_REST_API_KEY;

      if (!oneSignalAppId || !oneSignalRestApiKey) {
        throw new Error("OneSignal credentials not configured");
      }
      console.log(`🔍 Checking subscription for player: ${args.playerId}`);
      const app_id=oneSignalAppId
      // Check player subscription status using OneSignal API
      const alias_id=args.playerId
      const response = await fetch(`https://api.onesignal.com/apps/${app_id}/users/by/onesignal_id/${alias_id}`, {
        method: "GET",
        headers: {
          "Authorization": `Key ${oneSignalRestApiKey}`,
        },
      });
       
      if (!response.ok) {
        console.error(`❌ OneSignal API error for player ${args.playerId}: ${response.status}`);
       const playerData = await response.json();
      console.log(`📱 Player data for ${args.playerId}:`, JSON.stringify(playerData, null, 2));
        return {
          isSubscribed: false,
          isValid: false,
          notificationTypes: 0,
          error: `API error: ${response.status}`,
        };
      }

      const playerData = await response.json();
      console.log(`📱 Player data for ${args.playerId}:`, JSON.stringify(playerData, null, 2));

      // Check if player is subscribed and valid
      /*
      {
  "properties": {
    "language": "en",
    "timezone_id": "Asia/Kolkata",
    "country": "IN",
    "first_active": 1757094919,
    "last_active": 1757096329,
    "ip": "2401:4900:a184:e56e:4bb:28ff:fe64:df36"
  },
  "identity": {
    "onesignal_id": "130c2f67-3b55-4582-b867-02176fe763eb"
  },
  "subscriptions": [
    {
      "id": "5d6fff55-468c-4e6f-bfa3-5df8dd06fbc4",
      "app_id": "3de46348-ec6d-4e68-8a4c-81536e45c73c",
      "type": "AndroidPush",
      "token": "fH5mDx16TF2_jzjS4XCGFM:APA91bG5sGAdUctOTdbBLHc4-P5tN5enGg1l1dwnOrDC8ucQg20_E_GPAHYsnrkSPHfLvGx_nkXkqJSXlS55Z6WB1UtLPV-28vyuGnDpv-aA5oVZbFv78eY",
      "enabled": true,
      "notification_types": 1,
      "session_time": 10,
      "session_count": 4,
      "sdk": "050135",
      "device_model": "CPH2467",
      "device_os": "15",
      "rooted": false,
      "test_type": 0,
      "app_version": "1",
      "net_type": 1,
      "carrier": "airtel",
      "web_auth": "",
      "web_p256": ""
    }
  ]
}
      */ 
     console.log('Notification status:',playerData.subscriptions[0].enabled)
     console.log('Notification_type status:',playerData.subscriptions[0].notification_types)
      const isValid = playerData.subscriptions[0].enabled;
      const notificationTypes = playerData.subscriptions[0].notification_types;
      const isSubscribed = isValid && notificationTypes > 0;

      // console.log(`✅ Player ${args.playerId}: valid=${isValid}, notificationTypes=${notificationTypes}, subscribed=${isSubscribed}`);

      return {
        isSubscribed,
        isValid,
        notificationTypes,
      };

    } catch (error) {
      console.error(`❌ Error checking player subscription ${args.playerId}:`, error);
      return {
        isSubscribed: false,
        isValid: false,
        notificationTypes: 0,
        error: error instanceof Error ? error.message : "Unknown error",
      };
    }
  },
});
// Utility function to clean up notifications for shopkeepers viewing their own ads
export const cleanupShopkeeperSelfNotifications = mutation({
  args: {},
  handler: async (ctx, args) => {
    // Fetch at most 500 notifications at a time to avoid memory issues
    const allNotifications = await ctx.db.query("notifications").take(500);

    // Fetch all referenced advertisements in parallel (deduplicated)
    const adIds = [...new Set(allNotifications.map(n => n.advertisementId))];
    const ads = await Promise.all(adIds.map(id => ctx.db.get(id)));
    const adMap = new Map(ads.filter(Boolean).map(ad => [ad!._id, ad!]));

    // Identify notifications to delete
    const toDelete = allNotifications.filter(notification => {
      const advertisement = adMap.get(notification.advertisementId);
      return advertisement && advertisement.shopOwnerId === notification.recipientUserId;
    });

    // Delete in parallel
    await Promise.all(toDelete.map(n => ctx.db.delete(n._id)));

    return { deletedCount: toDelete.length };
  },
});

// Utility function to clean up duplicate notifications
export const cleanupDuplicateNotifications = mutation({
  args: {},
  handler: async (ctx, args) => {
    // Limit scan to 500 records per invocation
    const allNotifications = await ctx.db.query("notifications").take(500);

    // Group by advertisementId + recipientUserId combination
    const notificationGroups = new Map<string, any[]>();

    for (const notification of allNotifications) {
      const key = `${notification.advertisementId}_${notification.recipientUserId}`;
      if (!notificationGroups.has(key)) {
        notificationGroups.set(key, []);
      }
      notificationGroups.get(key)!.push(notification);
    }

    // Collect all IDs to delete across all duplicate groups
    const toDeleteIds: any[] = [];
    for (const [_key, notifications] of notificationGroups) {
      if (notifications.length > 1) {
        notifications.sort((a, b) => a.sentAt - b.sentAt);
        toDeleteIds.push(...notifications.slice(1).map(n => n._id));
      }
    }

    // Delete all duplicates in parallel
    await Promise.all(toDeleteIds.map(id => ctx.db.delete(id)));

    return { deletedCount: toDeleteIds.length };
  },
});

// Utility function to fix shopkeeper self-notifications for existing advertisements
export const fixShopkeeperSelfNotifications = mutation({
  args: {},
  handler: async (ctx) => {
    // Process at most 100 advertisements per call to avoid timeout
    const advertisements = await ctx.db.query("advertisements").take(100);

    // Batch-fetch all shopkeepers in parallel
    const ownerIds = [...new Set(advertisements.map(ad => ad.shopOwnerId))];
    const shopkeepers = await Promise.all(ownerIds.map(id => ctx.db.get(id)));
    const shopkeeperMap = new Map(shopkeepers.filter(Boolean).map(s => [s!._id, s!]));

    let notificationsCreated = 0;

    for (const advertisement of advertisements) {
      const shopkeeper = shopkeeperMap.get(advertisement.shopOwnerId);
      if (!shopkeeper || shopkeeper.role !== "customer") continue;

      const existingNotification = await ctx.db
        .query("notifications")
        .withIndex("by_advertisement_recipient", (q) =>
          q.eq("advertisementId", advertisement._id).eq("recipientUserId", shopkeeper._id)
        )
        .first();

      if (!existingNotification) {
        await ctx.db.insert("notifications", {
          advertisementId: advertisement._id,
          recipientUserId: shopkeeper._id,
          shopId: advertisement.shopId,
          message: "New advertisement from your shop",
          isRead: false,
          sentAt: Date.now(),
        });
        notificationsCreated++;
      }
    }

    return { notificationsCreated };
  },
});

// DISABLED: ensureAllUsersHaveAllNotifications was O(ads × users) = potentially millions
// of DB calls in a single function. Notifications are now created per-user at send time
// via sendNotificationsToNearbyUsers. Do not re-enable this function.
export const ensureAllUsersHaveAllNotifications = mutation({
  args: {},
  handler: async (_ctx) => {
    return { notificationsCreated: 0, disabled: true };
  },
});

// Send push notifications to nearby users when advertisement is created
// Update your sendPushNotificationToNearbyUsers action
export const sendPushNotificationToNearbyUsers = action({
  args: {
    advertisementId: v.id("advertisements"),
    shopId: v.id("shops"),
    shopLat: v.number(),
    shopLng: v.number(),
    radiusKm: v.number(),
  },
  handler: async (ctx, args): Promise<{
    success: boolean;
    sentCount: number;
    message?: string;
    oneSignalId?: string;
    nearbyUsersCount?: number;
    enabledUsersCount?: number;
    subscribedUsersCount?: number;
    error?: string;
  }> => {
    try {
      // Get the advertisement details
      const advertisement = await ctx.runQuery(api.advertisements.getAdvertisementById, {
        advertisementId: args.advertisementId,
      });

      if (!advertisement) {
        throw new Error("Advertisement not found");
      }

      // Get the shop details
      const shop = await ctx.runQuery(api.shops.getShop, {
        shopId: args.shopId,
      });

      if (!shop) {
        throw new Error("Shop not found");
      }

      // Get nearby users within the radius
      const nearbyUsers = await ctx.runQuery(api.users.getNearbyUsers, {
        shopLat: args.shopLat,
        shopLng: args.shopLng,
        radiusKm: args.radiusKm,
      });

      console.log(`📍 Found ${nearbyUsers.length} nearby users`);

      if (nearbyUsers.length === 0) {
        return {
          success: true,
          sentCount: 0,
          message: "No nearby users found",
        };
      }

      // Extract player IDs from nearby users who have notifications enabled
      const potentialPlayerIds: string[] = nearbyUsers
        .filter((user: any) => {
          const hasPlayerId = user.oneSignalPlayerId && user.oneSignalPlayerId.trim() !== '';
          const hasNotificationsEnabled = user.pushNotificationsEnabled !== false;
          console.log(`👤 User ${user.name}: playerId=${user.oneSignalPlayerId}, enabled=${hasNotificationsEnabled}`);
          return hasPlayerId && hasNotificationsEnabled;
        })
        .map((user: any) => user.oneSignalPlayerId);

      console.log(`🔔 Found ${potentialPlayerIds.length} users with player IDs:`, potentialPlayerIds);

      if (potentialPlayerIds.length === 0) {
        return {
          success: true,
          sentCount: 0,
          message: "No nearby users with push notifications enabled",
          nearbyUsersCount: nearbyUsers.length,
          enabledUsersCount: 0,
        };
      }

      // Check subscription status for all player IDs in parallel
      const subscriptionResults = await Promise.all(
        potentialPlayerIds.map(playerId =>
          ctx.runAction(api.advertisements.checkPlayerSubscription, { playerId })
            .then(result => ({ playerId, ...result }))
        )
      );
      const subscribedPlayerIds = subscriptionResults
        .filter(r => r.isSubscribed)
        .map(r => r.playerId);

      console.log(`📱 Found ${subscribedPlayerIds.length} actually subscribed users out of ${potentialPlayerIds.length}`);

      if (subscribedPlayerIds.length === 0) {
        return {
          success: false,
          error: "No users are actually subscribed to notifications. All player IDs are invalid or unsubscribed.",
          sentCount: 0,
          nearbyUsersCount: nearbyUsers.length,
          enabledUsersCount: potentialPlayerIds.length,
          subscribedUsersCount: 0,
        };
      }

      // Use correct environment variable names
      const oneSignalAppId = process.env.ONESIGNAL_APP_ID;
      const oneSignalRestApiKey = process.env.ONESIGNAL_REST_API_KEY;

      console.log('🔑 OneSignal App ID:', oneSignalAppId);
      console.log('🔑 OneSignal REST API Key exists:', !!oneSignalRestApiKey);

      if (!oneSignalAppId || !oneSignalRestApiKey) {
        throw new Error("OneSignal credentials not configured");
      }

      // Prepare notification data
      const title: string = `🛍️ Special Offer at ${shop.name}!`;
      const message: string = advertisement.message.length > 100 
        ? advertisement.message.substring(0, 100) + "..." 
        : advertisement.message;
      
      const additionalData = {
        type: "advertisement",
        advertisementId: advertisement._id,
        shopId: shop._id,
        shopName: shop.name,
        hasDiscount: advertisement.hasDiscount,
        discountPercentage: advertisement.discountPercentage,
        discountText: advertisement.discountText,

      }
      // Get the first image URL if advertisement has images (already Cloudinary URL)
      let imageUrl = null;
      if (advertisement.imageIds && advertisement.imageIds.length > 0) {
        imageUrl = advertisement.imageIds[0]; // Direct Cloudinary URL
        console.log('🖼️ Advertisement image URL:', imageUrl);
      }

      // Base notification payload
      const notificationPayload: any = {
        app_id: oneSignalAppId,
        target_channel: "push",
        include_aliases: {
          "onesignal_id": subscribedPlayerIds
        },
        headings: { en: title },
        contents: { en: message },
        data: additionalData,
        android_accent_color: "FF9C27B0",
        small_icon: "ic_notification",
        large_icon: imageUrl || "ic_launcher",
        priority: 10,
        ttl: 259200,
        // android_channel_id: "goshop_advertisements",
        // android_group: "goshop_offers",
        // Add click action to open advertisement in app (temporarily disabled to prevent hanging)
        // url: `goshop://advertisement/${advertisement._id}`,
        // web_url: `https://goshop.app/advertisement/${advertisement._id}`,
      };

      // Add rich media if image is available
      if (imageUrl) {
        notificationPayload.big_picture = imageUrl;
        notificationPayload.ios_attachments = {
          "image": imageUrl
        };
        notificationPayload.android_large_icon = imageUrl;
        notificationPayload.chrome_web_image = imageUrl;
        
        // Enhanced message with image indicator
        notificationPayload.contents.en = `📷 ${message}`;
      }

      // Add action buttons
      notificationPayload.buttons = [
        {
          id: "view_offer",
          text: "View Offer",
          icon: "ic_menu_view"
        },
        {
          id: "get_directions", 
          text: "Get Directions",
          icon: "ic_menu_directions"
        }
      ];

      // Add discount badge if applicable
      if (advertisement.hasDiscount && advertisement.discountPercentage) {
        notificationPayload.android_led_color = "FFFF0000";
        notificationPayload.android_sound = "notification_sound";
        notificationPayload.contents.en = `💰 ${advertisement.discountPercentage}% OFF! ${message}`;
      }

      console.log('📤 Sending OneSignal notification payload:', JSON.stringify(notificationPayload, null, 2));

      // Send push notification using OneSignal REST API
      //curl --request POST \
  /*
  --url 'https://api.onesignal.com/notifications?c=push' \
  --header 'Authorization: Key os_v2_app_hxsggshmnvhgrcsmqfjw4rohhsgvdry6avsusl4cr33zrac6wlucwielndg44z3oybxkkv5e3c3ijbdkht2zqbauvjx2p6u4cmxxkxq' \
  --header 'Content-Type: application/json' \
  --data '{
  "app_id": "3de46348-ec6d-4e68-8a4c-81536e45c73c",
  "target_channel": "push",
  "huawei_category": "MARKETING",
  "huawei_msg_type": "message",
  "priority": 10,
  "ios_interruption_level": "active",
  "ios_badgeType": "None",
  "ttl": 259200,
  "contents": {
    "en": "en"
  },
  "include_aliases": {
    "onesignal_id": [
      "130c2f67-3b55-4582-b867-02176fe763eb"
    ]
  },
  "headings": {
    "en": "Enjoy using my app"
  },
  "name": "Install my app shop status"
}'*/
      const response: Response = await fetch("https://api.onesignal.com/notifications?c=push", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `key ${oneSignalRestApiKey}`,
        },
        body: JSON.stringify(notificationPayload),
      });

      console.log('📨 OneSignal Response Status:', response.status);
      console.log('📨 OneSignal Response OK:', response.ok);

      // Get the actual response data
      const result: any = await response.json();
      console.log('📨 OneSignal Response Body:', JSON.stringify(result, null, 2));

      if (!response.ok) {
        console.error('❌ OneSignal API Error:', result);
        throw new Error(`OneSignal API error (${response.status}): ${result.errors?.[0] || "Unknown error"}`);
      }

      // Check for errors in the response body
      if (result.errors && result.errors.length > 0) {
        console.error('❌ OneSignal returned errors:', result.errors);
        throw new Error(`OneSignal errors: ${result.errors.join(', ')}`);
      }

      console.log(`✅ OneSignal Success! Recipients: ${result.recipients}, Notification ID: ${result.id}`);

      // Update the advertisement with notification count
      await ctx.runMutation(api.advertisements.updateAdvertisement, {
        advertisementId: args.advertisementId,
        notificationsSent: (advertisement.notificationsSent || 0) + (result.recipients || 0),
      });

      return {
        success: true,
        sentCount: result.recipients || 0,
        oneSignalId: result.id,
        nearbyUsersCount: nearbyUsers.length,
        enabledUsersCount: potentialPlayerIds.length,
        subscribedUsersCount: subscribedPlayerIds.length,
      };

    } catch (error: unknown) {
      console.error("❌ Error sending push notification:", error);
      return {
        success: false,
        error: error instanceof Error ? error.message : "Unknown error occurred",
        sentCount: 0,
      };
    }
  },
});

// Get advertisement by ID
export const getAdvertisementById = query({
  args: { advertisementId: v.id("advertisements") },
  handler: async (ctx, args) => {
    return await ctx.db.get(args.advertisementId);
  },
});

export const getAllAdvertisements= query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db.query("advertisements").order("desc").take(200);
  },
});