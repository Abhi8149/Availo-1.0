
import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import { hashPassword, verifyPassword, isPasswordHashed } from "./passwordUtils";

export const updateUserProfile = mutation({
  args: {
    userId: v.id("users"),
    name: v.optional(v.string()),
    email: v.optional(v.string()),
    phone: v.optional(v.string()),
    photoUri: v.optional(v.string()),
    password: v.optional(v.string()),
    location: v.optional(v.object({
      lat: v.number(),
      lng: v.number(),
      address: v.optional(v.string()),
    })),
    oneSignalPlayerId: v.optional(v.string()),
    pushNotificationsEnabled: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const updates: any = {};
    if (args.name !== undefined) updates.name = args.name;
    if (args.email !== undefined) updates.email = args.email;
    if (args.phone !== undefined) updates.phone = args.phone;
    if (args.photoUri !== undefined) updates.photoUri = args.photoUri;
    
    // Hash password if provided and not already hashed
    if (args.password !== undefined) {
      if (isPasswordHashed(args.password)) {
        updates.password = args.password; // Already hashed
      } else {
        updates.password = hashPassword(args.password); // Hash plain text (synchronous)
      }
    }
    
    if (args.location !== undefined) {
      updates.location = {
        ...args.location,
        lastUpdated: Date.now(),
      };
    }
    if (args.oneSignalPlayerId !== undefined) updates.oneSignalPlayerId = args.oneSignalPlayerId;
    if (args.pushNotificationsEnabled !== undefined) updates.pushNotificationsEnabled = args.pushNotificationsEnabled;
    await ctx.db.patch(args.userId, updates);
  },
});

export const createUser = mutation({
  args: {
    name: v.string(),
    email: v.string(),
    password: v.string(),
    role: v.union(v.literal("shopkeeper"), v.literal("customer")),
  },
  handler: async (ctx, args) => {
    // Check if user already exists
    const existingUser = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", args.email))
      .unique();

    if (existingUser) {
      throw new Error("User with this email already exists");
    }

    // Hash the password before storing (synchronous)
    const hashedPassword = hashPassword(args.password);

    const userId = await ctx.db.insert("users", {
      name: args.name,
      email: args.email,
      password: hashedPassword, // Store hashed password
      role: args.role,
      createdAt: Date.now(),
    });

    return userId;
  },
});

export const getUserByClerkId = mutation({
  args: { clerkUserId: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("users")
      .filter((q) => q.eq(q.field("clerkUserId"), args.clerkUserId))
      .unique();
  },
});

export const getUserByEmail = mutation({
  args: { email: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", args.email))
      .unique();
  },
});

export const authenticateUser = mutation({
  args: { 
    email: v.string(),
    password: v.string()
  },
  handler: async (ctx, args) => {
    // Find user by email
    const user = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", args.email))
      .unique();

    if (!user) {
      throw new Error("Invalid email or password");
    }

    // Check if user has a password set
    if (!user.password) {
      throw new Error("This account was created before password authentication was implemented. Please use the forgot password feature to set up a password.");
    }

    // Verify password using bcrypt (synchronous)
    const isPasswordValid = verifyPassword(args.password, user.password);
    
    if (!isPasswordValid) {
      throw new Error("Invalid email or password");
    }

    // Return user without password for security
    const { password, ...userWithoutPassword } = user;
    return userWithoutPassword;
  },
});

export const getUser = query({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    return await ctx.db.get(args.userId);
  },
});

export const deleteUserAccount = mutation({
  args: {
    userId: v.id("users"),
    password: v.string()
  },
  handler: async (ctx, args) => {
    const user = await ctx.db.get(args.userId);
    if (!user) throw new Error("User not found");
    if (!user.password) throw new Error("Password not set for this account");

    const isPasswordValid = verifyPassword(args.password, user.password);
    if (!isPasswordValid) throw new Error("Incorrect password");

    // 1. Fetch shops in parallel with user's own notifications
    const [userShops, userNotifications, userCodes, userResetCodes] = await Promise.all([
      ctx.db.query("shops").withIndex("by_owner", (q) => q.eq("ownerUid", args.userId)).collect(),
      ctx.db.query("notifications").withIndex("by_recipient", (q) => q.eq("recipientUserId", args.userId)).collect(),
      ctx.db.query("verificationCodes").withIndex("by_userId", (q) => q.eq("userId", args.userId.toString())).collect(),
      ctx.db.query("passwordResetCodes").filter((q) => q.eq(q.field("email"), user.email)).collect(),
    ]);

    // 2. For each shop: fetch items, ads (and their notifications) in parallel
    const shopDataList = await Promise.all(
      userShops.map(async shop => {
        const [items, ads, shopNotifications] = await Promise.all([
          ctx.db.query("items").withIndex("by_shop", (q) => q.eq("shopId", shop._id)).collect(),
          ctx.db.query("advertisements").withIndex("by_shop", (q) => q.eq("shopId", shop._id)).collect(),
          ctx.db.query("notifications").withIndex("by_shop", (q) => q.eq("shopId", shop._id)).collect(),
        ]);
        return { shop, items, ads, shopNotifications };
      })
    );

    // 3. Fetch all ad-related notifications in parallel
    const allAdIds = shopDataList.flatMap(d => d.ads.map(ad => ad._id));
    const adNotificationArrays = await Promise.all(
      allAdIds.map(adId =>
        ctx.db.query("notifications").withIndex("by_advertisement", (q) => q.eq("advertisementId", adId)).collect()
      )
    );

    // 4. Collect every document ID that must be deleted
    const allIdsToDelete: any[] = [
      ...userNotifications.map(n => n._id),
      ...userCodes.map(c => c._id),
      ...userResetCodes.map(r => r._id),
      ...shopDataList.flatMap(d => [
        ...d.items.map(i => i._id),
        ...d.ads.map(a => a._id),
        ...d.shopNotifications.map(n => n._id),
      ]),
      ...adNotificationArrays.flat().map(n => n._id),
    ];

    // 5. Delete everything in parallel, then delete shops, then delete user
    await Promise.all(allIdsToDelete.map(id => ctx.db.delete(id)));
    await Promise.all(userShops.map(shop => ctx.db.delete(shop._id)));
    await ctx.db.delete(args.userId);

    return { success: true, message: "Account and all related data deleted successfully" };
  },
});

// Location and OneSignal related functions
export const updateUserLocation = mutation({
  args: {
    userId: v.id("users"),
    lat: v.number(),
    lng: v.number(),
    address: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.userId, {
      location: {
        lat: args.lat,
        lng: args.lng,
        address: args.address,
        lastUpdated: Date.now(),
      },
    });
  },
});

export const updateOneSignalPlayerId = mutation({
  args: {
    userId: v.id("users"),
    playerId: v.string(),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.userId, {
      oneSignalPlayerId: args.playerId,
      pushNotificationsEnabled: true,
    });
  },
});

export const getNearbyUsers = query({
  args: {
    shopLat: v.number(),
    shopLng: v.number(),
    radiusKm: v.number(),
  },
  handler: async (ctx, args) => {
    // Load users who have location + push notifications enabled (capped at 5000)
    const allUsers = await ctx.db
      .query("users")
      .filter((q) =>
        q.and(
          q.neq(q.field("location"), undefined),
          q.neq(q.field("oneSignalPlayerId"), undefined),
          q.eq(q.field("pushNotificationsEnabled"), true)
        )
      )
      .take(5000);

    const nearbyUsers = allUsers.filter(user => {
      if (!user.location) return false;
      const distance = calculateDistance(
        args.shopLat,
        args.shopLng,
        user.location.lat,
        user.location.lng
      );
      return distance <= args.radiusKm;
    });

    return nearbyUsers.map(user => ({
      _id: user._id,
      name: user.name,
      oneSignalPlayerId: user.oneSignalPlayerId,
      location: user.location,
    }));
  },
});

export const getNearbyUsersForInApp = query({
  args: {
    shopLat: v.number(),
    shopLng: v.number(),
    radiusKm: v.number(),
  },
  handler: async (ctx, args) => {
    // Load users who have location (capped at 5000 to prevent timeout)
    const allUsers = await ctx.db
      .query("users")
      .filter((q) => q.neq(q.field("location"), undefined))
      .take(5000);

    const nearbyUsers = allUsers.filter(user => {
      if (!user.location) return false;
      const distance = calculateDistance(
        args.shopLat,
        args.shopLng,
        user.location.lat,
        user.location.lng
      );
      return distance <= args.radiusKm;
    });

    return nearbyUsers.map(user => ({
      _id: user._id,
      name: user.name,
      location: user.location,
    }));
  },
});
// Helper function to calculate distance between two points using Haversine formula
function calculateDistance(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371; // Earth's radius in kilometers
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a = 
    Math.sin(dLat/2) * Math.sin(dLat/2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * 
    Math.sin(dLng/2) * Math.sin(dLng/2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  const distance = R * c;
  console.log("Distance calculated by calculateDistance is",distance);
  return distance;
}

// Google OAuth - Check if user exists (doesn't create user)
export const checkGoogleOAuthUser = mutation({
  args: {
    clerkUserId: v.string(),
    email: v.string(),
  },
  handler: async (ctx, args) => {
    // Check if user exists by Clerk ID
    const existingUserByClerkId = await ctx.db
      .query("users")
      .filter((q) => q.eq(q.field("clerkUserId"), args.clerkUserId))
      .unique();

    if (existingUserByClerkId) {
      return { 
        exists: true, 
        userId: existingUserByClerkId._id, 
        user: existingUserByClerkId 
      };
    }

    // Check if user exists by email (migration case)
    const existingUserByEmail = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", args.email))
      .unique();

    if (existingUserByEmail) {
      // Link Clerk ID to existing email user
      await ctx.db.patch(existingUserByEmail._id, {
        clerkUserId: args.clerkUserId,
      });
      return { 
        exists: true, 
        userId: existingUserByEmail._id, 
        user: existingUserByEmail 
      };
    }

    // User doesn't exist
    return { exists: false };
  },
});

// Google OAuth - Create new user with role
export const createGoogleOAuthUser = mutation({
  args: {
    clerkUserId: v.string(),
    email: v.string(),
    name: v.string(),
    photoUrl: v.optional(v.string()),
    role: v.union(v.literal("customer"), v.literal("shopkeeper")),
  },
  handler: async (ctx, args) => {
    // Double-check user doesn't exist
    const existingUser = await ctx.db
      .query("users")
      .filter((q) => q.eq(q.field("clerkUserId"), args.clerkUserId))
      .unique();

    if (existingUser) {
      throw new Error("User already exists");
    }

    // Create new user with selected role
    const userId = await ctx.db.insert("users", {
      clerkUserId: args.clerkUserId,
      name: args.name,
      email: args.email,
      role: args.role,
      photoUri: args.photoUrl,
      createdAt: Date.now(),
      // No password for OAuth users
    });

    return userId;
  },
});

