import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  updatePassword,
  EmailAuthProvider,
  reauthenticateWithCredential,
  signOut,
} from 'firebase/auth';
import { getDatabase, ref, get, set, push, update, remove, query, limitToFirst, runTransaction } from 'firebase/database';

export const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  databaseURL: process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
  firebaseConfig.databaseURL &&
  firebaseConfig.projectId &&
  !firebaseConfig.apiKey.startsWith('YOUR_') &&
  firebaseConfig.databaseURL.startsWith('https://') &&
  !firebaseConfig.databaseURL.includes('your-project-id')
);

let app = null;
let auth = null;
let rtdb = null;

if (isFirebaseConfigured) {
  app = getApps().find((a) => a.name === '[DEFAULT]') || initializeApp(firebaseConfig);
  auth = getAuth(app);
  rtdb = getDatabase(app);
}

export { app, auth, rtdb };

export const NODE_SURAT = process.env.NEXT_PUBLIC_FIREBASE_NODE_SURAT || 'surat';
export const NODE_USERS = process.env.NEXT_PUBLIC_FIREBASE_NODE_USERS || 'users';
export const NODE_AUDIT = process.env.NEXT_PUBLIC_FIREBASE_NODE_AUDIT || 'auditLogs';
export const NODE_JENIS = process.env.NEXT_PUBLIC_FIREBASE_NODE_JENIS || 'jenis_surat';
export const NODE_KLASIFIKASI = process.env.NEXT_PUBLIC_FIREBASE_NODE_KLASIFIKASI || 'klasifikasi_surat';

const requireRtdb = () => {
  if (!rtdb) {
    throw new Error('Konfigurasi Firebase Realtime Database belum diisi di .env.local');
  }
  return rtdb;
};

export const requireAuth = () => {
  if (!auth) {
    throw new Error('Konfigurasi Firebase Authentication belum diisi di .env.local');
  }
  return auth;
};

const sanitizeForRtdb = (data) => {
  const cleaned = {};
  Object.entries(data || {}).forEach(([key, value]) => {
    if (value === undefined) return;
    if (!key || /[.#$\[\]/]/.test(key)) return;
    cleaned[key] = value;
  });
  return cleaned;
};

const normalizeDoc = (id, data) => ({
  ...(data || {}),
  $id: id,
  $createdAt: data?.$createdAt || data?.createdAt || data?.tanggal || data?.tanggalSurat || '',
});

const listCache = new Map();
const inFlightList = new Map();
const LIST_CACHE_TTL_MS = 20000;

export const invalidateListCache = (nodePath) => {
  if (nodePath) {
    listCache.delete(nodePath);
    inFlightList.delete(nodePath);
  } else {
    listCache.clear();
    inFlightList.clear();
  }
};

/**
 * Mengambil seluruh item dari node Firebase Realtime Database dan menormalisasi formatnya.
 * Menggunakan cache in-memory singkat & deduplikasi request paralel agar pemuatan awal jauh lebih cepat.
 */
export const getList = async (nodePath) => {
  const cached = listCache.get(nodePath);
  if (cached && Date.now() - cached.ts < LIST_CACHE_TTL_MS) {
    return cached.data;
  }
  if (inFlightList.has(nodePath)) {
    return inFlightList.get(nodePath);
  }

  const promise = (async () => {
    const db = requireRtdb();
    const snapshot = await get(ref(db, nodePath));
    let result = [];
    if (snapshot.exists()) {
      const val = snapshot.val();
      if (val && typeof val === 'object') {
        result = Object.entries(val).map(([id, item]) => normalizeDoc(id, item));
      }
    }
    listCache.set(nodePath, { data: result, ts: Date.now() });
    return result;
  })();

  inFlightList.set(nodePath, promise);
  try {
    return await promise;
  } finally {
    inFlightList.delete(nodePath);
  }
};

/**
 * Mengambil 1 item berdasarkan ID dari node Firebase Realtime Database.
 */
export const getItem = async (nodePath, id) => {
  if (!id) return null;
  const db = requireRtdb();
  const snapshot = await get(ref(db, `${nodePath}/${id}`));
  if (!snapshot.exists()) return null;
  return normalizeDoc(id, snapshot.val());
};

/**
 * Mengambil maksimal 1 item untuk keperluan ping / keep-alive.
 */
export const pingRtdb = async (nodePath = NODE_SURAT) => {
  const db = requireRtdb();
  const q = query(ref(db, nodePath), limitToFirst(1));
  const snapshot = await get(q);
  return snapshot.exists();
};

/**
 * Menambahkan item baru ke node Firebase Realtime Database.
 */
export const createItem = async (nodePath, data, customId = null) => {
  const db = requireRtdb();
  const now = new Date().toISOString();
  const payload = sanitizeForRtdb({
    ...data,
    createdAt: data?.createdAt || data?.$createdAt || now,
    updatedAt: now,
  });

  if (customId) {
    await set(ref(db, `${nodePath}/${customId}`), payload);
    return normalizeDoc(customId, payload);
  }

  const newRef = push(ref(db, nodePath));
  await set(newRef, payload);
  return normalizeDoc(newRef.key, payload);
};

/**
 * Memperbarui item berdasarkan ID di node Firebase Realtime Database.
 */
export const updateItem = async (nodePath, id, data) => {
  const db = requireRtdb();
  const payload = sanitizeForRtdb({
    ...data,
    updatedAt: new Date().toISOString(),
  });
  await update(ref(db, `${nodePath}/${id}`), payload);
};

/**
 * Menghapus 1 item berdasarkan ID dari node Firebase Realtime Database.
 */
export const deleteItem = async (nodePath, id) => {
  const db = requireRtdb();
  await remove(ref(db, `${nodePath}/${id}`));
};

/**
 * Menghapus seluruh isi node Firebase Realtime Database.
 */
export const clearNode = async (nodePath) => {
  const db = requireRtdb();
  await remove(ref(db, nodePath));
};

/**
 * Mendaftarkan user baru di Firebase Authentication menggunakan secondary app
 * agar sesi Superadmin yang sedang login tidak ter-logout.
 */
export const registerAuthUser = async (email, password) => {
  if (!isFirebaseConfigured) {
    throw new Error('Konfigurasi Firebase belum diisi di .env.local');
  }
  const secondaryApp =
    getApps().find((a) => a.name === 'secondary') ||
    initializeApp(firebaseConfig, 'secondary');
  const secondaryAuth = getAuth(secondaryApp);
  try {
    const cred = await createUserWithEmailAndPassword(secondaryAuth, email, password);
    return cred.user;
  } finally {
    await signOut(secondaryAuth).catch(() => {});
  }
};

/**
 * Mengubah password user lain di Firebase Authentication menggunakan secondary app
 * agar sesi Superadmin yang sedang login tidak ter-logout.
 */
export const updateOtherAuthPassword = async (email, oldPassword, newPassword) => {
  if (!isFirebaseConfigured) {
    throw new Error('Konfigurasi Firebase belum diisi di .env.local');
  }
  if (!email || !oldPassword) {
    throw new Error('Email atau password lama user tidak ditemukan untuk verifikasi Firebase Auth.');
  }
  const secondaryApp =
    getApps().find((a) => a.name === 'secondary') ||
    initializeApp(firebaseConfig, 'secondary');
  const secondaryAuth = getAuth(secondaryApp);
  try {
    const cred = await signInWithEmailAndPassword(secondaryAuth, email, oldPassword);
    await updatePassword(cred.user, newPassword);
  } finally {
    await signOut(secondaryAuth).catch(() => {});
  }
};

/**
 * Mengubah password user yang sedang login (self-service) dan menyinkronkan ke node users RTDB.
 */
export const updateOwnPassword = async (currentPassword, newPassword) => {
  const firebaseAuth = requireAuth();
  const currentUser = firebaseAuth.currentUser;
  if (!currentUser || !currentUser.email) {
    throw new Error('Sesi login tidak ditemukan.');
  }

  const credential = EmailAuthProvider.credential(currentUser.email, currentPassword);
  await reauthenticateWithCredential(currentUser, credential);
  await updatePassword(currentUser, newPassword);

  // Sinkronkan password baru ke node users di RTDB jika format nama memakai pemisah '|'
  const usersList = await getList(NODE_USERS);
  const userDoc = usersList.find((u) => u.userId === currentUser.uid);
  if (userDoc && (userDoc.nama || '').includes('|')) {
    const parts = userDoc.nama.split('|');
    if (parts.length >= 4) {
      parts[3] = newPassword;
      await updateItem(NODE_USERS, userDoc.$id, { nama: parts.join('|') });
    } else if (parts.length === 3) {
      parts[2] = newPassword;
      await updateItem(NODE_USERS, userDoc.$id, { nama: parts.join('|') });
    }
  }
};

/**
 * Menghasilkan timestamp lokal untuk penamaan file export: YYYY-MM-DD_HH-mm
 */
export const formatExportTimestamp = (date = new Date()) => {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}_${pad(date.getHours())}-${pad(date.getMinutes())}`;
};

/**
 * Mengambil dan mengunci nomor urut berikutnya secara atomik per tahun menggunakan Firebase runTransaction
 * agar tidak terjadi bentrok nomor saat 2 staf menginput bersamaan.
 */
export const reserveNextNoUrut = async (year, existingMax = 0) => {
  const db = requireRtdb();
  const counterRef = ref(db, `counters/noUrut/${year}`);
  const result = await runTransaction(counterRef, (currentVal) => {
    const base = Math.max(Number(currentVal || 0), Number(existingMax || 0));
    return base + 1;
  });
  return String(result.snapshot.val()).padStart(3, '0');
};
