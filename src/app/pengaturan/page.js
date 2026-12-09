'use client';
import { useState, useEffect } from 'react';
import { getList, createItem, deleteItem, formatExportTimestamp, NODE_JENIS, NODE_KLASIFIKASI, NODE_SURAT, NODE_AUDIT, NODE_USERS } from '@/lib/firebase';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { logActivity } from '@/lib/audit';

export default function Pengaturan() {
  const { user, role, loading: authLoading } = useAuth();
  const router = useRouter();
  const [jenisList, setJenisList] = useState([]);
  const [klasifikasiList, setKlasifikasiList] = useState([]);
  const [loading, setLoading] = useState(true);
  
  // States for new item forms
  const [newJenis, setNewJenis] = useState({ label: '', code: '' });
  const [newKlasifikasi, setNewKlasifikasi] = useState({ label: '', code: '' });
  
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [backingUp, setBackingUp] = useState(false);

  // States for Bulk Import & Preview (Jenis & Klasifikasi)
  const [activeBulkTarget, setActiveBulkTarget] = useState(null); // null | 'jenis' | 'klasifikasi'
  const [bulkText, setBulkText] = useState('');
  const [previewRows, setPreviewRows] = useState([]);
  const [duplicateMode, setDuplicateMode] = useState('skip'); // 'skip' | 'overwrite'
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState('');

  // Pagination states
  const ITEMS_PER_PAGE = 10;
  const [jenisPage, setJenisPage] = useState(1);
  const [klasPage, setKlasPage] = useState(1);

  useEffect(() => {
    if (!authLoading && (!user || role !== 'superadmin')) {
      router.push('/');
    }
  }, [user, role, authLoading, router]);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [resJenis, resKlas] = await Promise.all([
        getList(NODE_JENIS),
        getList(NODE_KLASIFIKASI)
      ]);
      setJenisList(resJenis);
      setKlasifikasiList(resKlas);
    } catch (err) {
      console.error("Gagal memuat data pengaturan:", err);
      // Don't show error if node doesn't exist yet, just keep empty arrays
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user && role === 'superadmin') {
      fetchData();
    }
  }, [user, role]);

  const handleAddJenis = async (e) => {
    e.preventDefault();
    if (!newJenis.label || !newJenis.code) return;
    try {
      await createItem(NODE_JENIS, {
        label: newJenis.label,
        code: newJenis.code
      });
      await logActivity(user.name, `Menambahkan jenis surat baru: ${newJenis.label} (${newJenis.code})`);
      setNewJenis({ label: '', code: '' });
      setSuccess("Jenis surat berhasil ditambahkan");
      fetchData();
    } catch (err) {
      setError("Gagal menambah: " + err.message);
    }
  };

  const handleAddKlasifikasi = async (e) => {
    e.preventDefault();
    if (!newKlasifikasi.label || !newKlasifikasi.code) return;
    try {
      await createItem(NODE_KLASIFIKASI, {
        label: newKlasifikasi.label,
        code: newKlasifikasi.code
      });
      await logActivity(user.name, `Menambahkan klasifikasi baru: ${newKlasifikasi.label} (${newKlasifikasi.code})`);
      setNewKlasifikasi({ label: '', code: '' });
      setSuccess("Klasifikasi berhasil ditambahkan");
      fetchData();
    } catch (err) {
      setError("Gagal menambah: " + err.message);
    }
  };

  const handleDelete = async (nodePath, docId, label) => {
    if (!window.confirm(`Hapus ${label}?`)) return;
    try {
      await deleteItem(nodePath, docId);
      await logActivity(user.name, `Menghapus item pengaturan: ${label}`);
      setSuccess(`${label} berhasil dihapus`);
      fetchData();
    } catch (err) {
      setError("Gagal menghapus: " + err.message);
    }
  };

  const handleBackupDatabase = async () => {
    setBackingUp(true);
    setError('');
    setSuccess('');
    try {
      const [surat, jenis, klasifikasi, auditLogs, users] = await Promise.all([
        getList(NODE_SURAT),
        getList(NODE_JENIS),
        getList(NODE_KLASIFIKASI),
        getList(NODE_AUDIT),
        getList(NODE_USERS),
      ]);

      const backupPayload = {
        exportedAt: new Date().toISOString(),
        data: { surat, jenis_surat: jenis, klasifikasi_surat: klasifikasi, auditLogs, users },
      };

      const blob = new Blob([JSON.stringify(backupPayload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Backup_SPDO_${formatExportTimestamp()}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);

      await logActivity(user.name, 'Mengunduh backup database JSON');
      setSuccess('Backup database JSON berhasil diunduh.');
    } catch (err) {
      setError('Gagal membuat backup: ' + err.message);
    } finally {
      setBackingUp(false);
    }
  };

  const getTargetConfig = (target) => (
    target === 'jenis'
      ? {
          list: jenisList,
          node: NODE_JENIS,
          filename: 'Jenis_Surat.xls',
          templateName: 'Template_Jenis_Surat.csv',
          sampleCsv: 'Label,Kode\nSurat Keputusan,SK\nSurat Tugas,ST\n',
          logLabel: 'jenis surat',
        }
      : {
          list: klasifikasiList,
          node: NODE_KLASIFIKASI,
          filename: 'Klasifikasi_Surat.xls',
          templateName: 'Template_Klasifikasi_Surat.csv',
          sampleCsv: 'Label,Kode\nKepegawaian,800\nKeuangan,900\n',
          logLabel: 'klasifikasi surat',
        }
  );

  const handleExportExcel = (target) => {
    const { list, filename } = getTargetConfig(target);
    const escapeHtml = (val) => String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

    const rowsHtml = list.length > 0
      ? list.map((k) => `
          <tr>
            <td>${escapeHtml(k.label)}</td>
            <td style="mso-number-format:'\\@';">${escapeHtml(k.code)}</td>
          </tr>
        `).join('')
      : '<tr><td colspan="2">Belum ada data</td></tr>';

    const html = `
      <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
      <head><meta charset="utf-8" /></head>
      <body>
        <table border="1" style="border-collapse:collapse;">
          <thead>
            <tr>
              <th style="background:#2c3e50;color:#fff;">Label</th>
              <th style="background:#2c3e50;color:#fff;">Kode</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </body>
      </html>
    `;

    const blob = new Blob(['\ufeff', html], { type: 'application/vnd.ms-excel;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleDownloadTemplateCSV = (target) => {
    const { sampleCsv, templateName } = getTargetConfig(target);
    const blob = new Blob(['\ufeff', sampleCsv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = templateName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const parseAndValidateBulk = (rawText, target = activeBulkTarget) => {
    setBulkText(rawText);
    const lines = rawText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    if (lines.length === 0) {
      setPreviewRows([]);
      return;
    }

    const { list } = getTargetConfig(target);
    const existingCodes = new Set(list.map(k => String(k.code || '').trim().toLowerCase()));
    const seenInFile = new Set();
    const parsed = [];

    lines.forEach((line, idx) => {
      const parts = line.includes('\t')
        ? line.split('\t')
        : line.includes(';')
          ? line.split(';')
          : line.split(',');

      const label = (parts[0] || '').replace(/^"|"$/g, '').trim();
      const code = (parts[1] || '').replace(/^"|"$/g, '').trim();

      if (idx === 0 && label.toLowerCase() === 'label' && (code.toLowerCase() === 'kode' || code.toLowerCase() === 'code')) {
        return;
      }

      let status = 'valid';
      let reason = 'Siap disimpan';

      if (!label || !code) {
        status = 'error';
        reason = !code && !label ? 'Label & Kode kosong' : !code ? 'Kode kosong' : 'Label kosong';
      } else {
        const normCode = code.toLowerCase();
        if (seenInFile.has(normCode)) {
          status = 'duplicate';
          reason = 'Duplikat di dalam file';
        } else if (existingCodes.has(normCode)) {
          status = 'duplicate';
          reason = 'Kode sudah ada di database';
        }
        seenInFile.add(normCode);
      }

      parsed.push({ rowNum: idx + 1, label, code, status, reason });
    });

    setPreviewRows(parsed);
  };

  const loadSheetJS = () => new Promise((resolve, reject) => {
    if (typeof window !== 'undefined' && window.XLSX) return resolve(window.XLSX);
    const script = document.createElement('script');
    script.src = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';
    script.onload = () => resolve(window.XLSX);
    script.onerror = () => reject(new Error('Gagal memuat library pembaca Excel.'));
    document.head.appendChild(script);
  });

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const ext = file.name.split('.').pop()?.toLowerCase();

    if (ext === 'xlsx' || ext === 'xls') {
      try {
        const XLSX = await loadSheetJS();
        const buffer = await file.arrayBuffer();
        const workbook = XLSX.read(buffer, { type: 'array' });
        const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json(firstSheet, { header: 1, defval: '' });
        const tsvText = rows
          .filter(r => Array.isArray(r) && r.some(cell => String(cell).trim() !== ''))
          .map(r => `${String(r[0] ?? '').trim()}\t${String(r[1] ?? '').trim()}`)
          .join('\n');
        parseAndValidateBulk(tsvText);
      } catch (err) {
        console.error(err);
        setError('Gagal membaca file Excel. Pastikan format .xlsx/.xls valid.');
      }
      return;
    }

    const reader = new FileReader();
    reader.onload = (ev) => {
      parseAndValidateBulk(String(ev.target?.result || ''));
    };
    reader.readAsText(file);
  };

  const handleBulkSave = async () => {
    const rowsToSave = previewRows.filter(r =>
      r.status === 'valid' || (duplicateMode === 'overwrite' && r.status === 'duplicate' && r.label && r.code)
    );
    if (rowsToSave.length === 0 || !activeBulkTarget) return;

    const { node, logLabel } = getTargetConfig(activeBulkTarget);
    setImporting(true);
    setError('');
    setSuccess('');
    const BATCH_SIZE = 50;
    const totalBatches = Math.ceil(rowsToSave.length / BATCH_SIZE);

    try {
      for (let i = 0; i < totalBatches; i++) {
        setImportProgress(`Menyimpan batch ${i + 1} dari ${totalBatches}...`);
        const chunk = rowsToSave.slice(i * BATCH_SIZE, (i + 1) * BATCH_SIZE);
        await Promise.all(
          chunk.map(row => createItem(node, { label: row.label, code: row.code }))
        );
      }

      await logActivity(user.name, `Import masif ${rowsToSave.length} ${logLabel}`);
      setSuccess(`Berhasil mengimpor ${rowsToSave.length} ${logLabel}!`);
      setBulkText('');
      setPreviewRows([]);
      setActiveBulkTarget(null);
      await fetchData();
    } catch (err) {
      console.error(err);
      setError('Terjadi kesalahan saat menyimpan sebagian data. Silakan cek kembali.');
    } finally {
      setImporting(false);
      setImportProgress('');
    }
  };

  const validCount = previewRows.filter(r => r.status === 'valid').length;
  const dupCount = previewRows.filter(r => r.status === 'duplicate').length;
  const errCount = previewRows.filter(r => r.status === 'error').length;

  const totalJenisPages = Math.max(1, Math.ceil(jenisList.length / ITEMS_PER_PAGE));
  const paginatedJenis = jenisList.slice((jenisPage - 1) * ITEMS_PER_PAGE, jenisPage * ITEMS_PER_PAGE);

  const totalKlasPages = Math.max(1, Math.ceil(klasifikasiList.length / ITEMS_PER_PAGE));
  const paginatedKlas = klasifikasiList.slice((klasPage - 1) * ITEMS_PER_PAGE, klasPage * ITEMS_PER_PAGE);

  const renderPagination = (currentPage, setPage, totalItems, totalPages) => {
    if (totalItems <= ITEMS_PER_PAGE) return null;
    return (
      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginTop: '1rem',
        paddingTop: '0.85rem',
        borderTop: '1px solid rgba(255,255,255,0.08)',
        fontSize: '0.82rem',
        gap: '0.5rem',
        flexWrap: 'wrap'
      }}>
        <span style={{ color: 'var(--text-muted)' }}>
          Total <strong>{totalItems}</strong> data
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <button
            type="button"
            disabled={currentPage <= 1}
            onClick={() => setPage(p => Math.max(1, p - 1))}
            className="btn-outline"
            style={{ padding: '0.3rem 0.65rem', fontSize: '0.78rem', borderRadius: '6px' }}
          >
            Prev
          </button>
          <span style={{ fontWeight: '600', color: 'var(--primary)' }}>
            {currentPage} / {totalPages}
          </span>
          <button
            type="button"
            disabled={currentPage >= totalPages}
            onClick={() => setPage(p => Math.min(totalPages, p + 1))}
            className="btn-outline"
            style={{ padding: '0.3rem 0.65rem', fontSize: '0.78rem', borderRadius: '6px' }}
          >
            Next
          </button>
        </div>
      </div>
    );
  };

  const toggleBulkTarget = (target) => {
    if (activeBulkTarget === target) {
      setActiveBulkTarget(null);
    } else {
      setActiveBulkTarget(target);
      setBulkText('');
      setPreviewRows([]);
      setImportProgress('');
    }
  };

  const renderBulkPanel = (target) => {
    if (activeBulkTarget !== target) return null;
    return (
      <div style={{
        background: 'rgba(255,255,255,0.03)',
        border: '1px solid var(--border-color)',
        borderRadius: '12px',
        padding: '1.25rem',
        marginBottom: '1.5rem'
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.75rem' }}>
          <strong style={{ fontSize: '0.95rem', color: 'var(--primary)' }}>Import Masif & Validasi Data</strong>
          <button
            type="button"
            onClick={() => handleDownloadTemplateCSV(target)}
            style={{ background: 'transparent', border: '1px solid var(--border-color)', color: 'var(--text-main)', padding: '0.3rem 0.65rem', borderRadius: '6px', fontSize: '0.75rem', cursor: 'pointer' }}
          >
            Unduh Template CSV
          </button>
        </div>

        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center', marginBottom: '0.75rem' }}>
          <input
            type="file"
            accept=".csv,.txt,.xlsx,.xls"
            onChange={handleFileUpload}
            style={{ fontSize: '0.8rem' }}
          />
          <select
            value={duplicateMode}
            onChange={(e) => setDuplicateMode(e.target.value)}
            style={{ padding: '0.35rem 0.6rem', borderRadius: '6px', fontSize: '0.8rem', background: 'rgba(0,0,0,0.25)', color: 'var(--text-main)', border: '1px solid var(--border-color)' }}
          >
            <option value="skip">Duplikat: Lewati</option>
            <option value="overwrite">Duplikat: Tetap Simpan</option>
          </select>
        </div>

        <textarea
          rows={4}
          placeholder="Atau copy-paste langsung dari Excel (kolom Label dan Kode dipisah Tab/Koma)..."
          value={bulkText}
          onChange={(e) => parseAndValidateBulk(e.target.value, target)}
          style={{ width: '100%', padding: '0.65rem', borderRadius: '8px', background: 'rgba(0,0,0,0.2)', border: '1px solid var(--border-color)', color: 'var(--text-main)', fontSize: '0.82rem', marginBottom: '0.75rem' }}
        />

        {previewRows.length > 0 && (
          <>
            <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', marginBottom: '0.75rem', fontSize: '0.78rem' }}>
              <span style={{ padding: '0.2rem 0.6rem', borderRadius: '6px', background: 'rgba(255,255,255,0.08)' }}>Total: <strong>{previewRows.length}</strong></span>
              <span style={{ padding: '0.2rem 0.6rem', borderRadius: '6px', background: 'rgba(109, 213, 140, 0.15)', color: '#6DD58C' }}>Valid: <strong>{validCount}</strong></span>
              <span style={{ padding: '0.2rem 0.6rem', borderRadius: '6px', background: 'rgba(255, 193, 7, 0.15)', color: '#ffc107' }}>Duplikat: <strong>{dupCount}</strong></span>
              <span style={{ padding: '0.2rem 0.6rem', borderRadius: '6px', background: 'rgba(242, 139, 130, 0.15)', color: '#F28B82' }}>Error: <strong>{errCount}</strong></span>
            </div>

            <div style={{ maxHeight: '220px', overflowY: 'auto', border: '1px solid var(--border-color)', borderRadius: '8px', marginBottom: '0.75rem' }}>
              <table style={{ width: '100%', fontSize: '0.8rem', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ background: 'rgba(255,255,255,0.04)' }}>
                    <th style={{ padding: '0.5rem', textAlign: 'left' }}>Baris</th>
                    <th style={{ padding: '0.5rem', textAlign: 'left' }}>Label</th>
                    <th style={{ padding: '0.5rem', textAlign: 'left' }}>Kode</th>
                    <th style={{ padding: '0.5rem', textAlign: 'left' }}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {previewRows.map((r, i) => (
                    <tr key={i} style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }}>
                      <td style={{ padding: '0.45rem 0.5rem' }}>{r.rowNum}</td>
                      <td style={{ padding: '0.45rem 0.5rem' }}>{r.label || <em style={{ color: '#F28B82' }}>(kosong)</em>}</td>
                      <td style={{ padding: '0.45rem 0.5rem' }}>{r.code || <em style={{ color: '#F28B82' }}>(kosong)</em>}</td>
                      <td style={{ padding: '0.45rem 0.5rem' }}>
                        <span style={{
                          padding: '0.15rem 0.5rem',
                          borderRadius: '6px',
                          fontSize: '0.72rem',
                          fontWeight: '600',
                          background: r.status === 'valid' ? 'rgba(109, 213, 140, 0.15)' : r.status === 'duplicate' ? 'rgba(255, 193, 7, 0.15)' : 'rgba(242, 139, 130, 0.15)',
                          color: r.status === 'valid' ? '#6DD58C' : r.status === 'duplicate' ? '#ffc107' : '#F28B82'
                        }}>
                          {r.reason}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.8rem', color: 'var(--primary)' }}>{importProgress}</span>
              <button
                type="button"
                disabled={importing || (validCount === 0 && !(duplicateMode === 'overwrite' && dupCount > 0))}
                onClick={handleBulkSave}
                className="btn-primary"
                style={{ padding: '0.5rem 1rem', fontSize: '0.85rem', borderRadius: '8px' }}
              >
                {importing ? 'Menyimpan...' : `Simpan ${duplicateMode === 'overwrite' ? validCount + dupCount : validCount} Data Valid`}
              </button>
            </div>
          </>
        )}
      </div>
    );
  };
  
  const IconTrash = () => (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="3 6 5 6 21 6"></polyline>
      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
    </svg>
  );

  if (authLoading || !user || role !== 'superadmin') {
    return <div style={{ padding: '3rem', textAlign: 'center' }}>Memverifikasi otorisasi...</div>;
  }

  return (
    <div className="main-content-inner">
      <div style={{ marginBottom: '2rem' }}>
        <h2 style={{ fontSize: '1.8rem', fontWeight: '800', marginBottom: '0.5rem', background: 'var(--gradient-accent)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
          Pengaturan Koleksi
        </h2>
        <p style={{ color: 'var(--text-muted)' }}>Kelola data master Jenis Surat dan Klasifikasi yang digunakan dalam penomoran.</p>
      </div>

      {error && <div className="alert alert-error" style={{ marginBottom: '1.5rem' }}>{error}</div>}
      {success && <div className="alert alert-success" style={{ marginBottom: '1.5rem' }}>{success}</div>}

      {/* BACKUP DATABASE 1-KLIK */}
      <div className="card" style={{ padding: '1.5rem 2rem', marginBottom: '2rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h3 style={{ margin: '0 0 0.25rem 0' }}>Backup Database (JSON)</h3>
          <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-muted)' }}>
            Unduh salinan lengkap data surat, jenis, klasifikasi, audit log, dan pengguna dari Firebase Realtime Database.
          </p>
        </div>
        <button
          type="button"
          onClick={handleBackupDatabase}
          disabled={backingUp}
          className="btn-primary"
          style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', width: 'auto', padding: '0.65rem 1.25rem' }}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="7 10 12 15 17 10" />
            <line x1="12" y1="15" x2="12" y2="3" />
          </svg>
          {backingUp ? 'Menyiapkan Backup...' : 'Unduh Backup JSON'}
        </button>
      </div>

      <div className="stack-on-mobile" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '2rem' }}>
        
        {/* JENIS SURAT */}
        <div className="card" style={{ padding: '2rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', borderBottom: '1px solid rgba(255,255,255,0.1)', paddingBottom: '1rem', marginBottom: '1.5rem' }}>
            <h3 style={{ margin: 0 }}>Daftar Jenis Surat</h3>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => handleExportExcel('jenis')}
                className="btn-outline"
                style={{ padding: '0.4rem 0.75rem', fontSize: '0.8rem', borderRadius: '8px' }}
              >
                Export Excel
              </button>
              <button
                type="button"
                onClick={() => toggleBulkTarget('jenis')}
                className="btn-primary"
                style={{ padding: '0.4rem 0.75rem', fontSize: '0.8rem', borderRadius: '8px' }}
              >
                {activeBulkTarget === 'jenis' ? 'Tutup Import Masif' : 'Import Masif'}
              </button>
            </div>
          </div>

          {renderBulkPanel('jenis')}
          
          <form onSubmit={handleAddJenis} className="stack-on-mobile" style={{ display: 'grid', gridTemplateColumns: '1fr 80px 100px', gap: '0.5rem', marginBottom: '1.5rem' }}>
            <input 
              type="text" 
              placeholder="Label (e.g. Surat Keputusan)" 
              value={newJenis.label} 
              onChange={e => setNewJenis({...newJenis, label: e.target.value})}
              required
            />
            <input 
              type="text" 
              placeholder="Kode" 
              value={newJenis.code} 
              onChange={e => setNewJenis({...newJenis, code: e.target.value})}
              required
            />
            <button type="submit" className="btn-primary" style={{ padding: '0.5rem' }}>Tambah</button>
          </form>

          <table style={{ background: 'transparent' }}>
            <thead>
              <tr>
                <th>Label</th>
                <th style={{ width: '80px' }}>Kode</th>
                <th style={{ width: '50px' }}>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {paginatedJenis.length > 0 ? paginatedJenis.map(j => (
                <tr key={j.$id}>
                  <td>{j.label}</td>
                  <td><span className="badge">{j.code}</span></td>
                  <td>
                    <button 
                      onClick={() => handleDelete(NODE_JENIS, j.$id, j.label)} 
                      title="Hapus"
                      style={{ background: 'rgba(242, 184, 181, 0.1)', border: '1px solid rgba(242, 184, 181, 0.2)', color: 'var(--error)', width: '30px', height: '30px', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '6px', cursor: 'pointer', transition: 'all 0.2s' }}
                    >
                      <IconTrash />
                    </button>
                  </td>
                </tr>
              )) : (
                <tr><td colSpan="3" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>Belum ada data.</td></tr>
              )}
            </tbody>
          </table>
          {renderPagination(jenisPage, setJenisPage, jenisList.length, totalJenisPages)}
        </div>

        {/* KLASIFIKASI SURAT */}
        <div className="card" style={{ padding: '2rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', borderBottom: '1px solid rgba(255,255,255,0.1)', paddingBottom: '1rem', marginBottom: '1.5rem' }}>
            <h3 style={{ margin: 0 }}>Daftar Klasifikasi Surat</h3>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => handleExportExcel('klasifikasi')}
                className="btn-outline"
                style={{ padding: '0.4rem 0.75rem', fontSize: '0.8rem', borderRadius: '8px' }}
              >
                Export Excel
              </button>
              <button
                type="button"
                onClick={() => toggleBulkTarget('klasifikasi')}
                className="btn-primary"
                style={{ padding: '0.4rem 0.75rem', fontSize: '0.8rem', borderRadius: '8px' }}
              >
                {activeBulkTarget === 'klasifikasi' ? 'Tutup Import Masif' : 'Import Masif'}
              </button>
            </div>
          </div>

          {renderBulkPanel('klasifikasi')}
          
          <form onSubmit={handleAddKlasifikasi} className="stack-on-mobile" style={{ display: 'grid', gridTemplateColumns: '1fr 80px 100px', gap: '0.5rem', marginBottom: '1.5rem' }}>
            <input 
              type="text" 
              placeholder="Label (e.g. Kepegawaian)" 
              value={newKlasifikasi.label} 
              onChange={e => setNewKlasifikasi({...newKlasifikasi, label: e.target.value})}
              required
            />
            <input 
              type="text" 
              placeholder="Kode" 
              value={newKlasifikasi.code} 
              onChange={e => setNewKlasifikasi({...newKlasifikasi, code: e.target.value})}
              required
            />
            <button type="submit" className="btn-primary" style={{ padding: '0.5rem' }}>Tambah</button>
          </form>

          <table style={{ background: 'transparent' }}>
            <thead>
              <tr>
                <th>Label</th>
                <th style={{ width: '80px' }}>Kode</th>
                <th style={{ width: '50px' }}>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {paginatedKlas.length > 0 ? paginatedKlas.map(k => (
                <tr key={k.$id}>
                  <td>{k.label}</td>
                  <td><span className="badge" style={{ background: 'rgba(255, 193, 7, 0.1)', color: '#ffc107' }}>{k.code}</span></td>
                  <td>
                    <button 
                      onClick={() => handleDelete(NODE_KLASIFIKASI, k.$id, k.label)} 
                      title="Hapus"
                      style={{ background: 'rgba(242, 184, 181, 0.1)', border: '1px solid rgba(242, 184, 181, 0.2)', color: 'var(--error)', width: '30px', height: '30px', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '6px', cursor: 'pointer', transition: 'all 0.2s' }}
                    >
                      <IconTrash />
                    </button>
                  </td>
                </tr>
              )) : (
                <tr><td colSpan="3" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>Belum ada data.</td></tr>
              )}
            </tbody>
          </table>
          {renderPagination(klasPage, setKlasPage, klasifikasiList.length, totalKlasPages)}
        </div>

      </div>
    </div>
  );
}
