import { useState, useEffect } from 'react';
import { syncService, SyncStatusState } from '../services/syncService';

export function useSyncStatus() {
  const [status, setStatus] = useState<SyncStatusState>(() => syncService.getState());

  useEffect(() => {
    const unsubscribe = syncService.subscribe((newStatus) => {
      setStatus(newStatus);
    });
    return () => unsubscribe();
  }, []);

  const triggerManualSync = () => {
    return syncService.syncWithFirebase({ forcePull: true, manualUserTrigger: true });
  };

  return {
    ...status,
    triggerManualSync,
  };
}
