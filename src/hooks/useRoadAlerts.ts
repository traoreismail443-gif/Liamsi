import { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { RoadAlertCategory, RoadAlertItem } from '../types/location';

const ROAD_ALERTS_PATH = 'road_alerts';
const ALLOWED_CATEGORIES: RoadAlertCategory[] = [
  'accident',
  'roadworks',
  'traffic',
  'hazard',
];

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) {
    return val.toMillis();
  }
  return Date.now();
}

export function useRoadAlerts(user: User | null, authReady: boolean) {
  const [alerts, setAlerts] = useState<RoadAlertItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [fatalError, setFatalError] = useState<Error | null>(null);
  const [confirmationsMap, setConfirmationsMap] = useState<
    Record<string, { count: number; confirmedByMe: boolean }>
  >({});

  const uid = user?.uid ?? null;
  const isVerified = Boolean(user?.emailVerified);

  if (fatalError) {
    throw fatalError;
  }

  useEffect(() => {
    if (!authReady || !uid || !isVerified) {
      setAlerts([]);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);

    const liveQuery = query(
      collection(db, ROAD_ALERTS_PATH),
      where('status', '==', 'active'),
      where('category', 'in', ALLOWED_CATEGORIES),
      limit(50)
    );

    const unsubscribe = onSnapshot(
      liveQuery,
      (snapshot) => {
        const items: RoadAlertItem[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data();
          if (
            typeof data.authorId === 'string' &&
            typeof data.category === 'string' &&
            typeof data.description === 'string' &&
            typeof data.lat === 'number' &&
            typeof data.lng === 'number' &&
            data.status === 'active'
          ) {
            items.push({
              id: docSnap.id,
              authorId: data.authorId,
              category: data.category as RoadAlertCategory,
              description: data.description,
              lat: data.lat,
              lng: data.lng,
              status: 'active',
              createdAtMs: toMillis(data.createdAt),
              updatedAtMs: toMillis(data.updatedAt),
            });
          }
        });
        items.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setAlerts(items);
        setIsLoading(false);
      },
      (error) => {
        setIsLoading(false);
        try {
          handleFirestoreError(error, OperationType.LIST, ROAD_ALERTS_PATH);
        } catch (wrapped) {
          setFatalError(
            wrapped instanceof Error ? wrapped : new Error(String(wrapped))
          );
        }
      }
    );

    return unsubscribe;
  }, [authReady, uid, isVerified]);

  const createAlert = useCallback(
    async (input: {
      category: RoadAlertCategory;
      description: string;
      lat: number;
      lng: number;
    }): Promise<string> => {
      if (!uid || !isVerified) {
        throw new Error('Connexion vérifiée requise pour publier un signalement.');
      }

      const trimmed = input.description.trim();
      if (trimmed.length < 3 || trimmed.length > 240) {
        throw new Error(
          'La description doit contenir entre 3 et 240 caractères.'
        );
      }

      const newRef = doc(collection(db, ROAD_ALERTS_PATH));
      const path = `${ROAD_ALERTS_PATH}/${newRef.id}`;

      try {
        await setDoc(newRef, {
          authorId: uid,
          category: input.category,
          description: trimmed,
          lat: Number(input.lat.toFixed(6)),
          lng: Number(input.lng.toFixed(6)),
          status: 'active',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return newRef.id;
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, path);
      }
    },
    [uid, isVerified]
  );

  const resolveAlert = useCallback(
    async (alertId: string): Promise<void> => {
      if (!uid || !isVerified) return;
      const path = `${ROAD_ALERTS_PATH}/${alertId}`;
      try {
        await updateDoc(doc(db, ROAD_ALERTS_PATH, alertId), {
          status: 'resolved',
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    },
    [uid, isVerified]
  );

  const deleteAlert = useCallback(
    async (alertId: string): Promise<void> => {
      if (!uid || !isVerified) return;
      const path = `${ROAD_ALERTS_PATH}/${alertId}`;
      try {
        await deleteDoc(doc(db, ROAD_ALERTS_PATH, alertId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, path);
      }
    },
    [uid, isVerified]
  );

  const loadConfirmations = useCallback(
    async (alertId: string): Promise<void> => {
      if (!uid || !isVerified) return;
      const path = `${ROAD_ALERTS_PATH}/${alertId}/confirmations`;
      try {
        const snap = await getDocs(query(collection(db, path), limit(50)));
        let confirmedByMe = false;
        snap.forEach((d) => {
          if (d.id === uid) confirmedByMe = true;
        });
        setConfirmationsMap((prev) => ({
          ...prev,
          [alertId]: { count: snap.size, confirmedByMe },
        }));
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    },
    [uid, isVerified]
  );

  const confirmAlert = useCallback(
    async (alertId: string): Promise<void> => {
      if (!uid || !isVerified) return;
      const path = `${ROAD_ALERTS_PATH}/${alertId}/confirmations/${uid}`;
      try {
        await setDoc(doc(db, ROAD_ALERTS_PATH, alertId, 'confirmations', uid), {
          authorId: uid,
          createdAt: serverTimestamp(),
        });
        await loadConfirmations(alertId);
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, path);
      }
    },
    [uid, isVerified, loadConfirmations]
  );

  return {
    alerts,
    isLoading,
    confirmationsMap,
    createAlert,
    resolveAlert,
    deleteAlert,
    loadConfirmations,
    confirmAlert,
  };
}
