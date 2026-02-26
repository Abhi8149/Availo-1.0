import { query, mutation } from "./_generated/server";
import { v } from "convex/values";

// Get a config value by key
export const getConfig = query({
  args: { key: v.string() },
  handler: async (ctx, args) => {
    const config = await ctx.db
      .query("appConfig")
      .withIndex("by_key", (q) => q.eq("key", args.key))
      .first();
    return config;
  },
});

// Get the minimum required app version
export const getMinAppVersion = query({
  args: {},
  handler: async (ctx) => {
    const config = await ctx.db
      .query("appConfig")
      .withIndex("by_key", (q) => q.eq("key", "minAppVersion"))
      .first();
    return config?.value ?? null;
  },
});

// Set or update a config value (call from Convex dashboard)
export const setConfig = mutation({
  args: {
    key: v.string(),
    value: v.string(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("appConfig")
      .withIndex("by_key", (q) => q.eq("key", args.key))
      .first();

    if (existing) {
      await ctx.db.patch(existing._id, {
        value: args.value,
        updatedAt: Date.now(),
      });
    } else {
      await ctx.db.insert("appConfig", {
        key: args.key,
        value: args.value,
        updatedAt: Date.now(),
      });
    }
  },
});

// Convenience: Set the minimum required app version
// Usage from Convex dashboard: setMinAppVersion({ version: "2.1.0" })
export const setMinAppVersion = mutation({
  args: { version: v.string() },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("appConfig")
      .withIndex("by_key", (q) => q.eq("key", "minAppVersion"))
      .first();

    if (existing) {
      await ctx.db.patch(existing._id, {
        value: args.version,
        updatedAt: Date.now(),
      });
    } else {
      await ctx.db.insert("appConfig", {
        key: "minAppVersion",
        value: args.version,
        updatedAt: Date.now(),
      });
    }

    return { success: true, minAppVersion: args.version };
  },
});
