import { useEffect, useRef } from 'react';
import { AppState, AppStateStatus } from 'react-native';
import { useMutation, useQuery } from 'convex/react';
import { api } from '../convex/_generated/api';
import { Id } from '../convex/_generated/dataModel';
import { OneSignalService } from '../services/oneSignalService';

/**
 * Refreshes the OneSignal Player ID every time the app opens
 * or returns to the foreground.
 *
 * Without this, users who haven't opened the app in 30+ days
 * will have stale/deleted Player IDs and stop receiving
 * push notifications.
 */
export function useOneSignalTokenRefresh(userId: Id<"users"> | null) {
  const user = useQuery(
    api.users.getUser,
    userId ? { userId } : "skip"
  );
  const updatePlayerId = useMutation(api.users.updateOneSignalPlayerId);
  const userRef = useRef(user);
  userRef.current = user;
  const isRefreshingRef = useRef(false);

  useEffect(() => {
    if (!userId) return;

    const refreshToken = async () => {
      // Prevent concurrent refreshes
      if (isRefreshingRef.current) return;
      isRefreshingRef.current = true;

      try {
        const currentPlayerId = await OneSignalService.getPlayerId();
        const savedPlayerId = userRef.current?.oneSignalPlayerId;

        if (!currentPlayerId) {
          console.log('⚠️ [TOKEN-REFRESH] Could not get OneSignal Player ID');
          return;
        }

        if (currentPlayerId !== savedPlayerId) {
          console.log('🔄 [TOKEN-REFRESH] OneSignal Player ID changed!');
          console.log('   Old:', savedPlayerId);
          console.log('   New:', currentPlayerId);
          await updatePlayerId({
            userId,
            playerId: currentPlayerId,
          });
          console.log('✅ [TOKEN-REFRESH] Player ID updated in database');
        } else {
          console.log('✅ [TOKEN-REFRESH] Player ID unchanged, no update needed');
        }
      } catch (error) {
        console.error('❌ [TOKEN-REFRESH] Error refreshing Player ID:', error);
      } finally {
        isRefreshingRef.current = false;
      }
    };

    // Refresh immediately when the component mounts (app opened)
    refreshToken();

    // Also refresh every time the app comes back to the foreground
    const subscription = AppState.addEventListener(
      'change',
      (nextState: AppStateStatus) => {
        if (nextState === 'active') {
          console.log('📱 [TOKEN-REFRESH] App foregrounded, checking Player ID...');
          refreshToken();
        }
      }
    );

    return () => {
      subscription.remove();
    };
  }, [userId]);
}
