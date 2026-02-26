import { useEffect, useState, useCallback } from 'react';
import * as Updates from 'expo-updates';
import { Alert } from 'react-native';

interface UpdateState {
  isChecking: boolean;
  isDownloading: boolean;
  isAvailable: boolean;
  currentUpdateId: string | null;
  error: string | null;
}

export function useOTAUpdate() {
  const [state, setState] = useState<UpdateState>({
    isChecking: false,
    isDownloading: false,
    isAvailable: false,
    currentUpdateId: null,
    error: null,
  });

  useEffect(() => {
    if (!__DEV__) {
      if (Updates.isEmbeddedLaunch) {
        console.log('📦 [OTA] Running embedded (built-in) bundle');
      } else {
        console.log('🔄 [OTA] Running OTA update:', Updates.updateId);
      }
      setState(prev => ({
        ...prev,
        currentUpdateId: Updates.updateId ?? null,
      }));
    }
  }, []);

  const checkForUpdate = useCallback(async () => {
    if (__DEV__) {
      console.log('⚠️ [OTA] Updates disabled in development mode');
      return false;
    }

    try {
      setState(prev => ({ ...prev, isChecking: true, error: null }));
      console.log('🔍 [OTA] Checking for updates...');

      const update = await Updates.checkForUpdateAsync();

      if (update.isAvailable) {
        console.log('✅ [OTA] Update available!');
        setState(prev => ({ ...prev, isChecking: false, isAvailable: true }));
        return true;
      } else {
        console.log('✅ [OTA] App is up to date');
        setState(prev => ({ ...prev, isChecking: false, isAvailable: false }));
        return false;
      }
    } catch (error: any) {
      console.error('❌ [OTA] Error checking for updates:', error);
      setState(prev => ({
        ...prev,
        isChecking: false,
        error: error.message,
      }));
      return false;
    }
  }, []);

  const downloadAndApply = useCallback(async (silent: boolean = false) => {
    if (__DEV__) return;

    try {
      setState(prev => ({ ...prev, isDownloading: true }));
      console.log('⬇️ [OTA] Downloading update...');

      const result = await Updates.fetchUpdateAsync();

      if (result.isNew) {
        console.log('✅ [OTA] Update downloaded successfully');

        if (silent) {
          // Will apply on next app restart automatically
          console.log('📋 [OTA] Update will apply on next restart');
          setState(prev => ({ ...prev, isDownloading: false }));
        } else {
          Alert.alert(
            'Update Available',
            'A new version has been downloaded. Restart the app to apply.',
            [
              {
                text: 'Later',
                style: 'cancel',
                onPress: () => {
                  setState(prev => ({ ...prev, isDownloading: false }));
                },
              },
              {
                text: 'Restart Now',
                onPress: async () => {
                  await Updates.reloadAsync();
                },
              },
            ]
          );
        }
      } else {
        setState(prev => ({ ...prev, isDownloading: false }));
      }
    } catch (error: any) {
      console.error('❌ [OTA] Error downloading update:', error);
      setState(prev => ({
        ...prev,
        isDownloading: false,
        error: error.message,
      }));
    }
  }, []);

  const autoUpdate = useCallback(async () => {
    if (__DEV__) return;

    try {
      const isAvailable = await checkForUpdate();
      if (isAvailable) {
        await downloadAndApply(false);
      }
    } catch (error) {
      console.error('❌ [OTA] Auto update failed:', error);
    }
  }, [checkForUpdate, downloadAndApply]);

  return {
    ...state,
    checkForUpdate,
    downloadAndApply,
    autoUpdate,
    isEmbedded: __DEV__ ? true : Updates.isEmbeddedLaunch,
    channel: __DEV__ ? 'development' : (Updates.channel ?? 'unknown'),
    runtimeVersion: __DEV__ ? 'dev' : (Updates.runtimeVersion ?? 'unknown'),
  };
}
