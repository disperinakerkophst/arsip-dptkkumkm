'use client';
import { useState, useEffect, useRef } from 'react';
import { getList, createItem, reserveNextNoUrut, NODE_SURAT, NODE_JENIS, NODE_KLASIFIKASI } from '@/lib/firebase';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { logActivity } from '@/lib/audit';
import TujuanMultiInput from '@/components/TujuanMultiInput';

export default function SuratBaru() {
  const router = useRouter();
  const { user, role, bidang: userBidang, loading: authLoading } = useAuth();

  const [jenisOptions, setJenisOptions] = useState([]);
  const [klasifikasiOptions, setKlasifikasiOptions] = useState([]);
  const [tujuanSuggestions, setTujuanSuggestions] = useState([]);

  useEffect(() => {
    const fetchConfig = async () => {
      try {
        const [resJenis, resKlas, resSurat] = await Promise.all([
          getList(NODE_JENIS),
          getList(NODE_KLASIFIKASI),
          getList(NODE_SURAT).catch(() => [])
        ]);
        
        if (resJenis.length > 0) {
          setJenisOptions(resJenis.map(d => ({ label: `${d.label} (${d.code})`, value: d.code })));
        }
        if (resKlas.length > 0) {
          setKlasifikasiOptions(resKlas.map(d => ({ label: `${d.label} (${d.code})`, value: d.code })));
        }
        if (resSurat.length > 0) {
          const uniqueTujuan = Array.from(
            new Set(
              resSurat
                .flatMap((d) => (d.tujuanSurat || '').split(','))
                .map((s) => s.trim())
                .filter(Boolean)
            )
          ).sort((a, b) => a.localeCompare(b));
          setTujuanSuggestions(uniqueTujuan);
        }
      } catch (err) {
        console.log("Using default configuration");
      }
    };
    fetchConfig();
  }, []);

  const [formData, setFormData] = useState({
    jenisSurat: 'SK',
    tanggalSurat: '',
    tujuanSurat: '',
    perihal: '',
    pembuatSurat: '', // Akan diisi nama user
    klasifikasiSurat: '530',
    noUrut: '',
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [duplicateWarning, setDuplicateWarning] = useState('');
  const [suggestedNoUrut, setSuggestedNoUrut] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [copySuccess, setCopySuccess] = useState(false);
  const [scanning, setScanning] = useState(false);
  const scanInputRef = useRef(null);

  // Set initial date to today on mount & load last used jenis/klasifikasi
  useEffect(() => {
    const savedJenis = typeof window !== 'undefined' ? localStorage.getItem('spdo_last_jenis_surat') : null;
    const savedKlasifikasi = typeof window !== 'undefined' ? localStorage.getItem('spdo_last_klasifikasi_surat') : null;

    setFormData(prev => ({
      ...prev,
      ...(savedJenis ? { jenisSurat: savedJenis } : {}),
      ...(savedKlasifikasi ? { klasifikasiSurat: savedKlasifikasi } : {}),
      ...(user ? {
        tanggalSurat: new Date().toISOString().split('T')[0],
        pembuatSurat: user.name || ''
      } : {})
    }));
  }, [user]);

  // Auth Protection Redirect
  useEffect(() => {
    if (!authLoading && !user) {
      router.push('/login');
    }
  }, [user, authLoading, router]);

  const padZero = (num) => num.toString().padStart(3, '0');

  // Fetch next number automatically
  useEffect(() => {
    const fetchNextNumber = async () => {
      if (!formData.tanggalSurat) return;
      
      try {
        const inputYear = new Date(formData.tanggalSurat).getFullYear().toString();
        const allSurat = await getList(NODE_SURAT);

        let nextNoUrut = '001';
        
        // Find latest for the same year
        const yearDocs = allSurat.filter(doc => {
          if (!doc.tanggalSurat) return false;
          const docYear = new Date(doc.tanggalSurat).getFullYear().toString();
          return docYear === inputYear;
        });

        if (yearDocs.length > 0) {
          // Sort by noUrut numerically to find the true max
          const maxNoUrut = Math.max(...yearDocs.map(doc => parseInt(doc.noUrut || 0, 10)));
          nextNoUrut = padZero(maxNoUrut + 1);
        }

        setFormData(prev => ({ ...prev, noUrut: nextNoUrut }));
      } catch (err) {
        console.error("Error fetching next number:", err);
      }
    };

    fetchNextNumber();
  }, [formData.tanggalSurat]);

  // Validate duplicate noUrut
  useEffect(() => {
    const checkDuplicate = async () => {
      if (!formData.noUrut || !formData.tanggalSurat) {
        setDuplicateWarning('');
        return;
      }
      
      try {
        const inputYear = new Date(formData.tanggalSurat).getFullYear().toString();
        const allSurat = await getList(NODE_SURAT);

        const yearDocs = allSurat.filter(doc => doc.tanggalSurat && new Date(doc.tanggalSurat).getFullYear().toString() === inputYear);
        const isDuplicate = yearDocs.some(doc => doc.noUrut === formData.noUrut);

        if (isDuplicate) {
          const maxNoUrut = yearDocs.reduce((max, doc) => Math.max(max, parseInt(doc.noUrut || 0, 10)), 0);
          const latestSuggested = padZero(maxNoUrut + 1);
          setSuggestedNoUrut(latestSuggested);
          setDuplicateWarning(`Nomor urut ${formData.noUrut} sudah digunakan di tahun ${inputYear}! Saran nomor terbaru: ${latestSuggested}`);
        } else {
          setSuggestedNoUrut('');
          setDuplicateWarning('');
        }
      } catch (err) {
        console.error("Error checking duplicate:", err);
      }
    };

    const timeoutId = setTimeout(checkDuplicate, 500); // Debounce check
    return () => clearTimeout(timeoutId);
  }, [formData.noUrut, formData.tanggalSurat]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    if (name === 'jenisSurat' && typeof window !== 'undefined') {
      localStorage.setItem('spdo_last_jenis_surat', value);
    }
    if (name === 'klasifikasiSurat' && typeof window !== 'undefined') {
      localStorage.setItem('spdo_last_klasifikasi_surat', value);
    }
    setFormData({ ...formData, [name]: value });
  };

  const SearchableSelect = ({ name, value, options, placeholder }) => {
    const [open, setOpen] = useState(false);
    const selectedOpt = options.find(o => o.value === value);
    const [query, setQuery] = useState('');

    const filtered = options
      .filter(o => {
        if (!query.trim()) return true;
        const terms = query.toLowerCase().split(/\s+/);
        const target = `${o.label} ${o.value}`.toLowerCase();
        return terms.every(t => target.includes(t));
      })
      .sort((a, b) => {
        if (!query.trim()) return 0;
        const q = query.toLowerCase();
        const aStarts = a.label.toLowerCase().startsWith(q) || a.value.toLowerCase().startsWith(q);
        const bStarts = b.label.toLowerCase().startsWith(q) || b.value.toLowerCase().startsWith(q);
        if (aStarts && !bStarts) return -1;
        if (!aStarts && bStarts) return 1;
        return 0;
      });

    const handleSelect = (opt) => {
      handleChange({ target: { name, value: opt.value } });
      setQuery('');
      setOpen(false);
    };

    return (
      <div style={{ position: 'relative' }}>
        <input
          type="text"
          value={open ? query : (selectedOpt?.label || value || '')}
          placeholder={selectedOpt?.label || placeholder}
          onFocus={() => {
            setQuery('');
            setOpen(true);
          }}
          onBlur={() => {
            setTimeout(() => setOpen(false), 150);
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!open) setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && open && filtered.length > 0) {
              e.preventDefault();
              handleSelect(filtered[0]);
            }
          }}
          autoComplete="off"
        />
        {open && (
          <div style={{
            position: 'absolute',
            top: 'calc(100% + 4px)',
            left: 0,
            right: 0,
            maxHeight: '220px',
            overflowY: 'auto',
            background: 'var(--surface, #1e1f20)',
            border: '1px solid var(--border-color)',
            borderRadius: '10px',
            boxShadow: '0 12px 28px rgba(0, 0, 0, 0.45)',
            zIndex: 50
          }}>
            {filtered.length > 0 ? filtered.map(opt => (
              <div
                key={opt.value}
                onMouseDown={(e) => {
                  e.preventDefault();
                  handleSelect(opt);
                }}
                style={{
                  padding: '0.6rem 0.85rem',
                  cursor: 'pointer',
                  fontSize: '0.88rem',
                  background: opt.value === value ? 'rgba(168, 199, 250, 0.14)' : 'transparent',
                  color: opt.value === value ? 'var(--primary)' : 'var(--text-main)',
                  fontWeight: opt.value === value ? '700' : '400',
                  borderBottom: '1px solid rgba(255,255,255,0.04)'
                }}
              >
                {opt.label}
              </div>
            )) : (
              <div style={{ padding: '0.65rem 0.85rem', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                Tidak ada hasil yang cocok
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  const inputYear = formData.tanggalSurat ? new Date(formData.tanggalSurat).getFullYear().toString() : '....';
  const displayNoUrut = formData.noUrut || '...';
  const fullNomorSurat = `${formData.klasifikasiSurat}/${displayNoUrut}/DPTKKUMKM/${inputYear}`;

  if (authLoading || !user) {
    return <div style={{ padding: '3rem', textAlign: 'center' }}>Memverifikasi otorisasi Admin...</div>;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (duplicateWarning) {
      setError("Nomor urut sudah dipakai. Silakan gunakan nomor lain.");
      return;
    }

    setLoading(true);
    setError('');
    setSuccess('');

    try {
      if (!formData.noUrut) throw new Error("Nomor urut wajib diisi");

      // Final check for duplicates & atomic counter reservation (First-Come-First-Served)
      const inputYearFinal = new Date(formData.tanggalSurat).getFullYear().toString();
      const allSurat = await getList(NODE_SURAT);
      const yearDocsFinal = allSurat.filter(doc => doc.tanggalSurat && new Date(doc.tanggalSurat).getFullYear().toString() === inputYearFinal);
      const existingMaxNoUrut = yearDocsFinal.reduce((max, doc) => Math.max(max, parseInt(doc.noUrut || 0, 10)), 0);

      let finalNoUrut = formData.noUrut;
      const isDuplicateFinal = yearDocsFinal.some(doc => doc.noUrut === finalNoUrut);
      if (isDuplicateFinal) {
        const latestSuggested = padZero(existingMaxNoUrut + 1);
        setSuggestedNoUrut(latestSuggested);
        setDuplicateWarning(`Nomor urut ${finalNoUrut} sudah terpakai! Saran nomor terbaru: ${latestSuggested}`);
        throw new Error(`Nomor urut ${finalNoUrut} baru saja dipakai oleh user lain. Saran nomor urut terbaru yang tersedia: ${latestSuggested}.`);
      }

      if (parseInt(finalNoUrut, 10) === existingMaxNoUrut + 1) {
        const reserved = await reserveNextNoUrut(inputYearFinal, existingMaxNoUrut);
        if (reserved !== finalNoUrut) {
          setSuggestedNoUrut(reserved);
          setDuplicateWarning(`Nomor urut ${finalNoUrut} baru saja diambil oleh user lain! Saran nomor terbaru: ${reserved}`);
          throw new Error(`Nomor urut ${finalNoUrut} baru saja dipakai oleh user lain. Saran nomor urut terbaru yang tersedia: ${reserved}.`);
        }
      }

      const finalNomorSurat = `${formData.klasifikasiSurat}/${finalNoUrut}/${formData.jenisSurat}/DPTKKUMKM/${inputYearFinal}`;

      // 1. Fetch latest suratId for total count
      const maxSuratId = allSurat.reduce((max, doc) => Math.max(max, Number(doc.suratId || 0)), 0);
      const nextSuratId = maxSuratId + 1;

      // Save to Firebase Realtime Database
      await createItem(NODE_SURAT, {
        suratId: nextSuratId,
        jenisSurat: formData.jenisSurat,
        tanggalSurat: new Date(formData.tanggalSurat).toISOString(),
        nomorSurat: finalNomorSurat,
        tujuanSurat: formData.tujuanSurat,
        perihal: formData.perihal || null,
        pembuatSurat: formData.pembuatSurat,
        noUrut: finalNoUrut,
        klasifikasiSurat: formData.klasifikasiSurat,
        linkFile: null
      });

      await logActivity(user?.name, `Membuat nomor surat baru (${finalNomorSurat})`);

      setShowModal(true);
      // Remove the direct redirect, user will close modal or be redirected after delay
      setTimeout(() => {
        if (!showModal) router.push('/');
      }, 10000); // 10s auto redirect if modal left open

    } catch (err) {
      console.error(err);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(fullNomorSurat);
    setCopySuccess(true);
    setTimeout(() => setCopySuccess(false), 2000);
  };

  const compressImageFile = (file, maxSize = 1600, quality = 0.8) =>
    new Promise((resolve) => {
      if (!file.type.startsWith('image/')) {
        resolve(file);
        return;
      }
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        URL.revokeObjectURL(url);
        let { width, height } = img;
        if (width > maxSize || height > maxSize) {
          if (width > height) {
            height = Math.round((height * maxSize) / width);
            width = maxSize;
          } else {
            width = Math.round((width * maxSize) / height);
            height = maxSize;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        canvas.toBlob(
          (blob) => {
            if (blob && blob.size < file.size) {
              resolve(new File([blob], file.name.replace(/\.\w+$/, '.jpg'), { type: 'image/jpeg' }));
            } else {
              resolve(file);
            }
          },
          'image/jpeg',
          quality
        );
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve(file);
      };
      img.src = url;
    });

  const handleScanSurat = async (e) => {
    const rawFile = e.target.files?.[0];
    if (!rawFile) return;

    setScanning(true);
    setError('');
    setSuccess('');

    try {
      const file = await compressImageFile(rawFile);
      const fd = new FormData();
      fd.append('file', file);
      fd.append('jenisOptions', JSON.stringify(jenisOptions));
      fd.append('klasifikasiOptions', JSON.stringify(klasifikasiOptions));

      const res = await fetch('/api/scan-surat', {
        method: 'POST',
        body: fd,
      });
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        if (res.status === 413) {
          throw new Error('Ukuran file terlalu besar. Silakan gunakan foto/file yang lebih kecil (maks. 4 MB).');
        }
        throw new Error(`Server mengembalikan respons tidak valid (HTTP ${res.status}).`);
      }
      const result = await res.json();
      if (!res.ok || !result.success) {
        throw new Error(result.error || 'Gagal membaca isi surat.');
      }

      const d = result.data || {};
      setFormData((prev) => ({
        ...prev,
        tanggalSurat: d.tanggalSurat || prev.tanggalSurat,
        tujuanSurat: d.tujuanSurat || prev.tujuanSurat,
        perihal: d.perihal || prev.perihal,
        jenisSurat: d.jenisSurat || prev.jenisSurat,
        klasifikasiSurat: d.klasifikasiSurat || prev.klasifikasiSurat,
      }));
      setSuccess('Berhasil membaca isi surat! Silakan periksa kembali isian sebelum menyimpan.');
    } catch (err) {
      setError(err.message || 'Gagal memproses scan surat.');
    } finally {
      setScanning(false);
      e.target.value = '';
    }
  };

  return (
    <div className="main-content-inner">
      <h2 className="page-title">Penginputan Surat Baru</h2>
      
      <div className="card" style={{ marginTop: '1.5rem' }}>
        <div className="preview-number-box">
          <span>Pratinjau Nomor Surat:</span>
          <strong>{fullNomorSurat}</strong>
        </div>

        {error && <div className="alert alert-error">{error}</div>}
        {success && <div className="alert alert-success">{success}</div>}

        {/* SCAN SURAT OTOMATIS (KAMERA HP / FILE DESKTOP) */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.75rem',
            padding: '0.9rem 1.1rem',
            marginBottom: '1.25rem',
            borderRadius: '12px',
            background: 'rgba(26, 115, 232, 0.08)',
            border: '1px dashed rgba(26, 115, 232, 0.4)',
          }}
        >
          <div>
            <strong style={{ fontSize: '0.9rem', color: 'var(--primary)', display: 'block' }}>
              Scan Surat Otomatis
            </strong>
            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              Foto surat (kamera HP) atau pilih file gambar/PDF (desktop) untuk mengisi form otomatis.
            </span>
          </div>
          <input
            ref={scanInputRef}
            type="file"
            accept="image/*,.pdf"
            capture="environment"
            onChange={handleScanSurat}
            style={{ display: 'none' }}
          />
          <button
            type="button"
            disabled={scanning}
            onClick={() => scanInputRef.current?.click()}
            className="btn-primary"
            style={{ width: 'auto', padding: '0.55rem 1.1rem', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
              <circle cx="12" cy="13" r="4" />
            </svg>
            {scanning ? 'Membaca Surat...' : 'Scan / Pilih File'}
          </button>
        </div>
        
        <form onSubmit={handleSubmit}>
          <div className="form-row-grid">
            <div className="form-group">
              <label>Tanggal Surat *</label>
              <input 
                type="date" 
                name="tanggalSurat" 
                value={formData.tanggalSurat} 
                onChange={handleChange} 
                onClick={(e) => e.currentTarget.showPicker?.()}
                style={{ cursor: 'pointer' }}
                required
                suppressHydrationWarning
              />
            </div>
            <div className="form-group">
              <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                <span>Nomor Urut *</span>
                <span style={{ fontSize: '0.68rem', fontWeight: '700', padding: '0.12rem 0.45rem', borderRadius: '999px', background: 'rgba(26, 115, 232, 0.12)', color: 'var(--primary)' }}>
                  Otomatis • Bisa Diedit
                </span>
              </label>
              <input 
                type="text" 
                name="noUrut" 
                className={duplicateWarning ? '' : 'input-auto-number'}
                value={formData.noUrut} 
                onChange={handleChange} 
                placeholder="001"
                required
                style={
                  duplicateWarning
                    ? { borderColor: '#ff4444', backgroundColor: 'rgba(255,68,68,0.1)', fontWeight: '700' }
                    : { borderColor: 'rgba(26, 115, 232, 0.38)', backgroundColor: 'rgba(26, 115, 232, 0.08)', color: 'var(--primary)', fontWeight: '700' }
                }
                suppressHydrationWarning
              />
              <small style={{ fontSize: '0.7rem', color: 'var(--text-muted)', display: 'block', marginTop: '0.25rem' }}>
                Nomor urut otomatis disesuaikan berdasarkan data terakhir di tahun ini.
              </small>
              {duplicateWarning && (
                <div style={{ color: '#ff4444', fontSize: '0.8rem', marginTop: '0.3rem', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <span>⚠️ {duplicateWarning}</span>
                  {suggestedNoUrut && (
                    <button
                      type="button"
                      onClick={() => {
                        setFormData(prev => ({ ...prev, noUrut: suggestedNoUrut }));
                        setDuplicateWarning('');
                        setSuggestedNoUrut('');
                        setError('');
                      }}
                      style={{
                        padding: '0.2rem 0.6rem',
                        borderRadius: '6px',
                        border: '1px solid var(--primary)',
                        background: 'rgba(26, 115, 232, 0.12)',
                        color: 'var(--primary)',
                        fontSize: '0.75rem',
                        fontWeight: '700',
                        cursor: 'pointer',
                      }}
                    >
                      Pakai Nomor {suggestedNoUrut}
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="form-row-grid">
            <div className="form-group">
              <label>Jenis Surat</label>
              <SearchableSelect
                name="jenisSurat"
                value={formData.jenisSurat}
                options={jenisOptions}
                placeholder="Ketik atau cari jenis surat..."
              />
            </div>
            <div className="form-group">
              <label>Klasifikasi Surat</label>
              <SearchableSelect
                name="klasifikasiSurat"
                value={formData.klasifikasiSurat}
                options={klasifikasiOptions}
                placeholder="Ketik atau cari klasifikasi surat..."
              />
            </div>
          </div>

          <div className="form-row-grid">
            <div className="form-group">
              <label>Identitas Pembuat (Otomatis)</label>
              <input 
                type="text" 
                name="pembuatSurat" 
                value={formData.pembuatSurat} 
                disabled
                style={{ backgroundColor: 'rgba(255,255,255,0.05)', cursor: 'not-allowed', color: 'var(--primary)', fontWeight: 'bold' }}
                suppressHydrationWarning
              />
            </div>

            <div className="form-group">
              <label>Tujuan Surat *</label>
              <TujuanMultiInput
                value={formData.tujuanSurat}
                onChange={(val) => setFormData({ ...formData, tujuanSurat: val })}
                suggestions={tujuanSuggestions}
                required
              />
            </div>
          </div>

          <div className="form-group">
            <label>Perihal</label>
            <textarea 
              name="perihal" 
              value={formData.perihal} 
              onChange={handleChange} 
              placeholder="Perihal surat"
              rows="3"
            />
          </div>

          <button type="submit" className="btn-primary" disabled={loading} style={{ width: '100%', marginTop: '1rem', backgroundColor: 'var(--primary)', color: '#000' }}>
            {loading ? 'Menyimpan...' : 'Simpan & Terbitkan Nomor'}
          </button>
        </form>
      </div>

      {/* SUCCESS MODAL */}
      {showModal && (
        <div className="modal-overlay">
          <div className="modal-content">
            <div className="modal-icon">
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="20 6 9 17 4 12"></polyline>
              </svg>
            </div>
            <h3 className="modal-title" style={{ color: 'var(--text-main)' }}>Nomor Surat Berhasil Diterbitkan!</h3>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>
              Nomor surat Anda telah berhasil di-input ke sistem.
            </p>
            
            <div
              style={{
                marginBottom: '1.5rem',
                padding: '1rem 1.25rem',
                borderRadius: '12px',
                background: 'rgba(26, 115, 232, 0.08)',
                border: '1px solid var(--border-color)',
              }}
            >
              <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '0.4rem', display: 'block', fontWeight: '600' }}>
                Nomor Surat Resmi:
              </span>
              <span className="modal-number" style={{ color: 'var(--primary)', fontWeight: '700' }}>{fullNomorSurat}</span>
            </div>

            <div className="modal-actions">
              <button className="btn-copy" onClick={handleCopy}>
                {copySuccess ? (
                  <>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>
                    Tersalin!
                  </>
                ) : (
                  <>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
                    Salin Nomor Surat
                  </>
                )}
              </button>
              <button className="btn-close-modal" onClick={() => router.push('/')}>
                Kembali ke Beranda
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
