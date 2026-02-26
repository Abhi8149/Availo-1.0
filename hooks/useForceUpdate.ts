import { useQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import Constants from "expo-constants";

/**
 * Compares two semver version strings.
 * Returns -1 if a < b, 0 if a === b, 1 if a > b
 */
function compareVersions(a: string, b: string): number {
  const partsA = a.split(".").map(Number);
  const partsB = b.split(".").map(Number);

  for (let i = 0; i < Math.max(partsA.length, partsB.length); i++) {
    const numA = partsA[i] || 0;
    const numB = partsB[i] || 0;
    if (numA < numB) return -1;
    if (numA > numB) return 1;
  }
  return 0;
}

/**
 * Hook that checks if the current app version meets the minimum required version.
 * 
 * Returns:
 * - `updateRequired`: true if user must update the app
 * - `currentVersion`: the running app version
 * - `minVersion`: the minimum required version from backend (null if not set)
 * - `isLoading`: true while fetching from backend
 */
export function useForceUpdate() {
  const minVersion = useQuery(api.appConfig.getMinAppVersion);

  const currentVersion = Constants.expoConfig?.version ?? "0.0.0";
  const isLoading = minVersion === undefined;

  // If no min version is set in the DB, no update is required
  const updateRequired =
    !isLoading && minVersion !== null
      ? compareVersions(currentVersion, minVersion) < 0
      : false;

  return {
    updateRequired,
    currentVersion,
    minVersion: minVersion ?? null,
    isLoading,
  };
}
