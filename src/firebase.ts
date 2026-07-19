import { initializeApp } from 'firebase/app';
import { getFirestore, doc, getDoc, setDoc } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import { TodoTask, MoodleNotification } from './types';

export const isFirestoreEnabled = !!(
  firebaseConfig &&
  firebaseConfig.projectId &&
  !firebaseConfig.projectId.includes('remixed-') &&
  firebaseConfig.apiKey &&
  !firebaseConfig.apiKey.includes('remixed-')
);

let app: any = null;
let db: any = null;

if (isFirestoreEnabled) {
  try {
    app = initializeApp(firebaseConfig);
    db = firebaseConfig.firestoreDatabaseId && firebaseConfig.firestoreDatabaseId !== '(default)'
      ? getFirestore(app, firebaseConfig.firestoreDatabaseId)
      : getFirestore(app);
  } catch (error) {
    console.warn('Failed to initialize Firebase Firestore:', error);
    db = null;
  }
} else {
  console.log('Firebase/Firestore is not configured (or setup was declined). Operating in client-side Local Storage mode.');
}

export { db };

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
  }
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: null,
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

/**
 * Creates a unique key for the combined Moodle server and username to use as document ID
 */
export function getUserDocKey(server: 'a' | 'b' | 'upsdt', username: string): string {
  return `${server}_${username.trim().toLowerCase()}`;
}

export interface UserCachedData {
  moodleUsername: string;
  moodleServer: 'a' | 'b' | 'upsdt';
  tasks: TodoTask[];
  notifications?: MoodleNotification[];
  lastSyncedTime: number | null;
  updatedAt: string;
}

/**
 * Fetch a user's combined activities/tasks data Cache from Firestore
 */
export async function fetchUserCacheFromFirestore(server: 'a' | 'b' | 'upsdt', username: string): Promise<UserCachedData | null> {
  if (!isFirestoreEnabled || !db) {
    return null;
  }
  const docKey = getUserDocKey(server, username);
  const path = `user_data/${docKey}`;
  try {
    const docRef = doc(db, 'user_data', docKey);
    const docSnap = await getDoc(docRef);
    if (docSnap.exists()) {
      return docSnap.data() as UserCachedData;
    }
    return null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

/**
 * Save user's activities/tasks data Cache to Firestore
 */
export async function saveUserCacheToFirestore(
  server: 'a' | 'b' | 'upsdt',
  username: string,
  tasks: TodoTask[],
  lastSyncedTime: number | null,
  notifications?: MoodleNotification[]
): Promise<void> {
  if (!isFirestoreEnabled || !db) {
    return;
  }
  const docKey = getUserDocKey(server, username);
  const path = `user_data/${docKey}`;
  
  // Filter only tasks that belong to this Moodle Account (including associated manual tasks)
  const normalizedUsername = username.trim().toLowerCase();
  const userTasks = tasks.filter(t => 
    t.moodleUsername?.trim().toLowerCase() === normalizedUsername && t.moodleServer === server
  );

  // Filter only notifications that belong to this Moodle Account
  const userNotifications = (notifications || []).filter(n =>
    n.moodleUsername?.trim().toLowerCase() === normalizedUsername && n.moodleServer === server
  );

  const payload: UserCachedData = {
    moodleUsername: username.trim(),
    moodleServer: server,
    tasks: userTasks,
    notifications: userNotifications,
    lastSyncedTime,
    updatedAt: new Date().toISOString()
  };

  try {
    const docRef = doc(db, 'user_data', docKey);
    await setDoc(docRef, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
