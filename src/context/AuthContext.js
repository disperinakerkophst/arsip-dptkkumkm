'use client';
import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { auth, requireAuth, getList, updateItem, NODE_USERS, isFirebaseConfigured } from '@/lib/firebase';
import { onAuthStateChanged, signInWithEmailAndPassword, signOut } from 'firebase/auth';

const AuthContext = createContext();

const extractEmailFromUserRecord = (rawNama, fallbackUsername) => {
  if (rawNama && rawNama.includes('|')) {
    const parts = rawNama.split('|');
    return parts.length >= 4 ? parts[2] : parts[1];
  }
  return `${fallbackUsername.toLowerCase().replace(/\s+/g, '.')}@hstkab.go.id`;
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [role, setRole] = useState(null); // 'admin' or 'superadmin'
  const [bidang, setBidang] = useState(null);
  const [loading, setLoading] = useState(() => isFirebaseConfigured && Boolean(auth));

  const loadUserProfile = useCallback(async (firebaseUser) => {
    if (!firebaseUser) {
      setUser(null);
      setRole(null);
      setBidang(null);
      return;
    }

    const baseUser = {
      $id: firebaseUser.uid,
      uid: firebaseUser.uid,
      name: firebaseUser.displayName || firebaseUser.email,
      email: firebaseUser.email,
    };

    if (!NODE_USERS) {
      setUser(baseUser);
      setRole('publik');
      setBidang('SKE');
      return;
    }

    // Tampilkan user segera tanpa menunggu roundtrip RTDB users
    setUser(baseUser);

    try {
      const usersList = await getList(NODE_USERS);
      let userData = usersList.find((u) => u.userId === firebaseUser.uid);

      // Fallback untuk data user hasil migrasi dari Appwrite: cocokkan email lalu tautkan uid Firebase
      if (!userData && firebaseUser.email) {
        const targetEmail = firebaseUser.email.toLowerCase();
        userData = usersList.find((u) => {
          const raw = u.nama || '';
          if (raw.includes('|')) {
            const parts = raw.split('|');
            const parsedEmail = (parts.length >= 4 ? parts[2] : parts[1]) || '';
            return parsedEmail.toLowerCase() === targetEmail;
          }
          return (u.email || '').toLowerCase() === targetEmail;
        });

        if (userData) {
          updateItem(NODE_USERS, userData.$id, { userId: firebaseUser.uid }).catch((err) =>
            console.warn('Gagal menautkan UID Firebase ke profil user:', err)
          );
        }
      }

      if (userData) {
        const rawNama = userData.nama || '';
        const rawRole = userData.role || 'admin';

        let displayName = '';
        let storedEmail = '';

        if (rawNama.includes('|')) {
          const parts = rawNama.split('|');
          if (parts.length >= 4) {
            displayName = parts[1]; // Nama Panggilan
            storedEmail = parts[2];
          } else {
            displayName = parts[0];
            storedEmail = parts[1];
          }
        } else {
          displayName = rawNama;
        }

        setUser({
          ...baseUser,
          name: displayName || baseUser.name,
          email: storedEmail || baseUser.email,
        });

        if (rawRole.includes('[') && rawRole.includes(']')) {
          const parts = rawRole.split('[');
          setRole(parts[0]);
          setBidang(parts[1].replace(']', ''));
        } else {
          setRole(rawRole);
          setBidang('SKE');
        }
      } else {
        setUser(baseUser);
        setRole('publik');
        setBidang('SKE');
      }
    } catch (e) {
      console.error('Gagal mengambil role dari node users di Firebase RTDB.', e);
      setUser(baseUser);
      setRole('publik');
      setBidang('SKE');
    }
  }, []);

  useEffect(() => {
    if (!isFirebaseConfigured || !auth) {
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      try {
        await loadUserProfile(firebaseUser);
      } finally {
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, [loadUserProfile]);

  const login = async (usernameOrEmail, password) => {
    const firebaseAuth = requireAuth();
    let finalEmail = usernameOrEmail;

    // Jika input tidak mengandung '@', anggap sebagai username dan cari email-nya di Firebase RTDB
    if (!usernameOrEmail.includes('@')) {
      try {
        const usersList = await getList(NODE_USERS);
        const target = usernameOrEmail.trim().toLowerCase();
        const userDoc = usersList.find((u) => {
          const raw = u.nama || '';
          const uname = raw.includes('|') ? raw.split('|')[0] : raw;
          return uname.toLowerCase() === target;
        });

        if (userDoc) {
          finalEmail = extractEmailFromUserRecord(userDoc.nama || '', usernameOrEmail);
        } else {
          throw new Error('Username tidak ditemukan.');
        }
      } catch (e) {
        console.error('Lookup email gagal:', e);
        throw e;
      }
    }

    const cred = await signInWithEmailAndPassword(firebaseAuth, finalEmail, password);
    await loadUserProfile(cred.user);
  };

  const logout = async () => {
    try {
      if (auth) {
        await signOut(auth);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setUser(null);
      setRole(null);
      setBidang(null);
    }
  };

  return (
    <AuthContext.Provider value={{ user, role, bidang, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
