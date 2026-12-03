/**
 * Skrip Migrasi Data dari Appwrite Database ke JSON Firebase Realtime Database.
 *
 * Cara pakai:
 *   node scripts/migrate-appwrite-to-firebase.mjs
 *
 * Opsi tambahan:
 *   --push   : Langsung mengunggah hasil JSON ke NEXT_PUBLIC_FIREBASE_DATABASE_URL
 *              (Pastikan rules RTDB mengizinkan write sementara atau gunakan ?auth=<DATABASE_SECRET>)
 *
 * Jika collection Appwrite Anda bersifat private (butuh API Key), set environment variable:
 *   $env:APPWRITE_API_KEY="your_appwrite_api_key"; node scripts/migrate-appwrite-to-firebase.mjs
 */

import fs from 'fs';
import path from 'path';

const rootDir = process.cwd();
const envPath = path.join(rootDir, '.env.local');

if (fs.existsSync(envPath)) {
  const envContent = fs.readFileSync(envPath, 'utf8');
  for (const line of envContent.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || !trimmed.includes('=')) continue;
    const eqIndex = trimmed.indexOf('=');
    const key = trimmed.slice(0, eqIndex).trim();
    const rawVal = trimmed.slice(eqIndex + 1).trim();
    const val = rawVal.replace(/^['"]|['"]$/g, '');
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

const APPWRITE_ENDPOINT = (process.env.NEXT_PUBLIC_APPWRITE_ENDPOINT || '').replace(/\/$/, '');
const APPWRITE_PROJECT_ID = process.env.NEXT_PUBLIC_APPWRITE_PROJECT_ID;
const APPWRITE_DATABASE_ID = process.env.NEXT_PUBLIC_APPWRITE_DATABASE_ID;
const APPWRITE_API_KEY = process.env.APPWRITE_API_KEY || '';

const COLLECTIONS = [
  {
    name: 'surat',
    appwriteId: process.env.NEXT_PUBLIC_APPWRITE_COLLECTION_SURAT_ID || 'SuratID',
    firebaseNode: process.env.NEXT_PUBLIC_FIREBASE_NODE_SURAT || 'surat',
  },
  {
    name: 'users',
    appwriteId: process.env.NEXT_PUBLIC_APPWRITE_COLLECTION_USERS_ID || 'users',
    firebaseNode: process.env.NEXT_PUBLIC_FIREBASE_NODE_USERS || 'users',
  },
  {
    name: 'auditLogs',
    appwriteId: process.env.NEXT_PUBLIC_APPWRITE_COLLECTION_AUDIT_ID || 'AuditLogs',
    firebaseNode: process.env.NEXT_PUBLIC_FIREBASE_NODE_AUDIT || 'auditLogs',
  },
  {
    name: 'jenis_surat',
    appwriteId: process.env.NEXT_PUBLIC_APPWRITE_COLLECTION_JENIS_ID || 'jenis_surat',
    firebaseNode: process.env.NEXT_PUBLIC_FIREBASE_NODE_JENIS || 'jenis_surat',
  },
  {
    name: 'klasifikasi_surat',
    appwriteId: process.env.NEXT_PUBLIC_APPWRITE_COLLECTION_KLASIFIKASI_ID || 'klasifikasi_surat',
    firebaseNode: process.env.NEXT_PUBLIC_FIREBASE_NODE_KLASIFIKASI || 'klasifikasi_surat',
  },
];

if (!APPWRITE_ENDPOINT || !APPWRITE_PROJECT_ID || !APPWRITE_DATABASE_ID) {
  console.error('Error: Variabel Appwrite di .env.local belum lengkap.');
  process.exit(1);
}

const cleanAppwriteDoc = (doc) => {
  const cleaned = {};
  for (const [key, value] of Object.entries(doc)) {
    if (value === undefined || value === null) continue;
    if (key === '$createdAt') {
      cleaned.createdAt = value;
      continue;
    }
    if (key === '$updatedAt') {
      cleaned.updatedAt = value;
      continue;
    }
    if (key.startsWith('$') || /[.#$\[\]/]/.test(key)) {
      continue;
    }
    cleaned[key] = value;
  }
  return cleaned;
};

const fetchAllDocuments = async (collectionId) => {
  const allDocs = [];
  const limit = 100;
  let offset = 0;

  while (true) {
    const params = new URLSearchParams();
    params.append('queries[]', JSON.stringify({ method: 'limit', values: [limit] }));
    params.append('queries[]', JSON.stringify({ method: 'offset', values: [offset] }));

    const url = `${APPWRITE_ENDPOINT}/databases/${APPWRITE_DATABASE_ID}/collections/${collectionId}/documents?${params.toString()}`;
    const headers = {
      'X-Appwrite-Project': APPWRITE_PROJECT_ID,
      'Content-Type': 'application/json',
    };
    if (APPWRITE_API_KEY) {
      headers['X-Appwrite-Key'] = APPWRITE_API_KEY;
    }

    const res = await fetch(url, { headers });
    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`HTTP ${res.status} saat membaca collection "${collectionId}": ${errBody}`);
    }

    const data = await res.json();
    const docs = data.documents || [];
    allDocs.push(...docs);

    if (docs.length < limit) break;
    offset += limit;
  }

  return allDocs;
};

const extractUsersForFirebaseAuth = (usersNode) => {
  const summary = [];
  for (const [id, u] of Object.entries(usersNode || {})) {
    const raw = u.nama || '';
    let username = raw;
    let displayName = raw;
    let email = '';
    let password = '';

    if (raw.includes('|')) {
      const parts = raw.split('|');
      if (parts.length >= 4) {
        [username, displayName, email, password] = parts;
      } else if (parts.length >= 2) {
        [username, email, password = ''] = parts;
        displayName = username;
      }
    }

    summary.push({
      rtdbId: id,
      oldAppwriteUserId: u.userId || '',
      username,
      displayName,
      email,
      password,
      role: u.role || '',
    });
  }
  return summary;
};

async function main() {
  console.log('Memulai ekspor data dari Appwrite...');
  const exportData = {};

  for (const col of COLLECTIONS) {
    try {
      const docs = await fetchAllDocuments(col.appwriteId);
      const nodeMap = {};
      for (const doc of docs) {
        nodeMap[doc.$id] = cleanAppwriteDoc(doc);
      }
      exportData[col.firebaseNode] = nodeMap;
      console.log(`- ${col.appwriteId} -> node "${col.firebaseNode}": ${docs.length} dokumen`);
    } catch (err) {
      console.warn(`! Gagal mengekspor ${col.appwriteId}: ${err.message}`);
      exportData[col.firebaseNode] = {};
    }
  }

  const outFile = path.join(rootDir, 'firebase-rtdb-export.json');
  fs.writeFileSync(outFile, JSON.stringify(exportData, null, 2), 'utf8');
  console.log(`\nFile ekspor RTDB tersimpan di: ${outFile}`);

  const usersNodeName = process.env.NEXT_PUBLIC_FIREBASE_NODE_USERS || 'users';
  const authUsers = extractUsersForFirebaseAuth(exportData[usersNodeName]);
  if (authUsers.length > 0) {
    const authFile = path.join(rootDir, 'firebase-auth-users.json');
    fs.writeFileSync(authFile, JSON.stringify(authUsers, null, 2), 'utf8');
    console.log(`Daftar akun untuk didaftarkan ke Firebase Authentication tersimpan di: ${authFile}`);
  }

  const shouldPush = process.argv.includes('--push');
  if (shouldPush) {
    const dbUrl = (process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL || '').replace(/\/$/, '');
    if (!dbUrl || dbUrl.includes('your-project-id')) {
      console.error('\nError: NEXT_PUBLIC_FIREBASE_DATABASE_URL belum diisi dengan URL Firebase yang valid.');
      process.exit(1);
    }

    const dbSecret = process.env.FIREBASE_DATABASE_SECRET ? `?auth=${process.env.FIREBASE_DATABASE_SECRET}` : '';
    console.log(`\nMengunggah data ke ${dbUrl}...`);
    const putRes = await fetch(`${dbUrl}/.json${dbSecret}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(exportData),
    });

    if (!putRes.ok) {
      const errText = await putRes.text();
      throw new Error(`Gagal mengunggah ke Firebase RTDB (HTTP ${putRes.status}): ${errText}`);
    }
    console.log('Berhasil mengunggah seluruh data ke Firebase Realtime Database!');
  } else {
    console.log('\nLangkah berikutnya:');
    console.log('1. Buka Firebase Console > Realtime Database > tab Data > ikon titik tiga (⋮) > Import JSON.');
    console.log('2. Pilih file "firebase-rtdb-export.json".');
    console.log('3. Buat ulang akun user (email & password dari "firebase-auth-users.json") di Firebase Console > Authentication > Users.');
    console.log('   (Saat user login pertama kali, UID Firebase akan otomatis ditautkan ke data role mereka di RTDB).');
  }
}

main().catch((err) => {
  console.error('\nMigrasi gagal:', err.message);
  process.exit(1);
});
