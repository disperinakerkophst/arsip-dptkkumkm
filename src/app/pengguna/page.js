'use client';
import { useState, useEffect } from 'react';
import { getList, createItem, updateItem, deleteItem, registerAuthUser, updateOtherAuthPassword, updateOwnPassword, NODE_USERS } from '@/lib/firebase';
import { useAuth } from '@/context/AuthContext';
import { useRouter } from 'next/navigation';
import { logActivity } from '@/lib/audit';

export default function PenggunaPage() {
  const { user, role, loading: authLoading } = useAuth();
  const router = useRouter();

  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  
  // Registration Form State
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [editingMeta, setEditingMeta] = useState({ email: '', oldPassword: '', userId: '' });
  const [formData, setFormData] = useState({
    username: '',
    displayName: '',
    email: '',
    password: '',
    role: '',
    bidang: ''
  });

  useEffect(() => {
    // Hanya Superadmin
    if (!authLoading) {
      if (!user) {
        router.push('/login');
      } else if (role !== 'superadmin') {
        router.push('/');
      }
    }
  }, [user, role, authLoading, router]);

  useEffect(() => {
    if (user && role === 'superadmin') {
      fetchUsers();
    }
  }, [user, role]);

  const fetchUsers = async () => {
    setLoading(true);
    try {
      if (!NODE_USERS) return;
      
      const list = await getList(NODE_USERS);
      list.sort((a, b) => new Date(b.$createdAt || 0) - new Date(a.$createdAt || 0));
      setUsers(list);
    } catch (err) {
      console.error(err);
      setError('Gagal memuat data pengguna.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);
    setError('');
    setSuccessMsg('');

    try {
      if (editingId) {
        // Edit Mode - Update password di Firebase Auth jika diisi
        const newPass = formData.password.trim();
        if (newPass) {
          if (newPass.length < 6) {
            throw new Error('Password baru minimal 6 karakter.');
          }
          if (editingMeta.email && editingMeta.oldPassword) {
            await updateOtherAuthPassword(editingMeta.email, editingMeta.oldPassword, newPass);
          } else if (editingMeta.userId && editingMeta.userId === user?.uid) {
            const currentPass = window.prompt('Masukkan password lama Anda saat ini untuk verifikasi Firebase Auth:');
            if (!currentPass) {
              throw new Error('Verifikasi password lama dibatalkan.');
            }
            await updateOwnPassword(currentPass, newPass);
          } else {
            throw new Error('Password lama user ini tidak tersimpan di database. Minta user mengganti password melalui ikon gembok (Ubah Password) di navbar.');
          }
        }

        const updatedNama = editingMeta.email
          ? `${formData.username}|${formData.displayName || formData.username}|${editingMeta.email}|${newPass || editingMeta.oldPassword}`
          : formData.username;

        await updateItem(NODE_USERS, editingId, {
          nama: updatedNama,
          role: `${formData.role}[${formData.bidang}]`
        });
        await logActivity(user?.name, `Mengubah data pengguna: ${formData.username}${newPass ? ' (termasuk password)' : ''} menjadi role ${formData.role} (${formData.bidang})`);
        setSuccessMsg(`Berhasil memperbarui data Admin: ${formData.username}`);
        setEditingId(null);
        setEditingMeta({ email: '', oldPassword: '' });
        setFormData({ username: '', displayName: '', email: '', password: '', role: '', bidang: '' });
        fetchUsers();
      } else {
        // Create Mode
        const finalEmail = formData.email || `${formData.username.toLowerCase().replace(/\s+/g, '.')}@hstkab.go.id`;
        
        const newAccount = await registerAuthUser(finalEmail, formData.password);

        await createItem(NODE_USERS, {
          userId: newAccount.uid,
          nama: `${formData.username}|${formData.displayName || formData.username}|${finalEmail}|${formData.password}`,
          role: `${formData.role}[${formData.bidang}]`
        });
        await logActivity(user?.name, `Menambahkan pengguna baru: ${formData.username} dengan role ${formData.role} (${formData.bidang})`);

        setSuccessMsg(`Berhasil mendaftarkan Admin: ${formData.username}`);
        setFormData({ username: '', displayName: '', email: '', password: '', role: '', bidang: '' });
        fetchUsers();
      }
    } catch (err) {
      console.error("Gagal menyimpan pengguna:", err);
      if (err.code === 'auth/email-already-in-use') {
        setError('Email/Username ini sudah terdaftar di sistem Firebase Auth. Jika Anda baru saja menghapus user dari tabel, Anda juga harus menghapusnya secara manual di Firebase Console > Authentication > Users agar bisa mendaftarkannya kembali dengan nama yang sama.');
      } else if (err.code === 'auth/weak-password') {
        setError('Sandi terlalu lemah. Gunakan minimal 6 karakter.');
      } else if (err.code === 'auth/invalid-email') {
        setError('Format email tidak valid.');
      } else {
        setError(err.message || 'Gagal menyimpan data user.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleEdit = (u) => {
    let baseRole = u.role || 'admin';
    let userBidang = 'SKE';

    if (baseRole.includes('[') && baseRole.includes(']')) {
      const parts = baseRole.split('[');
      baseRole = parts[0];
      userBidang = parts[1].replace(']', '');
    }

    const rawNama = u.nama || '';
    let parsedUsername = rawNama;
    let parsedDisplayName = rawNama;
    let parsedEmail = '';
    let parsedOldPassword = '';

    if (rawNama.includes('|')) {
      const parts = rawNama.split('|');
      if (parts.length >= 4) {
        [parsedUsername, parsedDisplayName, parsedEmail, parsedOldPassword] = parts;
      } else if (parts.length >= 2) {
        [parsedUsername, parsedEmail, parsedOldPassword = ''] = parts;
        parsedDisplayName = parsedUsername;
      }
    }

    setEditingId(u.$id);
    setEditingMeta({ email: parsedEmail, oldPassword: parsedOldPassword, userId: u.userId || '' });
    setFormData({
      username: parsedUsername,
      displayName: parsedDisplayName,
      email: parsedEmail,
      password: '',
      role: baseRole,
      bidang: userBidang
    });
    setSuccessMsg('');
    setError('');
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setEditingMeta({ email: '', oldPassword: '', userId: '' });
    setFormData({ username: '', displayName: '', email: '', password: '', role: '', bidang: '' });
    setSuccessMsg('');
    setError('');
  };

  const handleDelete = async (u) => {
    if(!window.confirm(`Yakin ingin mencabut hak akses '${u.nama}' secara permanen? Dokumen profil akan dihapus.`)) return;
    try {
      await deleteItem(NODE_USERS, u.$id);
      await logActivity(user?.name, `Menghapus akun pengguna: ${u.nama} (${u.role})`);
      setSuccessMsg(`Berhasil menghapus hak akses admin: ${u.nama}`);
      fetchUsers();
    } catch(err) {
      console.error(err);
      alert('Gagal menghapus pengguna.');
    }
  };
  
  // Icon Components
  const IconEdit = () => (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
      <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
    </svg>
  );

  const IconTrash = () => (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="3 6 5 6 21 6"></polyline>
      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
      <line x1="10" y1="11" x2="10" y2="17"></line>
      <line x1="14" y1="11" x2="14" y2="17"></line>
    </svg>
  );

  if (authLoading || !user || role !== 'superadmin') {
    return <div style={{ padding: '3rem', textAlign: 'center' }}>Memverifikasi hak akses Superadmin...</div>;
  }

  return (
    <div className="main-content-inner" style={{ maxWidth: '1000px', margin: '0 auto' }}>
      <div style={{ marginBottom: '2rem' }}>
        <h2 style={{ margin: 0, marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--primary)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
          </svg>
          Manajemen Akses
        </h2>
        <p style={{ color: 'var(--text-muted)', margin: 0 }}>
          Registrasi administrator baru dan tentukan hak istimewa (role) sistem. Modul khusus Superadmin.
        </p>
      </div>

      <div className="stack-on-mobile">
        
        {/* Form Tambah/Edit Admin */}
        <div className="card" style={{ alignSelf: 'start' }}>
          <h3 style={{ borderBottom: '1px solid var(--border-color)', paddingBottom: '1rem', marginTop: 0 }}>
            {editingId ? 'Edit Pengguna' : 'Tambah Pengguna'}
          </h3>
          
          {error && <div className="alert alert-error" style={{ fontSize: '0.85rem' }}>{error}</div>}
          {successMsg && <div className="alert alert-success" style={{ fontSize: '0.85rem' }}>{successMsg}</div>}

          <form onSubmit={handleSubmit} autoComplete="off">
            <div className="form-group">
              <label>Username (Untuk Login)</label>
              <input 
                type="text" 
                value={formData.username} 
                onChange={e => {
                  const newUsername = e.target.value;
                  const autoEmail = newUsername.toLowerCase().replace(/\s+/g, '.') + '@hstkab.go.id';
                  setFormData({
                    ...formData, 
                    username: newUsername,
                    email: (!formData.email || formData.email.endsWith('@hstkab.go.id') || formData.email.endsWith('@hst.local')) ? autoEmail : formData.email
                  });
                }} 
                placeholder="cth: budi.h" 
                required 
              />
            </div>

            <div className="form-group">
              <label>Nama Lengkap / Panggilan (Tampilan)</label>
              <input 
                type="text" 
                value={formData.displayName} 
                onChange={e => setFormData({...formData, displayName: e.target.value})} 
                placeholder="cth: Budi Hartono" 
                required 
              />
            </div>
            
            <div className="form-group" style={{ display: editingId ? 'none' : 'block' }}>
              <label>Email (Opsional)</label>
              <input 
                type="text" 
                value={formData.email} 
                onChange={e => setFormData({...formData, email: e.target.value})} 
                placeholder="Kosongkan jika ingin pakai username untuk login" 
                required={false}
                disabled={editingId}
              />
              <p style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
                Jika kosong, sistem akan membuat email otomatis berdasarkan username.
              </p>
            </div>
            
            <div className="form-group">
              <label>{editingId ? 'Sandi Rahasia Baru (Opsional)' : 'Sandi Rahasia'}</label>
              <input 
                type="password" 
                value={formData.password} 
                onChange={e => setFormData({...formData, password: e.target.value})} 
                required={!editingId}
                minLength={editingId ? 6 : 8}
                placeholder={editingId ? 'Kosongkan jika tidak ingin mengubah sandi' : 'Minimal 8 karakter'}
              />
            </div>
            
            <div className="form-group">
              <label>Tingkatan Hak Akses</label>
              <select 
                value={formData.role} 
                onChange={e => setFormData({...formData, role: e.target.value})}
                required
              >
                <option value="" disabled>-- Pilih Hak Akses --</option>
                <option value="pembuat_surat">Pencatat Surat (Hanya Input & Booking)</option>
                <option value="admin">Administrator Biasa (Surat & Rekap)</option>
                <option value="superadmin">Superadmin (+Audit & Tambah User)</option>
              </select>
            </div>

            <div className="form-group">
              <label>Penempatan Bidang</label>
              <select 
                value={formData.bidang} 
                onChange={e => setFormData({...formData, bidang: e.target.value})}
                required
              >
                <option value="" disabled>-- Pilih Bidang --</option>
                <option value="SKE">Sekretariat (SKE)</option>
                <option value="KEU">Keuangan (KEU)</option>
                <option value="IND">Perindustrian (IND)</option>
                <option value="NAKER">Tenaga Kerja (NAKER)</option>
                <option value="KUMKM">Koperasi & UMKM (KUMKM)</option>
              </select>
            </div>

            <div style={{ display: 'flex', gap: '0.5rem', marginTop: '1rem' }}>
              <button type="submit" className="btn-primary" disabled={isSubmitting} style={{ flex: 1 }}>
                {isSubmitting ? 'Memproses...' : (editingId ? 'Simpan Perubahan' : 'Daftarkan Sistem')}
              </button>
              {editingId ? (
                <button type="button" onClick={handleCancelEdit} style={{ flex: 1, padding: '0.75rem', background: 'transparent', border: '1px solid var(--border-color)', color: 'var(--text-main)', borderRadius: '8px', cursor: 'pointer', fontWeight: '600' }}>
                  Batal
                </button>
              ) : (
                <button 
                  type="button" 
                  onClick={() => setFormData({ username: '', displayName: '', email: '', password: '', role: '', bidang: '' })} 
                  style={{ flex: '0 0 auto', padding: '0.75rem 1rem', background: 'transparent', border: '1px solid var(--border-color)', color: 'var(--text-muted)', borderRadius: '8px', cursor: 'pointer', fontSize: '0.85rem' }}
                >
                  Bersihkan
                </button>
              )}
            </div>
          </form>
        </div>

        {/* Tabel Admin */}
        <div className="card">
          <h3 style={{ borderBottom: '1px solid var(--border-color)', paddingBottom: '1rem', marginTop: 0 }}>Daftar Autorisasi Aktif</h3>
          
          {loading ? (
            <div style={{ textAlign: 'center', padding: '2rem' }}>Memuat daftar akses...</div>
          ) : users.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>Belum ada data di Collection.</div>
          ) : (
            <div className="table-container" style={{ border: '1px solid var(--border-color)', borderRadius: '8px' }}>
              <table className="table-responsive-stack" style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead style={{ backgroundColor: 'rgba(255,255,255,0.05)' }}>
                  <tr>
                    <th style={{ padding: '0.75rem 1rem', borderBottom: '1px solid var(--border-color)', textAlign: 'left' }}>Username</th>
                    <th style={{ padding: '0.75rem 1rem', borderBottom: '1px solid var(--border-color)', textAlign: 'left' }}>Email & Password</th>
                    <th style={{ padding: '0.75rem 1rem', borderBottom: '1px solid var(--border-color)', textAlign: 'left' }}>Role</th>
                    <th style={{ padding: '0.75rem 1rem', borderBottom: '1px solid var(--border-color)', textAlign: 'right' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                    {users.map((u, idx) => {
                      let rawNama = u.nama || '';
                      let rawRole = u.role || 'admin';
                      
                      let displayNama = rawNama;
                      let username = '-';
                      let email = '-';
                      let password = '••••••••';

                      // Parse format baru: nama = Username|DisplayName|Email|Password
                      if (rawNama.includes('|')) {
                        const parts = rawNama.split('|');
                        if (parts.length >= 4) {
                          username = parts[0];
                          displayNama = parts[1];
                          email = parts[2];
                          password = parts[3];
                        } else {
                          // Legacy
                          username = parts[0];
                          displayNama = parts[0];
                          email = parts[1];
                          password = parts[2];
                        }
                      }

                      let displayRole = rawRole;
                      let displayBidang = 'SKE';

                      // Parse role dan bidang
                      if (displayRole.includes('[')) {
                        const parts = displayRole.split('[');
                        displayRole = parts[0];
                        displayBidang = parts[1].replace(']', '');
                      }
                      
                      return (
                        <tr key={u.$id} style={{ borderBottom: idx < users.length - 1 ? '1px dashed rgba(255,255,255,0.05)' : 'none' }}>
                          <td data-label="Username" style={{ padding: '0.75rem 1rem' }}>
                            <div style={{ fontWeight: 'bold' }}>{displayNama}</div>
                            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>User: @{username}</div>
                          </td>
                          <td data-label="Email & Password" style={{ padding: '0.75rem 1rem' }}>
                            <div style={{ fontSize: '0.85rem' }}>{email}</div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '0.25rem' }}>
                              <span style={{ fontSize: '0.85rem', color: 'var(--primary)', fontWeight: 'mono' }}>
                                {u.showPass ? password : '••••••••'}
                              </span>
                              <button 
                                onClick={() => {
                                  const newUsers = [...users];
                                  newUsers[idx].showPass = !newUsers[idx].showPass;
                                  setUsers(newUsers);
                                }}
                                style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: 0 }}
                                title={u.showPass ? "Sembunyikan" : "Lihat Password"}
                              >
                                {u.showPass ? (
                                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg>
                                ) : (
                                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>
                                )}
                              </button>
                            </div>
                          </td>
                          <td data-label="Role" style={{ padding: '0.75rem 1rem' }}>
                            <span className="badge" style={
                              displayRole === 'superadmin' 
                                ? { backgroundColor: 'rgba(255,193,7,0.1)', color: '#ffc107', border: '1px solid #ffc107' }
                                : displayRole === 'pembuat_surat'
                                ? { backgroundColor: 'rgba(0,191,165,0.1)', color: '#00bfa5', border: '1px solid #00bfa5' }
                                : { backgroundColor: 'rgba(168,199,250,0.1)', color: 'var(--primary)', border: '1px solid var(--primary)' }
                            }>
                              {displayRole === 'pembuat_surat' ? 'PENCATAT SURAT' : displayRole.replace('_', ' ').toUpperCase()}
                            </span>
                            <span style={{ marginLeft: '0.5rem', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                              ({displayBidang})
                            </span>
                          </td>
                        <td data-label="Aksi" style={{ padding: '0.75rem 1rem', textAlign: 'right' }}>
                          <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
                            <button 
                              onClick={() => handleEdit(u)} 
                              title="Edit User"
                              style={{ background: 'rgba(168, 199, 250, 0.1)', border: '1px solid rgba(168, 199, 250, 0.2)', color: 'var(--primary)', width: '32px', height: '32px', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '8px', cursor: 'pointer', transition: 'all 0.2s' }}
                            >
                              <IconEdit />
                            </button>
                            <button 
                              onClick={() => handleDelete(u)} 
                              title="Hapus Akses"
                              style={{ background: 'rgba(242, 184, 181, 0.1)', border: '1px solid rgba(242, 184, 181, 0.2)', color: 'var(--error)', width: '32px', height: '32px', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '8px', cursor: 'pointer', transition: 'all 0.2s' }}
                            >
                              <IconTrash />
                            </button>
                          </div>
                        </td>
                    </tr>
                  );
                })}
                </tbody>
              </table>
            </div>
          )}
        </div>

      </div>
    </div>
  );
}
