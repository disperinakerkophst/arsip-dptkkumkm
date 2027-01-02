'use client';
import { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { getList, updateOwnPassword, NODE_SURAT, NODE_JENIS } from '@/lib/firebase';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
} from 'recharts';

const PROGRESS_COLORS = ['#14b8a6', '#2563eb', '#f97316', '#8b5cf6', '#0ea5e9'];
const STOP_WORDS = new Set([
  'dan', 'atau', 'yang', 'untuk', 'pada', 'dari', 'dalam', 'ke', 'di', 'ini',
  'itu', 'tentang', 'hal', 'surat', 'nomor', 'tahun', 'kabupaten', 'hulu',
  'sungai', 'tengah', 'dinas', 'kepada', 'yth', 'dengan', 'atas', 'oleh',
]);

export default function ProfilPage() {
  const { user, role, loading: authLoading } = useAuth();
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [mySurats, setMySurats] = useState([]);
  const [jenisMap, setJenisMap] = useState({});
  const [chartRange, setChartRange] = useState('6');
  const [activeTab, setActiveTab] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [showPassModal, setShowPassModal] = useState(false);
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [passError, setPassError] = useState('');
  const [passSuccess, setPassSuccess] = useState('');
  const [savingPass, setSavingPass] = useState(false);

  useEffect(() => {
    if (!authLoading && !user) {
      router.push('/login');
    }
  }, [user, authLoading, router]);

  useEffect(() => {
    const fetchProfileData = async () => {
      if (!user) return;
      setLoading(true);
      try {
        const [allSurats, allJenis] = await Promise.all([
          getList(NODE_SURAT),
          getList(NODE_JENIS),
        ]);

        const jMap = {};
        allJenis.forEach((j) => {
          jMap[j.code] = j.label;
        });
        setJenisMap(jMap);

        const userNameLower = (user.name || '').trim().toLowerCase();
        const mine = allSurats
          .filter((doc) => (doc.pembuatSurat || '').trim().toLowerCase() === userNameLower)
          .sort((a, b) => {
            const tA = new Date(a.tanggalSurat || a.$createdAt || 0).getTime();
            const tB = new Date(b.tanggalSurat || b.$createdAt || 0).getTime();
            if (tB !== tA) return tB - tA;
            return (b.noUrut || 0) - (a.noUrut || 0);
          });

        setMySurats(mine);
      } catch (err) {
        console.error('Gagal memuat profil bidang:', err);
      } finally {
        setLoading(false);
      }
    };

    if (user) {
      fetchProfileData();
    }
  }, [user]);

  const analytics = useMemo(() => {
    const now = new Date();
    const curYear = now.getFullYear();
    const curMonth = now.getMonth();
    const prevDate = new Date(curYear, curMonth - 1, 1);
    const prevYear = prevDate.getFullYear();
    const prevMonth = prevDate.getMonth();

    let bulanIni = 0;
    let bulanLalu = 0;
    const jenisCounts = {};
    const tujuanCounts = {};
    const keywordCounts = {};

    mySurats.forEach((doc) => {
      if (doc.tanggalSurat) {
        const d = new Date(doc.tanggalSurat);
        if (!isNaN(d.getTime())) {
          if (d.getFullYear() === curYear && d.getMonth() === curMonth) bulanIni += 1;
          if (d.getFullYear() === prevYear && d.getMonth() === prevMonth) bulanLalu += 1;
        }
      }

      const jCode = doc.jenisSurat || 'Lainnya';
      jenisCounts[jCode] = (jenisCounts[jCode] || 0) + 1;

      if (doc.tujuanSurat) {
        doc.tujuanSurat
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
          .forEach((t) => {
            tujuanCounts[t] = (tujuanCounts[t] || 0) + 1;
          });
      }

      if (doc.perihal) {
        doc.perihal
          .toLowerCase()
          .replace(/[^a-z0-9\s]/g, ' ')
          .split(/\s+/)
          .filter((w) => w.length >= 4 && !STOP_WORDS.has(w))
          .forEach((w) => {
            keywordCounts[w] = (keywordCounts[w] || 0) + 1;
          });
      }
    });

    const total = mySurats.length;
    const pctDiff =
      bulanLalu === 0
        ? bulanIni > 0
          ? '+100%'
          : '0%'
        : `${bulanIni >= bulanLalu ? '+' : ''}${Math.round(((bulanIni - bulanLalu) / bulanLalu) * 100)}%`;

    const sortedJenis = Object.keys(jenisCounts)
      .map((code) => ({
        code,
        label: jenisMap[code] || code,
        count: jenisCounts[code],
        pct: total > 0 ? Math.round((jenisCounts[code] / total) * 100) : 0,
      }))
      .sort((a, b) => b.count - a.count);

    const topJenis = sortedJenis[0] || { code: '-', label: 'Belum ada data', count: 0, pct: 0 };

    const sortedTujuan = Object.keys(tujuanCounts)
      .map((name) => ({
        name,
        count: tujuanCounts[name],
        pct: total > 0 ? Math.round((tujuanCounts[name] / total) * 100) : 0,
      }))
      .sort((a, b) => b.count - a.count);

    const topTujuan = sortedTujuan[0] || { name: 'Belum ada data', count: 0, pct: 0 };

    const topTags = Object.keys(keywordCounts)
      .sort((a, b) => keywordCounts[b] - keywordCounts[a])
      .slice(0, 4)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1));

    const bulanNames = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    const lineData = [];
    if (chartRange === 'triwulan') {
      const twCounts = [0, 0, 0, 0];
      mySurats.forEach((doc) => {
        if (!doc.tanggalSurat) return;
        const d = new Date(doc.tanggalSurat);
        if (!isNaN(d.getTime()) && d.getFullYear() === curYear) {
          twCounts[Math.floor(d.getMonth() / 3)] += 1;
        }
      });
      ['TW 1 (Jan–Mar)', 'TW 2 (Apr–Jun)', 'TW 3 (Jul–Sep)', 'TW 4 (Okt–Des)'].forEach((label, idx) => {
        lineData.push({ name: label, value: twCounts[idx] });
      });
    } else if (chartRange === 'semester') {
      const semCounts = [0, 0];
      mySurats.forEach((doc) => {
        if (!doc.tanggalSurat) return;
        const d = new Date(doc.tanggalSurat);
        if (!isNaN(d.getTime()) && d.getFullYear() === curYear) {
          semCounts[d.getMonth() < 6 ? 0 : 1] += 1;
        }
      });
      lineData.push({ name: 'Semester 1 (Jan–Jun)', value: semCounts[0] });
      lineData.push({ name: 'Semester 2 (Jul–Des)', value: semCounts[1] });
    } else {
      const countMonths = chartRange === '6' ? 6 : 12;
      for (let i = countMonths - 1; i >= 0; i -= 1) {
        const target = new Date(curYear, curMonth - i, 1);
        const tY = target.getFullYear();
        const tM = target.getMonth();
        const count = mySurats.filter((doc) => {
          if (!doc.tanggalSurat) return false;
          const d = new Date(doc.tanggalSurat);
          return !isNaN(d.getTime()) && d.getFullYear() === tY && d.getMonth() === tM;
        }).length;
        lineData.push({ name: bulanNames[tM], value: count });
      }
    }

    return {
      total,
      bulanIni,
      pctDiff,
      topJenis,
      topTujuan,
      sortedJenis: sortedJenis.slice(0, 4),
      allJenisTabs: sortedJenis,
      topTags,
      lineData,
    };
  }, [mySurats, jenisMap, chartRange]);

  const filteredSurats = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return mySurats.filter((doc) => {
      if (activeTab !== 'ALL' && (doc.jenisSurat || 'Lainnya') !== activeTab) {
        return false;
      }
      if (!q) return true;
      return (
        (doc.nomorSurat || '').toLowerCase().includes(q) ||
        (doc.perihal || '').toLowerCase().includes(q) ||
        (doc.tujuanSurat || '').toLowerCase().includes(q) ||
        (doc.jenisSurat || '').toLowerCase().includes(q)
      );
    });
  }, [mySurats, activeTab, searchQuery]);

  const formatDate = (dateStr) => {
    if (!dateStr) return '-';
    return new Date(dateStr).toLocaleDateString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  };

  const formatNomor = (nomor) => {
    if (!nomor) return '-';
    return nomor.replace(/\/[A-Z0-9_-]+\/DPTKKUMKM\//, '/DPTKKUMKM/');
  };

  const handleExportExcel = () => {
    const rows = filteredSurats
      .map(
        (s, idx) => `
      <tr>
        <td>${idx + 1}</td>
        <td>${formatNomor(s.nomorSurat)}</td>
        <td>${jenisMap[s.jenisSurat] || s.jenisSurat || '-'}</td>
        <td>${s.perihal || '-'}</td>
        <td>${s.tujuanSurat || '-'}</td>
        <td>${s.pembuatSurat || '-'}</td>
        <td>${formatDate(s.tanggalSurat)}</td>
      </tr>`
      )
      .join('');

    const html = `
      <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel">
      <head><meta charset="utf-8" /></head>
      <body>
        <table border="1" style="border-collapse:collapse;">
          <thead>
            <tr>
              <th>No</th><th>No. Surat</th><th>Jenis Surat</th><th>Perihal</th><th>Tujuan</th><th>Pembuat</th><th>Tanggal</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </body></html>`;

    const blob = new Blob([html], { type: 'application/vnd.ms-excel' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Laporan_Bidang_${(user?.name || 'Profil').replace(/\s+/g, '_')}.xls`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const renderBidangIcon = (name = '') => {
    const n = name.toLowerCase();
    if (n.includes('industri')) {
      return (
        <div style={{ width: '68px', height: '68px', borderRadius: '18px', background: '#f1f5fe', border: '1px solid #dbeafe', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, boxShadow: '0 6px 16px rgba(37, 99, 235, 0.12)' }}>
          <svg width="42" height="42" viewBox="0 0 48 48" fill="none">
            <path d="M8 38V22L16 26V22L24 26V18H30V38H8Z" fill="#dbeafe" stroke="#1e40af" strokeWidth="2.2" strokeLinejoin="round" />
            <rect x="12" y="10" width="4" height="12" rx="1" fill="#f97316" stroke="#1e40af" strokeWidth="1.8" />
            <path d="M14 7C16 4 21 5 23 3" stroke="#94a3b8" strokeWidth="2" strokeLinecap="round" />
            <path d="M22 14L29 9L32 12L38 6" stroke="#2563eb" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M34 6H38V10" stroke="#2563eb" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="36" cy="24" r="5" fill="#3b82f6" stroke="#1e40af" strokeWidth="2" />
            <circle cx="36" cy="24" r="1.8" fill="#fff" />
            <circle cx="35" cy="35" r="5.5" fill="#f59e0b" stroke="#1e40af" strokeWidth="2" />
            <circle cx="35" cy="35" r="2" fill="#fff" />
          </svg>
        </div>
      );
    }
    if (n.includes('tenaga') || n.includes('kerja') || n.includes('naker')) {
      return (
        <div style={{ width: '68px', height: '68px', borderRadius: '18px', background: '#effaf5', border: '1px solid #ccebd9', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, boxShadow: '0 6px 16px rgba(13, 148, 136, 0.12)' }}>
          <svg width="42" height="42" viewBox="0 0 48 48" fill="none">
            <circle cx="24" cy="14" r="5" fill="#0d9488" stroke="#0f766e" strokeWidth="2" />
            <circle cx="24" cy="14" r="2" fill="#fff" />
            <circle cx="13" cy="21" r="3.5" fill="#0d9488" />
            <circle cx="35" cy="21" r="3.5" stroke="#0f766e" strokeWidth="2" fill="#fff" />
            <path d="M8 38V29C8 26.8 9.8 25 12 25H16L22 30L18 34L14 31V38" fill="#0d9488" stroke="#0f766e" strokeWidth="1.8" strokeLinejoin="round" />
            <path d="M40 38V29C40 26.8 38.2 25 36 25H32L25 31L29 35L34 31V38" fill="#fff" stroke="#0f766e" strokeWidth="1.8" strokeLinejoin="round" />
            <path d="M19 31L24 35L29 30" stroke="#f59e0b" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M29 18L36 11" stroke="#0d9488" strokeWidth="2.2" strokeLinecap="round" />
            <path d="M32 11H36V15" stroke="#0d9488" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
      );
    }
    return (
      <div style={{ width: '68px', height: '68px', borderRadius: '18px', background: '#effaf5', border: '1px solid #ccebd9', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, boxShadow: '0 6px 16px rgba(13, 148, 136, 0.12)' }}>
        <svg width="42" height="42" viewBox="0 0 48 48" fill="none">
          <path d="M16 14C16 10.5 20.5 9 24 12.5C27.5 9 32 10.5 32 14C32 18 24 23 24 23C24 23 16 18 16 14Z" fill="#fdba74" stroke="#0f766e" strokeWidth="2" strokeLinejoin="round" />
          <path d="M23 30H39V40H23V30Z" fill="#fff" stroke="#0f766e" strokeWidth="2" strokeLinejoin="round" />
          <path d="M21 30L23.5 25H38.5L41 30H21Z" fill="#fb923c" stroke="#0f766e" strokeWidth="2" strokeLinejoin="round" />
          <rect x="28" y="34" width="5" height="6" fill="#0d9488" />
          <path d="M14 40V31" stroke="#0f766e" strokeWidth="2" strokeLinecap="round" />
          <path d="M14 33C14 29 9 28 9 28C9 28 9 33 14 33Z" fill="#10b981" stroke="#0f766e" strokeWidth="1.6" />
          <path d="M14 31C14 27 19 26 19 26C19 26 19 31 14 31Z" fill="#34d399" stroke="#0f766e" strokeWidth="1.6" />
        </svg>
      </div>
    );
  };

  if (authLoading || !user) {
    return (
      <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
        Memuat Profil Bidang & Statistik Surat...
      </div>
    );
  }

  return (
    <div className="main-content-inner" style={{ maxWidth: '1320px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* 1. TOP HEADER */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '0.85rem',
        }}
      >
        <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
          <Link href="/" style={{ color: 'var(--text-muted)', textDecoration: 'none' }}>Dashboard</Link>
          <span>/</span>
          <span>Bidang</span>
          <span>/</span>
          <strong style={{ color: 'var(--text-main)' }}>Profil Bidang &amp; Statistik Surat</strong>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap', flex: '1 1 auto', justifyContent: 'flex-end' }}>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari nomor surat, bidang, atau perihal..."
            style={{
              padding: '0.5rem 0.9rem',
              borderRadius: '10px',
              border: '1px solid var(--border-color)',
              background: 'var(--card-bg)',
              color: 'var(--text-main)',
              fontSize: '0.84rem',
              minWidth: '220px',
              maxWidth: '300px',
              flex: '1 1 200px',
            }}
          />
          <Link
            href="/surat-baru"
            style={{
              background: '#10b981',
              color: '#fff',
              padding: '0.5rem 0.95rem',
              borderRadius: '10px',
              fontSize: '0.84rem',
              fontWeight: '700',
              textDecoration: 'none',
              whiteSpace: 'nowrap',
            }}
          >
            + Buat Surat
          </Link>
          <Link
            href="/walkthrough"
            title="Panduan Sistem"
            style={{
              width: '36px',
              height: '36px',
              borderRadius: '50%',
              border: '1px solid var(--border-color)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--text-muted)',
              textDecoration: 'none',
              fontWeight: '700',
            }}
          >
            ?
          </Link>
        </div>
      </div>

      {/* 2. CARD PROFIL BIDANG */}
      <div
        className="card"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1.25rem',
          padding: '1.5rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '1.1rem', flexWrap: 'wrap' }}>
          {renderBidangIcon(user.name)}
          <div>
            <h2 style={{ margin: 0, fontSize: '1.35rem' }}>{user.name || 'Bidang Terpadu'}</h2>
            <p style={{ margin: '0.25rem 0 0.6rem 0', fontSize: '0.84rem', color: 'var(--text-muted)' }}>
              DPTKKUMKM Kabupaten Hulu Sungai Tengah • {role === 'superadmin' ? 'Superadmin' : role === 'admin' ? 'Administrator' : 'Pencatat Surat'}
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
              {(analytics.topTags.length > 0 ? analytics.topTags : ['Administrasi', 'Persuratan']).map((tag) => (
                <span
                  key={tag}
                  className="badge"
                  style={{
                    background: 'rgba(148, 163, 184, 0.14)',
                    color: 'var(--text-main)',
                    fontSize: '0.74rem',
                    fontWeight: '600',
                  }}
                >
                  {tag}
                </span>
              ))}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem', alignItems: 'center' }}>
          <button
            type="button"
            onClick={handleExportExcel}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.45rem',
              fontSize: '0.82rem',
              fontWeight: '600',
              padding: '0.55rem 0.95rem',
              borderRadius: '10px',
              border: '1px solid rgba(16, 185, 129, 0.35)',
              background: 'rgba(16, 185, 129, 0.1)',
              color: '#10b981',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <polyline points="14 2 14 8 20 8" />
              <line x1="8" y1="13" x2="16" y2="13" />
              <line x1="8" y1="17" x2="16" y2="17" />
            </svg>
            Export Laporan (.xlsx)
          </button>
          <Link
            href="/laporan"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.45rem',
              fontSize: '0.82rem',
              fontWeight: '600',
              padding: '0.55rem 0.95rem',
              borderRadius: '10px',
              border: '1px solid rgba(37, 99, 235, 0.35)',
              background: 'rgba(37, 99, 235, 0.1)',
              color: '#2563eb',
              textDecoration: 'none',
              whiteSpace: 'nowrap',
            }}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
            Unduh Rekap PDF
          </Link>
          {role === 'superadmin' || role === 'admin' ? (
            <Link
              href="/pengaturan"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.45rem',
                fontSize: '0.82rem',
                fontWeight: '600',
                padding: '0.55rem 0.95rem',
                borderRadius: '10px',
                border: '1px solid var(--border-color)',
                background: 'rgba(148, 163, 184, 0.1)',
                color: 'var(--text-main)',
                textDecoration: 'none',
                whiteSpace: 'nowrap',
              }}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
              </svg>
              Pengaturan Bidang
            </Link>
          ) : null}
          <button
            type="button"
            onClick={() => {
              setOldPassword('');
              setNewPassword('');
              setPassError('');
              setPassSuccess('');
              setShowPassModal(true);
            }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.45rem',
              fontSize: '0.82rem',
              fontWeight: '600',
              padding: '0.55rem 0.95rem',
              borderRadius: '10px',
              border: '1px solid rgba(245, 158, 11, 0.35)',
              background: 'rgba(245, 158, 11, 0.1)',
              color: '#f59e0b',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
              <path d="M7 11V7a5 5 0 0 1 10 0v4" />
            </svg>
            Ubah Password
          </button>
        </div>
      </div>

      {/* 3. INDIKATOR KINERJA / 4 STAT CARDS */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))',
          gap: '1rem',
        }}
      >
        <div className="card" style={{ padding: '1.25rem', borderLeft: '4px solid #2563eb' }}>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: '600' }}>Total Surat Diterbitkan</div>
          <div style={{ fontSize: '1.85rem', fontWeight: '800', color: '#2563eb', margin: '0.3rem 0' }}>{analytics.total}</div>
          <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>Akumulasi seluruh surat</div>
        </div>

        <div className="card" style={{ padding: '1.25rem', borderLeft: '4px solid #10b981' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: '600' }}>Surat Bulan Ini</span>
            <span className="badge" style={{ background: 'rgba(16, 185, 129, 0.14)', color: '#10b981', fontWeight: '700', fontSize: '0.72rem' }}>
              {analytics.pctDiff} bln lalu
            </span>
          </div>
          <div style={{ fontSize: '1.85rem', fontWeight: '800', color: '#10b981', margin: '0.3rem 0' }}>{analytics.bulanIni}</div>
          <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>Terbit bulan berjalan</div>
        </div>

        <div className="card" style={{ padding: '1.25rem', borderLeft: '4px solid #f97316' }}>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: '600' }}>Jenis Surat Terbanyak</div>
          <div style={{ fontSize: '1.1rem', fontWeight: '800', color: '#f97316', margin: '0.45rem 0 0.25rem 0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {analytics.topJenis.label} ({analytics.topJenis.count})
          </div>
          <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>{analytics.topJenis.pct}% dari total surat</div>
        </div>

        <div className="card" style={{ padding: '1.25rem', borderLeft: '4px solid #8b5cf6' }}>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: '600' }}>Tujuan Terbanyak</div>
          <div style={{ fontSize: '1.1rem', fontWeight: '800', color: '#8b5cf6', margin: '0.45rem 0 0.25rem 0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {analytics.topTujuan.name}
          </div>
          <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>{analytics.topTujuan.pct}% dari total surat</div>
        </div>
      </div>

      {/* 4. AREA ANALITIK & GRAFIK (65% / 35% Desktop, Stack Mobile) */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
          gap: '1.25rem',
        }}
      >
        {/* Kolom Kiri: Line Chart */}
        <div className="card" style={{ padding: '1.5rem', gridColumn: 'span 1' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', gap: '0.5rem', flexWrap: 'wrap' }}>
            <h4 style={{ margin: 0 }}>Statistik &amp; Distribusi Surat Bidang</h4>
            <select
              value={chartRange}
              onChange={(e) => setChartRange(e.target.value)}
              style={{
                padding: '0.35rem 0.7rem',
                borderRadius: '8px',
                border: '1px solid var(--border-color)',
                background: 'var(--card-bg)',
                color: 'var(--text-main)',
                fontSize: '0.8rem',
              }}
            >
              <option value="6">Per Bulan (6 Bulan Terakhir)</option>
              <option value="12">Per Bulan (12 Bulan Terakhir)</option>
              <option value="triwulan">Per Triwulan (TW 1–4)</option>
              <option value="semester">Per Semester (Smt 1–2)</option>
            </select>
          </div>
          <div style={{ height: '240px', width: '100%' }}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={analytics.lineData} margin={{ top: 12, right: 14, left: -14, bottom: 4 }}>
                <defs>
                  <linearGradient id="profilBidangGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0d9488" stopOpacity={0.38} />
                    <stop offset="95%" stopColor="#2563eb" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.15)" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 12, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} width={34} />
                <RechartsTooltip
                  formatter={(value) => [`${value} surat`, 'Jumlah']}
                  contentStyle={{
                    backgroundColor: 'rgba(30, 31, 32, 0.95)',
                    border: '1px solid #444746',
                    borderRadius: '10px',
                    color: '#fff',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="value"
                  stroke="#0d9488"
                  strokeWidth={3}
                  fill="url(#profilBidangGrad)"
                  dot={{ r: 4.5, fill: '#0d9488', stroke: '#fff', strokeWidth: 2 }}
                  activeDot={{ r: 7, fill: '#2563eb', stroke: '#fff', strokeWidth: 2 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Kolom Kanan: Progress Bar Distribusi */}
        <div className="card" style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <h4 style={{ margin: '0 0 1rem 0' }}>Statistik Distribusi oleh Bidang</h4>
          {analytics.sortedJenis.length === 0 ? (
            <div style={{ color: 'var(--text-muted)', fontSize: '0.88rem', padding: '2rem 0', textAlign: 'center' }}>
              Belum ada data distribusi surat.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', flex: 1, justifyContent: 'center' }}>
              {analytics.sortedJenis.map((item, idx) => {
                const color = PROGRESS_COLORS[idx % PROGRESS_COLORS.length];
                return (
                  <div key={item.code}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem', marginBottom: '0.35rem', gap: '0.5rem' }}>
                      <span style={{ fontWeight: '600', color: 'var(--text-main)' }}>{item.label}</span>
                      <span style={{ color: 'var(--text-muted)', fontWeight: '600', whiteSpace: 'nowrap' }}>
                        {item.count} surat ({item.pct}%)
                      </span>
                    </div>
                    <div style={{ width: '100%', height: '8px', borderRadius: '999px', background: 'rgba(148, 163, 184, 0.18)', overflow: 'hidden' }}>
                      <div
                        style={{
                          width: `${item.pct}%`,
                          height: '100%',
                          borderRadius: '999px',
                          background: color,
                          transition: 'width 0.4s ease',
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* 5. TABEL DAFTAR SURAT BIDANG */}
      <div className="card" style={{ padding: '1.5rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.85rem', marginBottom: '1rem' }}>
          <h4 style={{ margin: 0 }}>Daftar Surat Bidang</h4>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari nomor, perihal, atau tujuan..."
            style={{
              padding: '0.45rem 0.85rem',
              borderRadius: '8px',
              border: '1px solid var(--border-color)',
              background: 'var(--card-bg)',
              color: 'var(--text-main)',
              fontSize: '0.84rem',
              minWidth: '220px',
            }}
          />
        </div>

        {/* Filter Tabs */}
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '1rem', borderBottom: '1px solid var(--border-color)', paddingBottom: '0.65rem' }}>
          <button
            type="button"
            onClick={() => setActiveTab('ALL')}
            style={{
              border: 'none',
              borderRadius: '8px',
              padding: '0.35rem 0.75rem',
              fontSize: '0.8rem',
              fontWeight: '700',
              cursor: 'pointer',
              background: activeTab === 'ALL' ? 'var(--primary)' : 'transparent',
              color: activeTab === 'ALL' ? '#fff' : 'var(--text-muted)',
            }}
          >
            Semua Surat
          </button>
          {analytics.allJenisTabs.map((j) => (
            <button
              key={j.code}
              type="button"
              onClick={() => setActiveTab(j.code)}
              style={{
                border: 'none',
                borderRadius: '8px',
                padding: '0.35rem 0.75rem',
                fontSize: '0.8rem',
                fontWeight: '700',
                cursor: 'pointer',
                background: activeTab === j.code ? 'var(--primary)' : 'transparent',
                color: activeTab === j.code ? '#fff' : 'var(--text-muted)',
              }}
            >
              {j.label}
            </button>
          ))}
        </div>

        {loading ? (
          <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>Memuat data surat...</div>
        ) : filteredSurats.length === 0 ? (
          <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
            Tidak ada surat yang sesuai dengan filter.
          </div>
        ) : (
          <div className="table-responsive dashboard-table-scroll">
            <table className="data-table table-responsive-stack">
              <thead>
                <tr>
                  <th>No. Surat</th>
                  <th>Perihal &amp; Jenis Surat</th>
                  <th>Tujuan / Penerima</th>
                  <th>Pembuat (Staf)</th>
                  <th>Tanggal Terbit</th>
                  <th>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {filteredSurats.map((surat, idx) => (
                  <tr key={surat.$id || idx}>
                    <td data-label="No. Surat" style={{ fontWeight: '700', color: 'var(--primary)', fontSize: '0.88rem' }}>
                      {formatNomor(surat.nomorSurat)}
                    </td>
                    <td data-label="Perihal & Jenis">
                      <div style={{ fontWeight: '600', fontSize: '0.88rem' }}>{surat.perihal || '-'}</div>
                      <span className="badge" style={{ background: 'rgba(26, 115, 232, 0.1)', color: 'var(--primary)', fontSize: '0.7rem', marginTop: '0.2rem' }}>
                        {jenisMap[surat.jenisSurat] || surat.jenisSurat || '-'}
                      </span>
                    </td>
                    <td data-label="Tujuan" style={{ fontSize: '0.88rem' }}>{surat.tujuanSurat || '-'}</td>
                    <td data-label="Pembuat" style={{ fontSize: '0.85rem' }}>{surat.pembuatSurat || '-'}</td>
                    <td data-label="Tanggal Terbit" style={{ fontSize: '0.85rem' }}>{formatDate(surat.tanggalSurat)}</td>
                    <td data-label="Aksi">
                      <Link
                        href={`/edit-surat/${surat.$id}`}
                        style={{ color: 'var(--primary)', fontSize: '0.82rem', fontWeight: '600', textDecoration: 'none' }}
                      >
                        Edit
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal Ubah Password */}
      {showPassModal && (
        <div className="modal-overlay" onClick={() => !savingPass && setShowPassModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '420px', width: '92%' }}>
            <h3 style={{ marginTop: 0, marginBottom: '0.5rem', color: 'var(--text-main)' }}>Ubah Password</h3>
            <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginTop: 0 }}>
              Perbarui kata sandi akun <strong>{user.name}</strong>.
            </p>
            {passError && <div className="alert alert-error" style={{ marginBottom: '0.75rem' }}>{passError}</div>}
            {passSuccess && <div className="alert alert-success" style={{ marginBottom: '0.75rem' }}>{passSuccess}</div>}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setPassError('');
                setPassSuccess('');
                if (newPassword.length < 6) {
                  setPassError('Password baru minimal 6 karakter.');
                  return;
                }
                setSavingPass(true);
                try {
                  await updateOwnPassword(oldPassword, newPassword);
                  setPassSuccess('Password berhasil diperbarui!');
                  setTimeout(() => setShowPassModal(false), 1200);
                } catch (err) {
                  setPassError(err.message || 'Gagal memperbarui password.');
                } finally {
                  setSavingPass(false);
                }
              }}
              style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}
            >
              <div>
                <label style={{ fontSize: '0.8rem', fontWeight: '600', display: 'block', marginBottom: '0.3rem' }}>Password Lama</label>
                <input
                  type="password"
                  required
                  value={oldPassword}
                  onChange={(e) => setOldPassword(e.target.value)}
                  placeholder="Masukkan password lama"
                  style={{ width: '100%', padding: '0.55rem 0.8rem', borderRadius: '8px', border: '1px solid var(--border-color)', background: 'var(--card-bg)', color: 'var(--text-main)' }}
                />
              </div>
              <div>
                <label style={{ fontSize: '0.8rem', fontWeight: '600', display: 'block', marginBottom: '0.3rem' }}>Password Baru</label>
                <input
                  type="password"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimal 6 karakter"
                  style={{ width: '100%', padding: '0.55rem 0.8rem', borderRadius: '8px', border: '1px solid var(--border-color)', background: 'var(--card-bg)', color: 'var(--text-main)' }}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.5rem' }}>
                <button
                  type="button"
                  onClick={() => setShowPassModal(false)}
                  disabled={savingPass}
                  style={{
                    padding: '0.5rem 1rem',
                    borderRadius: '8px',
                    border: '1px solid var(--border-color)',
                    background: 'rgba(148, 163, 184, 0.14)',
                    color: 'var(--text-main)',
                    fontWeight: '600',
                    fontSize: '0.84rem',
                    cursor: 'pointer',
                  }}
                >
                  Batal
                </button>
                <button type="submit" className="btn-primary" disabled={savingPass}>
                  {savingPass ? 'Menyimpan...' : 'Simpan Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
