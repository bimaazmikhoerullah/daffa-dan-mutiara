import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import {
  addDoc,
  collection,
  doc,
  getDocFromServer,
  getFirestore,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export const WISHES_COLLECTION = 'wishes';
export const WISH_NAME_MIN_LENGTH = 2;
export const WISH_NAME_MAX_LENGTH = 80;
export const WISH_MESSAGE_MIN_LENGTH = 3;
export const WISH_MESSAGE_MAX_LENGTH = 500;
export const WISH_VALID_STATUSES = ['Hadir', 'Tidak Hadir', 'Ragu-ragu'] as const;
export const WISH_MAX_LIST_LIMIT = 200;

export type AttendanceStatus = (typeof WISH_VALID_STATUSES)[number];

export interface WishRecord {
  id: string;
  name: string;
  status: string;
  message: string;
  createdAtMs: number;
  formattedDate: string;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

export function formatWishDate(timestampMs: number): string {
  const date = new Date(timestampMs);
  if (Number.isNaN(date.getTime())) {
    return 'Baru saja';
  }

  try {
    return new Intl.DateTimeFormat('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return date.toLocaleString('id-ID');
  }
}

export function validateWishInput(input: {
  name: string;
  status: string;
  message: string;
}):
  | { ok: true; data: { name: string; status: AttendanceStatus; message: string } }
  | { ok: false; error: string } {
  const name = typeof input.name === 'string' ? input.name.trim().slice(0, WISH_NAME_MAX_LENGTH) : '';
  const status = typeof input.status === 'string' ? input.status.trim() : '';
  const message =
    typeof input.message === 'string' ? input.message.trim().slice(0, WISH_MESSAGE_MAX_LENGTH) : '';

  if (!name) {
    return { ok: false, error: 'Nama tamu wajib diisi.' };
  }
  if (name.length < WISH_NAME_MIN_LENGTH) {
    return {
      ok: false,
      error: `Nama tamu minimal terdiri dari ${WISH_NAME_MIN_LENGTH} karakter.`,
    };
  }
  if (!WISH_VALID_STATUSES.includes(status as AttendanceStatus)) {
    return { ok: false, error: 'Silakan pilih konfirmasi kehadiran yang valid.' };
  }
  if (!message) {
    return { ok: false, error: 'Ucapan & doa restu tidak boleh kosong.' };
  }
  if (message.length < WISH_MESSAGE_MIN_LENGTH) {
    return {
      ok: false,
      error: `Ucapan & doa restu minimal terdiri dari ${WISH_MESSAGE_MIN_LENGTH} karakter.`,
    };
  }

  return {
    ok: true,
    data: {
      name,
      status: status as AttendanceStatus,
      message,
    },
  };
}

export async function createWish(payload: {
  name: string;
  status: AttendanceStatus;
  message: string;
}): Promise<string> {
  try {
    const docRef = await addDoc(collection(db, WISHES_COLLECTION), {
      name: payload.name,
      status: payload.status,
      message: payload.message,
      createdAt: serverTimestamp(),
    });
    return docRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, WISHES_COLLECTION);
  }
}

export function subscribeToWishes(
  onData: (wishes: WishRecord[]) => void,
  onFailure?: (message: string) => void
): Unsubscribe {
  const wishesQuery = query(
    collection(db, WISHES_COLLECTION),
    orderBy('createdAt', 'desc'),
    limit(WISH_MAX_LIST_LIMIT)
  );

  return onSnapshot(
    wishesQuery,
    (snapshot) => {
      const items: WishRecord[] = snapshot.docs.map((docSnap) => {
        const raw = docSnap.data() as Record<string, unknown>;
        const rawCreatedAt = raw.createdAt as { toMillis?: () => number } | null | undefined;
        const createdAtMs =
          rawCreatedAt && typeof rawCreatedAt.toMillis === 'function'
            ? rawCreatedAt.toMillis()
            : Date.now();

        return {
          id: docSnap.id,
          name: typeof raw.name === 'string' ? raw.name : '',
          status: typeof raw.status === 'string' ? raw.status : 'Hadir',
          message: typeof raw.message === 'string' ? raw.message : '',
          createdAtMs,
          formattedDate: formatWishDate(createdAtMs),
        };
      });

      onData(items);
    },
    (error) => {
      if (onFailure) {
        onFailure('Tidak dapat memuat ucapan saat ini. Periksa koneksi internet Anda.');
      }
      handleFirestoreError(error, OperationType.LIST, WISHES_COLLECTION);
    }
  );
}
