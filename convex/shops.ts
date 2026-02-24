import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import { paginationOptsValidator } from "convex/server";

export const createShop = mutation({
  args: {
    ownerUid: v.id("users"),
    name: v.string(),
    category: v.string(),
    location: v.object({
      lat: v.number(),
      lng: v.number(),
      address: v.optional(v.string()),
    }),
    isOpen: v.boolean(),
    mobileNumber:v.string(),
    shopImageId: v.optional(v.string()), // Keep for backward compatibility
    shopImageIds: v.optional(v.array(v.string())), // Multiple images
    estimatedTime: v.optional(v.object({
      hours: v.number(),
      minutes: v.number(),
      action: v.union(v.literal("opening"), v.literal("closing")),
    })),
    businessHours:v.object({
      openTime: v.string(), // Format: "09:00"
      closeTime: v.string(), // Format: "18:00"
    }),
    hasDelivery: v.optional(v.boolean()),
    deliveryRange: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const shopId = await ctx.db.insert("shops", {
      ownerUid: args.ownerUid,
      name: args.name,
      category: args.category,
      location: args.location,
      isOpen: args.isOpen,
      mobileNumber: args.mobileNumber,
      shopImageId: args.shopImageId,
      shopImageIds: args.shopImageIds,
      estimatedTime: args.estimatedTime,
      businessHours: args.businessHours,
      hasDelivery: args.hasDelivery,
      deliveryRange: args.deliveryRange,
      lastUpdated: Date.now(),
      createdAt: Date.now(),
    });

    return shopId;
  },
});

export const getShopsByOwner = query({
  args: { ownerUid: v.id("users") },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("shops")
      .withIndex("by_owner", (q) => q.eq("ownerUid", args.ownerUid))
      .collect();
  },
});

// Get shop by ID
export const getShopById = query({
  args: { shopId: v.id("shops") },
  handler: async (ctx, args) => {
    return await ctx.db.get(args.shopId);
  },
});

export const updateShopStatus = mutation({
  args: {
    shopId: v.id("shops"),
    isOpen: v.boolean(),
    estimatedTime: v.optional(v.object({
      hours: v.number(),
      minutes: v.number(),
      action: v.union(v.literal("opening"), v.literal("closing")),
    })),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.shopId, {
      isOpen: args.isOpen,
      estimatedTime: args.estimatedTime,
      lastUpdated: Date.now(),
    });
  },
});

export const updateShop = mutation({
  args: {
    shopId: v.id("shops"),
    name: v.optional(v.string()),
    category: v.optional(v.string()),
    location: v.optional(v.object({
      lat: v.number(),
      lng: v.number(),
      address: v.optional(v.string()),
    })),
    mobileNumber: v.optional(v.string()),
    shopImageId: v.optional(v.string()), // Keep for backward compatibility
    shopImageIds: v.optional(v.array(v.string())), // Multiple images
    businessHours: v.optional(v.object({
      openTime: v.string(), // Format: "09:00"
      closeTime: v.string(), // Format: "18:00"
    })),
    hasDelivery: v.optional(v.boolean()),
    deliveryRange: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const updates: any = {
      lastUpdated: Date.now(),
    };

    if (args.name !== undefined) updates.name = args.name;
    if (args.category !== undefined) updates.category = args.category;
    if (args.location !== undefined) updates.location = args.location;
    if (args.mobileNumber !== undefined) updates.mobileNumber = args.mobileNumber;
    if (args.shopImageId !== undefined) updates.shopImageId = args.shopImageId;
    if (args.shopImageIds !== undefined) updates.shopImageIds = args.shopImageIds;
    if (args.businessHours !== undefined) updates.businessHours = args.businessHours;
    if (args.hasDelivery !== undefined) updates.hasDelivery = args.hasDelivery;
    if (args.deliveryRange !== undefined) updates.deliveryRange = args.deliveryRange;

    await ctx.db.patch(args.shopId, updates);
  },
});

export const getAllShops = query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db.query("shops").order("desc").take(500);
  },
});

export const getShopsByCategory = query({
  args: { category: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("shops")
      .withIndex("by_category", (q) => q.eq("category", args.category))
      .collect();
  },
});

export const getOpenShops = query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db
      .query("shops")
      .withIndex("by_status", (q) => q.eq("isOpen", true))
      .take(500);
  },
});

export const searchShops = query({
  args: {
    searchTerm: v.optional(v.string()),
    category: v.optional(v.string()),
    isOpen: v.optional(v.boolean()),
    paginationOpts: v.optional(paginationOptsValidator),
  },
  handler: async (ctx, args) => {
    let shops: any[];

    // Use the most specific index available to minimise rows scanned
    if (args.category && args.isOpen !== undefined) {
      shops = await ctx.db
        .query("shops")
        .withIndex("by_category_status", (q) =>
          q.eq("category", args.category!).eq("isOpen", args.isOpen!)
        )
        .take(500);
    } else if (args.category) {
      shops = await ctx.db
        .query("shops")
        .withIndex("by_category", (q) => q.eq("category", args.category!))
        .take(500);
    } else if (args.isOpen !== undefined) {
      shops = await ctx.db
        .query("shops")
        .withIndex("by_status", (q) => q.eq("isOpen", args.isOpen!))
        .take(500);
    } else {
      shops = await ctx.db.query("shops").order("desc").take(500);
    }

    // Apply search term filter in-memory (after index narrows the set)
    if (args.searchTerm && args.searchTerm.trim().length > 0) {
      const searchLower = args.searchTerm.toLowerCase().trim();
      shops = shops.filter(shop =>
        shop.name.toLowerCase().includes(searchLower) ||
        shop.category.toLowerCase().includes(searchLower) ||
        (shop.location.address && shop.location.address.toLowerCase().includes(searchLower))
      );
    }

    return shops;
  },
});

export const clearExpiredEstimatedTimes = mutation({
  args: {},
  handler: async (ctx) => {
    // Only load shops that have an estimatedTime to avoid scanning the full table
    const shops = await ctx.db
      .query("shops")
      .filter((q) => q.neq(q.field("estimatedTime"), undefined))
      .take(200);

    const now = Date.now();

    const expired = shops.filter(shop => {
      if (!shop.estimatedTime) return false;
      const { hours, minutes } = shop.estimatedTime;
      const estimatedTimeInMs = (hours * 60 + minutes) * 60 * 1000;
      return now - shop.lastUpdated >= estimatedTimeInMs;
    });

    // Patch all expired shops in parallel
    await Promise.all(
      expired.map(shop => ctx.db.patch(shop._id, { estimatedTime: undefined }))
    );
  },
});

export const deleteShop = mutation({
  args: { shopId: v.id("shops") },
  handler: async (ctx, args) => {
    await ctx.db.delete(args.shopId);
  },
});

export const getShop = query({
  args: { shopId: v.id("shops") },
  handler: async (ctx, args) => {
    return await ctx.db.get(args.shopId);
  },
});
export const getAllItems = query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db.query("items").order("desc").take(500);
  },
});

export const getAllAdvertisements = query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db.query("advertisements").order("desc").take(200);
  },
});