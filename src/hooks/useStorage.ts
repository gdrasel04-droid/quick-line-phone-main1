import { useState, useEffect } from 'react';
import { storage, DatabaseState } from '../services/storage';

export function useStorage() {
  const [state, setState] = useState<DatabaseState>(() => storage.getState());
  const [metrics, setMetrics] = useState(() => storage.getDashboardMetrics());

  useEffect(() => {
    const unsubscribe = storage.subscribe(() => {
      setState({ ...storage.getState() });
      setMetrics(storage.getDashboardMetrics());
    });
    return unsubscribe;
  }, []);

  return {
    state,
    metrics,
    storage,
    activeUser: storage.getActiveUser(),
  };
}
