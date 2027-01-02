'use client';
import { useState, useEffect, useRef } from 'react';
import { getList, getItem, deleteItem, invalidateListCache, NODE_SURAT, NODE_AUDIT, NODE_USERS, NODE_JENIS } from '@/lib/firebase';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { logActivity } from '@/lib/audit';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, ResponsiveContainer, Tooltip as RechartsTooltip } from 'recharts';

// Elegant SVG Icons
const IconEye = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>
  </svg>
);

const IconEdit = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
  </svg>
);

const IconTrash = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/>
  </svg>
);

const IconPlus = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
  </svg>
);

const ITEMS_PER_PAGE = 20;

const HERO_TITLES = [
  ['Kelola Surat Lebih Cepat,', 'Simpan Lebih Aman'],
  ['Surat Tertata,', 'Kerja Lebih Cepat'],
  ['Kelola Surat Lebih Cerdas,', 'Bekerja Lebih Berkualitas'],
  ['Digitalisasi Persuratan untuk', 'Administrasi yang Lebih Efisien'],
  ['Sederhanakan Proses,', 'Maksimalkan Produktivitas'],
  ['Nomor Otomatis,', 'Administrasi Praktis'],
  ['Penomoran hingga Pelacakan Dokumen,', 'Semua Lebih Mudah'],
  ['Urus Surat Lebih Mudah,', 'Kerja Lebih Terarah'],
  ['Administrasi Cerdas,', 'Kinerja Berkualitas'],
  ['Inovasi Digital untuk', 'Administrasi Tanpa Batas'],
  ['Kelola Surat dalam', 'Satu Sistem Terpadu'],
  ['Lebih Digital, Lebih Praktis,', 'Lebih Terorganisir'],
  ['Persuratan Modern,', 'Administrasi Lebih Cerdas'],
  ['Tata Kelola Surat Lebih Mudah,', 'Cepat, dan Terstruktur'],
  ['Digitalisasi Persuratan untuk', 'Pelayanan yang Lebih Efisien'],
  ['Wujudkan Administrasi Surat', 'yang Tertib dan Terintegrasi'],
  ['Satu Sistem, Penomoran Surat', 'Lebih Terstandarisasi'],
  ['Transformasi Digital untuk', 'Pengelolaan Surat yang Lebih Baik'],
];

export default function Home() {
  const router = useRouter();
  const { user, role } = useAuth();
  const [suratList, setSuratList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [deleteModal, setDeleteModal] = useState({ open: false, id: null, nomorSurat: '', deleting: false });
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  
  // Filters State
  const [search, setSearch] = useState('');
  const [jenisFilter, setJenisFilter] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  // Sorting State
  const [sortBy, setSortBy] = useState('noUrut'); // default sort by largest nomor surat
  const [sortOrder, setSortOrder] = useState('desc');
  
  // Dashboard State
  const [dashboardStats, setDashboardStats] = useState({ tahunIni: 0, bulanIni: 0, hariIni: 0, lastNumber: '-', loading: true });
  const suratCacheRef = useRef({ data: null, ts: 0 });
  const [activities, setActivities] = useState([]);
  const [pieData, setPieData] = useState([]);
  const [monthlyJenisData, setMonthlyJenisData] = useState([]);
  const [activePieIndex, setActivePieIndex] = useState(null);
  const [jenisOptions, setJenisOptions] = useState([{ label: 'Semua Jenis', value: '' }]);
  const [showFilters, setShowFilters] = useState(false);
  const [jenisMap, setJenisMap] = useState({});
  const [heroTitle, setHeroTitle] = useState(null);
  const [greeting, setGreeting] = useState('Selamat Datang');
  const searchInputRef = useRef(null);
  const tableRef = useRef(null);

  useEffect(() => {
    setHeroTitle(HERO_TITLES[Math.floor(Math.random() * HERO_TITLES.length)]);

    const updateGreeting = () => {
      const hour = new Date().getHours();
      if (hour >= 4 && hour < 11) setGreeting('Selamat Pagi');
      else if (hour >= 11 && hour < 15) setGreeting('Selamat Siang');
      else if (hour >= 15 && hour < 18) setGreeting('Selamat Sore');
      else setGreeting('Selamat Malam');
    };

    updateGreeting();
    const timer = setInterval(updateGreeting, 60000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (user && role) {
      fetchDashboardData();
    }
  }, [user, role]);

  const fetchDashboardData = async () => {
    try {
      const now = new Date();
      const startOfYearMs = new Date(now.getFullYear(), 0, 1).getTime();
      const startOfMonthMs = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
      const startOfDayMs = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();

      const [allSurat, allAudit, allUsers, configJenis] = await Promise.all([
        getList(NODE_SURAT),
        getList(NODE_AUDIT).catch(() => []),
        getList(NODE_USERS).catch(() => []),
        getList(NODE_JENIS).catch(() => [])
      ]);

      if (configJenis.length > 0) {
        const newOptions = [{ label: 'Semua Jenis', value: '' }, ...configJenis.map(d => ({ label: `${d.label} (${d.code})`, value: d.code }))];
        const newMap = {};
        configJenis.forEach(d => { newMap[d.code] = d.label; });
        setJenisOptions(newOptions);
        setJenisMap(newMap);
      }

      // Parse nama superadmin (Format: Username|DisplayName|Email|Password)
      const saUsers = allUsers.filter(u => (u.role || '').startsWith('superadmin'));
      const saInfo = saUsers.map(d => {
        const parts = (d.nama || '').split('|');
        return parts.length >= 4 ? [parts[0], parts[1]] : [d.nama];
      }).flat();

      const yearDocs = allSurat.filter(doc => doc.tanggalSurat && new Date(doc.tanggalSurat).getTime() >= startOfYearMs);
      const monthDocs = allSurat.filter(doc => doc.tanggalSurat && new Date(doc.tanggalSurat).getTime() >= startOfMonthMs);
      const dayDocs = allSurat.filter(doc => doc.tanggalSurat && new Date(doc.tanggalSurat).getTime() >= startOfDayMs);

      const nowDate = new Date();
      const prevYearStartMs = new Date(nowDate.getFullYear() - 1, 0, 1).getTime();
      const prevMonthStartMs = new Date(nowDate.getFullYear(), nowDate.getMonth() - 1, 1).getTime();
      const prevDayStartMs = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate() - 1).getTime();

      const prevYearCount = allSurat.filter(doc => {
        if (!doc.tanggalSurat) return false;
        const t = new Date(doc.tanggalSurat).getTime();
        return t >= prevYearStartMs && t < startOfYearMs;
      }).length;
      const prevMonthCount = allSurat.filter(doc => {
        if (!doc.tanggalSurat) return false;
        const t = new Date(doc.tanggalSurat).getTime();
        return t >= prevMonthStartMs && t < startOfMonthMs;
      }).length;
      const prevDayCount = allSurat.filter(doc => {
        if (!doc.tanggalSurat) return false;
        const t = new Date(doc.tanggalSurat).getTime();
        return t >= prevDayStartMs && t < startOfDayMs;
      }).length;

      const calcPct = (curr, prev) => {
        if (prev === 0) return curr > 0 ? 100 : 0;
        return Math.round(((curr - prev) / prev) * 100);
      };

      const sortedByNoUrut = [...allSurat].sort((a, b) => String(b.noUrut || '').localeCompare(String(a.noUrut || '')));

      setDashboardStats({
        tahunIni: yearDocs.length,
        bulanIni: monthDocs.length,
        hariIni: dayDocs.length,
        tahunPct: calcPct(yearDocs.length, prevYearCount),
        bulanPct: calcPct(monthDocs.length, prevMonthCount),
        hariPct: calcPct(dayDocs.length, prevDayCount),
        lastNumber: sortedByNoUrut.length > 0 ? sortedByNoUrut[0].nomorSurat : '-',
        loading: false
      });

      const sortedAudit = [...allAudit]
        .sort((a, b) => new Date(b.$createdAt || b.tanggal || 0) - new Date(a.$createdAt || a.tanggal || 0))
        .slice(0, 20);
      
      const filteredActivities = sortedAudit
        .filter(act => {
          // Jika user adalah pembuat_surat (Pencatat), sembunyikan aktivitas superadmin
          if (role === 'pembuat_surat') {
            return !saInfo.includes(act.username);
          }
          // Selain itu (admin/superadmin), tampilkan semua
          return true;
        })
        .slice(0, 6);
      setActivities(filteredActivities);

      let typeCounts = {};
      yearDocs.forEach(doc => {
        if (doc.jenisSurat) typeCounts[doc.jenisSurat] = (typeCounts[doc.jenisSurat] || 0) + 1;
      });
      const formattedPie = Object.keys(typeCounts).map(k => ({ name: k, value: typeCounts[k] })).sort((a,b)=>b.value - a.value).slice(0, 5);
      setPieData(formattedPie);

      const bulanNames = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
      const topJenisKeys = formattedPie.map(item => item.name);
      const monthRows = bulanNames.map(name => {
        const row = { name };
        topJenisKeys.forEach(k => { row[k] = 0; });
        return row;
      });
      yearDocs.forEach(doc => {
        if (doc.tanggalSurat && doc.jenisSurat && topJenisKeys.includes(doc.jenisSurat)) {
          const m = new Date(doc.tanggalSurat).getMonth();
          if (!isNaN(m) && m >= 0 && m < 12) {
            monthRows[m][doc.jenisSurat] += 1;
          }
        }
      });
      setMonthlyJenisData(monthRows);
    } catch (e) {
      console.error('Failed to load dashboard stats', e);
      setDashboardStats(prev => ({ ...prev, loading: false }));
    }
  };

  useEffect(() => {
    fetchSurat(page);
  }, [page, jenisFilter, startDate, endDate, sortBy, sortOrder]);

  // Reset page when filters change
  useEffect(() => {
    setPage(1);
  }, [jenisFilter, startDate, endDate, sortBy, sortOrder]);

  const fetchSurat = async (currentPage) => {
    try {
      setLoading(true);
      const cache = suratCacheRef.current;
      const allSurat = cache.data && Date.now() - cache.ts < 15000
        ? cache.data
        : await getList(NODE_SURAT);
      if (!cache.data || Date.now() - cache.ts >= 15000) {
        suratCacheRef.current = { data: allSurat, ts: Date.now() };
      }

      const toMsSafe = (dateStr) => {
        if (!dateStr) return null;
        const d = new Date(dateStr);
        return isNaN(d.getTime()) ? null : d.getTime();
      };

      const startMs = toMsSafe(startDate);
      const endMs = toMsSafe(endDate);

      let filtered = allSurat.filter(doc => {
        if (jenisFilter && doc.jenisSurat !== jenisFilter) return false;

        if (startMs !== null || endMs !== null) {
          const docMs = toMsSafe(doc.tanggalSurat);
          if (docMs === null) return false;
          if (startMs !== null && docMs < startMs) return false;
          if (endMs !== null && docMs > endMs) return false;
        }
        return true;
      });

      // Handle Sorting
      filtered.sort((a, b) => {
        const valA = a[sortBy] ?? '';
        const valB = b[sortBy] ?? '';
        let cmp = 0;
        if (sortBy === 'tanggalSurat') {
          cmp = (new Date(valA || 0).getTime()) - (new Date(valB || 0).getTime());
        } else if (sortBy === 'noUrut') {
          const yearA = a.tanggalSurat ? new Date(a.tanggalSurat).getFullYear() : 0;
          const yearB = b.tanggalSurat ? new Date(b.tanggalSurat).getFullYear() : 0;
          if (yearA !== yearB) {
            cmp = yearA - yearB;
          } else {
            cmp = parseInt(valA || 0, 10) - parseInt(valB || 0, 10);
          }
        } else {
          cmp = String(valA).localeCompare(String(valB), undefined, { numeric: true });
        }
        return sortOrder === 'desc' ? -cmp : cmp;
      });

      const offset = (currentPage - 1) * ITEMS_PER_PAGE;
      setSuratList(filtered.slice(offset, offset + ITEMS_PER_PAGE));
      setTotal(filtered.length);
    } catch (err) {
      console.error(err);
      setError('Gagal memuat data surat.');
    } finally {
      setLoading(false);
    }
  };

  const toggleSort = (field) => {
    if (sortBy === field) {
      setSortOrder(sortOrder === 'desc' ? 'asc' : 'desc');
    } else {
      setSortBy(field);
      setSortOrder('desc');
    }
  };

  const handleDelete = (id, nomorSurat) => {
    if (role === 'pembuat_surat') {
      alert('Maaf, role Pencatat Surat tidak memiliki izin untuk menghapus data surat.');
      return;
    }
    setDeleteModal({ open: true, id, nomorSurat: nomorSurat || id, deleting: false });
  };

  const confirmDelete = async () => {
    if (!deleteModal.id) return;
    setDeleteModal(prev => ({ ...prev, deleting: true }));
    try {
      // Ambil data dulu sebelum dihapus agar bisa direstore nantinya
      const doc = await getItem(NODE_SURAT, deleteModal.id);
      if (!doc) throw new Error('Dokumen tidak ditemukan.');
      
      // Hapus dokumen
      await deleteItem(NODE_SURAT, deleteModal.id);
      
      // Catat dengan payload data yang dihapus
      await logActivity(user?.name, `Menghapus dokumen surat dengan Nomor: ${deleteModal.nomorSurat || doc.nomorSurat || deleteModal.id}`, doc);
      
      setDeleteModal({ open: false, id: null, nomorSurat: '', deleting: false });
      fetchSurat(page);
      if (user && role) fetchDashboardData();
    } catch(e) {
      console.error(e);
      alert('Gagal menghapus surat: ' + e.message);
      setDeleteModal(prev => ({ ...prev, deleting: false }));
    }
  };

  const formatDate = (dateString) => {
    if (!dateString) return '-';
    const d = new Date(dateString);
    return new Intl.DateTimeFormat('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    }).format(d).replace(/\./g, '');
  };

  // Client-side full-text search for responsiveness
  const filteredSurat = suratList.filter(surat => {
    const searchTerm = search.toLowerCase();
    return (
      (surat.nomorSurat?.toLowerCase() || '').includes(searchTerm) ||
      (surat.perihal?.toLowerCase() || '').includes(searchTerm) ||
      (surat.tujuanSurat?.toLowerCase() || '').includes(searchTerm) ||
      (surat.pembuatSurat?.toLowerCase() || '').includes(searchTerm)
    );
  });

  const handleQuarter = (q) => {
    const year = new Date().getFullYear();
    let start, end;
    if (q === '1') { start = `${year}-01-01`; end = `${year}-03-31`; }
    else if (q === '2') { start = `${year}-04-01`; end = `${year}-06-30`; }
    else if (q === '3') { start = `${year}-07-01`; end = `${year}-09-30`; }
    else if (q === '4') { start = `${year}-10-01`; end = `${year}-12-31`; }
    
    setStartDate(start);
    setEndDate(end);
  };

  const renderSortIcon = (field) => {
    if (sortBy !== field) return <span style={{ opacity: 0.3, marginLeft: '0.5rem' }}>↕</span>;
    return sortOrder === 'desc' ? <span style={{ marginLeft: '0.5rem', color: 'var(--primary)' }}>↓</span> : <span style={{ marginLeft: '0.5rem', color: 'var(--primary)' }}>↑</span>;
  };

  const COLORS = ['#A8C7FA', '#699BF7', '#4E7BE0', '#345CAD', '#203A70'];

  const handleCariArsip = () => {
    if (searchInputRef.current) {
      searchInputRef.current.focus();
      searchInputRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const handleLengkapiBooking = () => {
    setStatusFilter('booking');
    if (tableRef.current) {
      tableRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const getTimeAgo = (dateStr) => {
    const seconds = Math.floor((new Date() - new Date(dateStr)) / 1000);
    if (seconds < 60) return "Baru saja";
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes} menit yang lalu`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours} jam yang lalu`;
    return `${Math.floor(hours / 24)} hari yang lalu`;
  };

  return (
    <div>
      {/* HERO SECTION */}
      <section className="hero-section">
        <div className="hero-badge"><span className="hero-rocket">🚀</span> Sistem Penomoran Digital Otomatis</div>
        <h1 className="hero-title" style={{ minHeight: '2.2em' }}>
          {heroTitle ? <>{heroTitle[0]}<br/>{heroTitle[1]}</> : null}
        </h1>
        <p className="hero-description">
          Selamat datang di Sistem Penomoran Digital Otomatis Dinas Perindustrian, Tenaga Kerja, Koperasi dan Usaha Mikro Kecil Menengah Kabupaten Hulu Sungai Tengah.
          <span className="hide-mobile"> Platform ini dirancang untuk mengoptimalkan manajemen korespondensi organisasi melalui standardisasi Penomoran Surat Keluar secara otomatis dan pelacakan nomor dokumen berbasis digital.</span>
        </p>
        
        <div style={{ display: 'flex', gap: '1rem', justifyContent: 'center', flexWrap: 'wrap' }}>
          {!user ? (
            <button 
              onClick={() => {
                router.push('/login');
              }}
              className="btn-primary hero-cta-btn" 
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
              </svg>
              Buat Nomor Baru
            </button>
          ) : (
            <Link href="/surat-baru" className="btn-primary hero-cta-btn">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
              </svg>
              Buat Nomor Baru
            </Link>
          )}
          <button onClick={handleCariArsip} className="btn-outline">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line>
            </svg>
            Cari Nomor / Surat
          </button>
          <Link href="/template-surat" className="btn-outline">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></svg>
            Unduh Template Surat
          </Link>
        </div>

        {/* Minimalist Scroll Hint */}
        <div 
          onClick={() => {
            if (tableRef.current) {
              const targetY = tableRef.current.getBoundingClientRect().top + window.scrollY + 40;
              window.scrollTo({ top: targetY, behavior: 'smooth' });
            }
          }}
          style={{ 
            display: 'flex', 
            flexDirection: 'column', 
            alignItems: 'center', 
            marginTop: '2rem', 
            paddingBottom: '0.5rem',
            cursor: 'pointer',
            opacity: 0.35,
            transition: 'opacity 0.3s ease'
          }}
          className="scroll-hint-container"
        >
          <span style={{ 
            fontSize: '0.62rem', 
            fontWeight: '600', 
            letterSpacing: '1.2px', 
            textTransform: 'uppercase',
            fontFamily: "'Inter', sans-serif",
            marginBottom: '0.5rem', 
            color: 'var(--text-muted)'
          }}>
            Menuju Riwayat Surat
          </span>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="bounce-anim">
            <path d="M7 13l5 5 5-5M7 6l5 5 5-5" />
          </svg>
        </div>
      </section>

      {/* DASHBOARD SUMMARY SECTION */}
      {user && (
        <div className="welcome-card card dashboard-greeting-card">
          <div style={{ flex: 1, minWidth: '300px' }}>
            <h3 style={{ margin: 0, fontSize: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
              <span
                className="greeting-time-icon"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: '34px',
                  height: '34px',
                  borderRadius: '10px',
                  background: 'rgba(26, 115, 232, 0.12)',
                  color: 'var(--primary)',
                  border: '1px solid var(--border-color)',
                  flexShrink: 0,
                }}
              >
                {(() => {
                  const h = new Date().getHours();
                  if (h < 10) {
                    return (
                      <svg className="sunrise-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M12 2v4" /><path d="m4.93 10.93 1.41 1.41" /><path d="M2 18h2" /><path d="M20 18h2" /><path d="m19.07 10.93-1.41 1.41" /><path d="M22 22H2" /><path d="m8 6 4-4 4 4" /><path d="M16 18a4 4 0 0 0-8 0" />
                      </svg>
                    );
                  }
                  if (h < 15) {
                    return (
                      <svg className="sun-spin-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="12" cy="12" r="4" /><path d="M12 2v2" /><path d="M12 20v2" /><path d="m4.93 4.93 1.41 1.41" /><path d="m17.66 17.66 1.41 1.41" /><path d="M2 12h2" /><path d="M20 12h2" /><path d="m6.34 17.66-1.41 1.41" /><path d="m19.07 4.93-1.41 1.41" />
                      </svg>
                    );
                  }
                  if (h < 18) {
                    return (
                      <svg className="sunset-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M12 10V2" /><path d="m4.93 10.93 1.41 1.41" /><path d="M2 18h2" /><path d="M20 18h2" /><path d="m19.07 10.93-1.41 1.41" /><path d="M22 22H2" /><path d="m16 6-4 4-4-4" /><path d="M16 18a4 4 0 0 0-8 0" />
                      </svg>
                    );
                  }
                  return (
                    <svg className="moon-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
                    </svg>
                  );
                })()}
              </span>
              <span>Halo! {greeting}, <Link href="/profil" title="Lihat Profil Bidang & Statistik Surat" className="username-reveal" style={{ color: 'var(--primary)', textDecoration: 'none', cursor: 'pointer' }}>{user.name}!</Link></span>
            </h3>
            <p style={{ color: 'var(--text-muted)', marginTop: '0.5rem' }}>
              Pantau aktivitas surat menyurat harian Anda di sini.
            </p>
          </div>
          
          <div style={{ opacity: 0.8 }} className="hide-mobile">
            <svg width="100" height="80" viewBox="0 0 24 24" fill="none" stroke="var(--primary)" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 22h14a2 2 0 0 0 2-2V7.5L14.5 2H6a2 2 0 0 0-2 2v4"></path>
              <polyline points="14 2 14 8 20 8"></polyline>
              <path d="M2 15h10"></path><path d="M9 18l3-3-3-3"></path>
            </svg>
          </div>
        </div>
      )}

      <div className="dashboard-main-flow">
      <div className="dashboard-analytics-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(350px, 1fr))', gap: '1.5rem', marginBottom: '3rem' }}>
        
        {/* KOLOM KIRI: 3 Stat Cards + Pie Chart */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', gap: '1rem' }}>
            <div
              className="dashboard-card"
              style={{
                padding: '1.15rem 1.25rem',
                background: 'linear-gradient(135deg, rgba(26, 115, 232, 0.1) 0%, var(--surface) 75%)',
                border: '1px solid var(--border-color)',
                borderTop: '3px solid #1a73e8',
                borderRadius: '14px',
                boxShadow: '0 4px 14px rgba(26, 115, 232, 0.08)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' }}>
                <div className="stats-label" style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: '600' }}>Total (Tahun Ini)</div>
                <span style={{ fontSize: '0.68rem', fontWeight: '700', padding: '0.15rem 0.45rem', borderRadius: '999px', background: (dashboardStats.tahunPct || 0) >= 0 ? 'rgba(16, 185, 129, 0.14)' : 'rgba(239, 68, 68, 0.14)', color: (dashboardStats.tahunPct || 0) >= 0 ? '#10b981' : '#ef4444' }}>
                  {(dashboardStats.tahunPct || 0) >= 0 ? `+${dashboardStats.tahunPct || 0}%` : `${dashboardStats.tahunPct}%`}
                </span>
              </div>
              <div className="stats-value" style={{ fontSize: '1.75rem', color: '#1a73e8', fontWeight: '800', marginTop: '0.35rem' }}>{dashboardStats.tahunIni}</div>
            </div>
            <div
              className="dashboard-card"
              style={{
                padding: '1.15rem 1.25rem',
                background: 'linear-gradient(135deg, rgba(59, 130, 246, 0.1) 0%, var(--surface) 75%)',
                border: '1px solid var(--border-color)',
                borderTop: '3px solid #3b82f6',
                borderRadius: '14px',
                boxShadow: '0 4px 14px rgba(59, 130, 246, 0.08)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' }}>
                <div className="stats-label" style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: '600' }}>Total (Bulan Ini)</div>
                <span style={{ fontSize: '0.68rem', fontWeight: '700', padding: '0.15rem 0.45rem', borderRadius: '999px', background: (dashboardStats.bulanPct || 0) >= 0 ? 'rgba(16, 185, 129, 0.14)' : 'rgba(239, 68, 68, 0.14)', color: (dashboardStats.bulanPct || 0) >= 0 ? '#10b981' : '#ef4444' }}>
                  {(dashboardStats.bulanPct || 0) >= 0 ? `+${dashboardStats.bulanPct || 0}%` : `${dashboardStats.bulanPct}%`}
                </span>
              </div>
              <div className="stats-value" style={{ fontSize: '1.75rem', color: '#3b82f6', fontWeight: '800', marginTop: '0.35rem' }}>{dashboardStats.bulanIni}</div>
            </div>
            <div
              className="dashboard-card"
              style={{
                padding: '1.15rem 1.25rem',
                background: 'linear-gradient(135deg, rgba(14, 165, 233, 0.1) 0%, var(--surface) 75%)',
                border: '1px solid var(--border-color)',
                borderTop: '3px solid #0ea5e9',
                borderRadius: '14px',
                boxShadow: '0 4px 14px rgba(14, 165, 233, 0.08)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' }}>
                <div className="stats-label" style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: '600' }}>Total (Hari Ini)</div>
                <span style={{ fontSize: '0.68rem', fontWeight: '700', padding: '0.15rem 0.45rem', borderRadius: '999px', background: (dashboardStats.hariPct || 0) >= 0 ? 'rgba(16, 185, 129, 0.14)' : 'rgba(239, 68, 68, 0.14)', color: (dashboardStats.hariPct || 0) >= 0 ? '#10b981' : '#ef4444' }}>
                  {(dashboardStats.hariPct || 0) >= 0 ? `+${dashboardStats.hariPct || 0}%` : `${dashboardStats.hariPct}%`}
                </span>
              </div>
              <div className="stats-value" style={{ fontSize: '1.75rem', color: '#0ea5e9', fontWeight: '800', marginTop: '0.35rem' }}>{dashboardStats.hariIni}</div>
            </div>
          </div>

          <div className="card" style={{ padding: '2rem', display: 'flex', flexDirection: 'column', flex: 1 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
              <h4 style={{ margin: 0 }}>Distribusi Jenis Surat</h4>
              <span className="badge" style={{ background: 'rgba(168, 199, 250, 0.1)', color: 'var(--primary)', fontWeight: 'bold' }}>Top 5</span>
            </div>
            
            <div style={{ flex: 1, width: '100%', minHeight: '320px', display: 'flex', flexDirection: 'column' }}>
              {pieData.length > 0 ? (
                <>
                  <div style={{ height: '230px', width: '100%' }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={monthlyJenisData} margin={{ top: 14, right: 16, left: -12, bottom: 4 }}>
                        <defs>
                          {pieData.map((_, idx) => (
                            <linearGradient key={`grad-${idx}`} id={`jenisGrad${idx}`} x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor={COLORS[idx % COLORS.length]} stopOpacity={0.32} />
                              <stop offset="95%" stopColor={COLORS[idx % COLORS.length]} stopOpacity={0.02} />
                            </linearGradient>
                          ))}
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.15)" vertical={false} />
                        <XAxis
                          dataKey="name"
                          tick={{ fontSize: 11, fill: 'var(--text-muted)', fontWeight: 600 }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          allowDecimals={false}
                          tick={{ fontSize: 11, fill: 'var(--text-muted)' }}
                          axisLine={false}
                          tickLine={false}
                          width={34}
                        />
                        <RechartsTooltip
                          formatter={(value, name) => [`${value} surat`, name]}
                          contentStyle={{
                            backgroundColor: 'rgba(30, 31, 32, 0.95)',
                            border: '1px solid #444746',
                            borderRadius: '10px',
                            color: '#fff',
                            backdropFilter: 'blur(10px)'
                          }}
                          itemStyle={{ color: '#E3E3E3' }}
                          labelStyle={{ color: '#A8C7FA', fontWeight: 700, marginBottom: '2px' }}
                        />
                        {pieData.map((entry, idx) => {
                          const isHighlighted = activePieIndex === null || activePieIndex === idx;
                          const isFocused = activePieIndex === idx;
                          return (
                            <Area
                              key={entry.name}
                              type="monotone"
                              dataKey={entry.name}
                              name={jenisMap[entry.name] || entry.name}
                              stroke={COLORS[idx % COLORS.length]}
                              strokeWidth={isFocused ? 4 : isHighlighted ? 2.5 : 1.5}
                              strokeOpacity={isHighlighted ? 1 : 0.18}
                              fill={`url(#jenisGrad${idx})`}
                              fillOpacity={isFocused ? 1 : isHighlighted ? 0.7 : 0.08}
                              dot={isHighlighted ? { r: isFocused ? 5 : 3.5, fill: COLORS[idx % COLORS.length], stroke: '#ffffff', strokeWidth: 1.5 } : false}
                              activeDot={{ r: 6, fill: COLORS[idx % COLORS.length], stroke: '#ffffff', strokeWidth: 2 }}
                              onMouseEnter={() => setActivePieIndex(idx)}
                              onMouseLeave={() => setActivePieIndex(null)}
                            />
                          );
                        })}
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                  
                  <div style={{ 
                    display: 'grid', 
                    gridTemplateColumns: 'repeat(2, 1fr)', 
                    gap: '0.6rem', 
                    marginTop: 'auto', 
                    paddingTop: '1.5rem',
                    borderTop: '1px solid rgba(255,255,255,0.05)'
                  }}>
                    {pieData.map((entry, index) => {
                      const percentage = ((entry.value / (dashboardStats.tahunIni || 1)) * 100).toFixed(0);
                      return (
                        <div 
                          key={entry.name} 
                          onMouseEnter={() => setActivePieIndex(index)}
                          onMouseLeave={() => setActivePieIndex(null)}
                          style={{ 
                            display: 'flex', 
                            alignItems: 'center', 
                            justifyContent: 'space-between',
                            padding: '0.5rem 0.75rem', 
                            background: activePieIndex === index ? 'rgba(26, 115, 232, 0.1)' : 'rgba(255,255,255,0.02)', 
                            borderRadius: '10px', 
                            border: `1px solid ${activePieIndex === index ? COLORS[index % COLORS.length] : 'rgba(255,255,255,0.03)'}`,
                            minWidth: 0,
                            cursor: 'pointer',
                            transition: 'all 0.2s ease',
                            transform: activePieIndex === index ? 'translateY(-1px)' : 'none',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', minWidth: 0, flex: 1 }}>
                            <div style={{ 
                              width: '8px', 
                              height: '8px', 
                              backgroundColor: COLORS[index % COLORS.length], 
                              borderRadius: '50%',
                              flexShrink: 0 
                            }}></div>
                            <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                              <span style={{ fontSize: '0.75rem', color: 'var(--text-main)', fontWeight: '600', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                {jenisMap[entry.name] || entry.name}
                              </span>
                              <span style={{ fontSize: '0.6rem', color: 'var(--text-muted)', fontWeight: '500' }}>
                                {entry.name} • {percentage}%
                              </span>
                            </div>
                          </div>
                          <div style={{ fontSize: '0.85rem', fontWeight: '700', color: 'var(--primary)', marginLeft: '0.5rem' }}>
                            {entry.value}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              ) : (
                 <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: 'var(--text-muted)' }}>Belum ada data klasifikasi</div>
              )}
            </div>
          </div>
        </div>

        {/* KOLOM KANAN: Nomor Terakhir + Activity Feed */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          <div className="dashboard-card" style={{ background: 'rgba(168, 199, 250, 0.05)', borderColor: 'rgba(168, 199, 250, 0.2)', padding: '1.5rem 2rem' }}>
            <div className="stats-label" style={{ color: 'var(--primary)' }}>Nomor Terakhir Digunakan</div>
            <div className="stats-value" style={{ fontSize: 'clamp(1rem, 3.5vw, 1.8rem)', color: 'var(--primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', width: '100%' }}>
              {dashboardStats.lastNumber}
            </div>
          </div>

          <div className="card" style={{ padding: '1.5rem', flex: 1, display: 'flex', flexDirection: 'column' }}>
            <h4>Aktivitas Terakhir</h4>
            <div className="activity-feed">
              {activities.length > 0 ? activities.map(act => (
                <div key={act.$id} className="activity-item">
                  <div className="activity-icon">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--primary)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>
                  </div>
                  <div className="activity-content">
                    <div className="activity-text" dangerouslySetInnerHTML={{ __html: `<strong>${act.username || 'Admin'}</strong> ${(act.aktivitas || '').split(' [R:')[0]}` }} />
                    <div className="activity-time">{getTimeAgo(act.$createdAt)}</div>
                  </div>
                </div>
              )) : (
                 <div style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>Belum ada aktivitas tercatat.</div>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="dashboard-table-section">
      <div ref={tableRef} id="tabel-riwayat" style={{ borderTop: '1px solid var(--border-color)', margin: '3rem 0 1.5rem 0', paddingTop: '2.5rem' }}>
         <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
           <h2 style={{ fontSize: '1.8rem', fontWeight: '800', margin: 0 }}>Riwayat Surat Keluar</h2>
           <button
             type="button"
             onClick={() => {
               invalidateListCache(NODE_SURAT);
               suratCacheRef.current = { data: null, ts: 0 };
               fetchSurat(page);
               fetchDashboardStats();
             }}
             style={{
               display: 'inline-flex',
               alignItems: 'center',
               gap: '0.4rem',
               padding: '0.45rem 0.85rem',
               borderRadius: '10px',
               border: '1px solid var(--border-color)',
               background: 'var(--surface)',
               color: 'var(--text-main)',
               fontSize: '0.8rem',
               fontWeight: '600',
               cursor: 'pointer',
             }}
           >
             <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
               <polyline points="23 4 23 10 17 10" />
               <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
             </svg>
             Segarkan
           </button>
         </div>
         <p style={{ color: 'var(--text-muted)', margin: '0.4rem 0 1rem 0' }}>Eksplorasi tabel riwayat dan cari spesifik dokumen.</p>
         <div style={{ display: 'flex', gap: '0.5rem', overflowX: 'auto', paddingBottom: '0.25rem', WebkitOverflowScrolling: 'touch' }}>
           {[
             {
               label: 'Semua',
               active: !startDate && !endDate,
               onClick: () => { setStartDate(''); setEndDate(''); },
             },
             {
               label: 'Tahun Ini',
               active: startDate === `${new Date().getFullYear()}-01-01` && !endDate,
               onClick: () => { setStartDate(`${new Date().getFullYear()}-01-01`); setEndDate(''); },
             },
             {
               label: 'Bulan Ini',
               active: startDate === `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}-01` && !endDate,
               onClick: () => {
                 const now = new Date();
                 setStartDate(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`);
                 setEndDate('');
               },
             },
             {
               label: 'Hari Ini',
               active: startDate === new Date().toISOString().slice(0, 10) && endDate === new Date().toISOString().slice(0, 10),
               onClick: () => {
                 const today = new Date().toISOString().slice(0, 10);
                 setStartDate(today);
                 setEndDate(today);
               },
             },
           ].map((chip) => (
             <button
               key={chip.label}
               type="button"
               onClick={chip.onClick}
               style={{
                 padding: '0.35rem 0.85rem',
                 borderRadius: '999px',
                 border: chip.active ? '1px solid var(--primary)' : '1px solid var(--border-color)',
                 background: chip.active ? 'rgba(26, 115, 232, 0.14)' : 'var(--surface)',
                 color: chip.active ? 'var(--primary)' : 'var(--text-muted)',
                 fontSize: '0.78rem',
                 fontWeight: '700',
                 cursor: 'pointer',
                 whiteSpace: 'nowrap',
                 flexShrink: 0,
               }}
             >
               {chip.label}
             </button>
           ))}
         </div>
      </div>

      {/* SEARCH & FILTERS BAR */}
      <div className="filter-card" style={{ padding: '1rem 1.25rem', marginBottom: '1.25rem' }}>
        <div className="filter-mobile-header" onClick={() => setShowFilters(!showFilters)}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"></polygon></svg>
            <span>Filter & Pencarian</span>
          </div>
          <svg 
            className={showFilters ? 'rotate' : ''} 
            width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"
          >
            <polyline points="6 9 12 15 18 9"></polyline>
          </svg>
        </div>

        <div className={`filter-expandable ${showFilters ? 'show' : ''}`}>
          <div className="filter-grid" style={{ gap: '0.75rem', alignItems: 'end' }}>
            <div className="filter-group">
              <label>Pencarian</label>
              <input 
                ref={searchInputRef}
                type="text" 
                className="filter-input"
                placeholder="Cari perihal, nomor, atau tujuan..." 
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                suppressHydrationWarning
              />
            </div>

            <div className="filter-group">
              <label>Kategori Jenis</label>
              <select className="filter-select" value={jenisFilter} onChange={(e) => setJenisFilter(e.target.value)}>
                {jenisOptions.map(j => <option key={j.value} value={j.value}>{j.label}</option>)}
              </select>
            </div>

            <div className="filter-group">
              <label>Dari Tanggal</label>
              <input className="filter-input" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} onClick={(e) => e.currentTarget.showPicker?.()} style={{ minWidth: '145px', width: '100%', cursor: 'pointer' }} suppressHydrationWarning />
            </div>

            <div className="filter-group">
              <label>Sampai Tanggal</label>
              <input className="filter-input" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} onClick={(e) => e.currentTarget.showPicker?.()} style={{ minWidth: '145px', width: '100%', cursor: 'pointer' }} suppressHydrationWarning />
            </div>

            <div className="filter-group">
              <label>Triwulan</label>
              <select
                className="filter-select"
                value={(() => {
                  const year = new Date().getFullYear();
                  if (startDate === `${year}-01-01` && endDate === `${year}-03-31`) return '1';
                  if (startDate === `${year}-04-01` && endDate === `${year}-06-30`) return '2';
                  if (startDate === `${year}-07-01` && endDate === `${year}-09-30`) return '3';
                  if (startDate === `${year}-10-01` && endDate === `${year}-12-31`) return '4';
                  return '';
                })()}
                onChange={(e) => {
                  const val = e.target.value;
                  if (!val) {
                    setStartDate('');
                    setEndDate('');
                  } else {
                    handleQuarter(val);
                  }
                }}
              >
                <option value="">Semua Triwulan</option>
                <option value="1">Triwulan 1 (Jan - Mar)</option>
                <option value="2">Triwulan 2 (Apr - Jun)</option>
                <option value="3">Triwulan 3 (Jul - Sep)</option>
                <option value="4">Triwulan 4 (Okt - Des)</option>
              </select>
            </div>
          </div>

          <div className="quick-filter-bar" style={{ marginTop: '0.75rem', paddingTop: '0.75rem', justifyContent: 'flex-end' }}>
            <button 
              className="btn-reset-filter"
              onClick={() => { 
                setStartDate(''); 
                setEndDate(''); 
                setJenisFilter(''); 
                setSearch(''); 
              }}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M23 4v6h-6"></path>
                <path d="M1 20v-6h6"></path>
                <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path>
              </svg>
              Reset Filter
            </button>
          </div>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      <div className="card table-container" style={{ padding: 0 }}>
        {loading ? (
          <div style={{ padding: '2rem', textAlign: 'center' }}>Memuat data arsip...</div>
        ) : filteredSurat.length === 0 ? (
          <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
            Tidak ditemukan data surat yang sesuai dengan kriteria.
          </div>
        ) : (
          <>
            <div className="dashboard-table-scroll" style={{ overflowX: 'auto' }}>
            <table className="table-responsive-stack" style={{ borderCollapse: 'separate', borderSpacing: 0 }}>
              <thead>
                <tr>
                  <th style={{ width: '50px', textAlign: 'center' }}>No</th>
                  <th 
                    onClick={() => toggleSort('jenisSurat')}
                    style={{ width: '130px', padding: '1.25rem', cursor: 'pointer', whiteSpace: 'nowrap' }}
                  >
                    Status {renderSortIcon('jenisSurat')}
                  </th>
                  <th 
                    onClick={() => toggleSort('noUrut')} 
                    style={{ width: '220px', cursor: 'pointer', whiteSpace: 'nowrap' }}
                  >
                    Nomor Surat {renderSortIcon('noUrut')}
                  </th>
                  <th 
                    onClick={() => toggleSort('tanggalSurat')} 
                    style={{ width: '150px', cursor: 'pointer', whiteSpace: 'nowrap' }}
                  >
                    Tanggal {renderSortIcon('tanggalSurat')}
                  </th>
                  <th 
                    onClick={() => toggleSort('pembuatSurat')} 
                    style={{ width: '150px', cursor: 'pointer', whiteSpace: 'nowrap' }}
                  >
                    Pembuat {renderSortIcon('pembuatSurat')}
                  </th>
                  <th style={{ width: '180px' }}>Tujuan</th>
                  <th>Perihal</th>
                  <th style={{ width: '280px', textAlign: 'center' }}>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {filteredSurat.map((surat, index) => {
                  const rowNumber = (page - 1) * ITEMS_PER_PAGE + index + 1;
                  return (
                    <tr key={surat.$id}>
                      <td data-label="No" style={{ textAlign: 'center', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                        {rowNumber}
                      </td>
                      <td data-label="Status" style={{ padding: '1.25rem' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                          <span style={{ 
                            fontSize: '0.65rem', 
                            padding: '0.2rem 0.6rem', 
                            borderRadius: '4px',
                            background: 'rgba(255,255,255,0.05)',
                            color: 'var(--text-main)',
                            fontWeight: '700',
                            textAlign: 'center',
                            border: '1px solid rgba(255,255,255,0.1)',
                            width: 'fit-content',
                            letterSpacing: '0.5px'
                          }}>
                            {surat.jenisSurat}
                          </span>
                        </div>
                      </td>
                    <td data-label="Nomor Surat" style={{ fontWeight: '600', color: 'var(--primary)', fontSize: '0.9rem' }}>
                      {surat.nomorSurat ? surat.nomorSurat.replace(/\/[A-Z0-9_-]+\/DPTKKUMKM\//, '/DPTKKUMKM/') : '-'}
                    </td>
                    <td data-label="Tanggal" style={{ fontSize: '0.85rem' }}>{surat.tanggalSurat ? formatDate(surat.tanggalSurat) : '-'}</td>
                    <td data-label="Pembuat">
                      <span className="badge" style={{ backgroundColor: 'rgba(168, 199, 250, 0.1)', color: 'var(--primary)', fontWeight: '600' }}>
                        {surat.pembuatSurat}
                      </span>
                    </td>
                    <td data-label="Tujuan" style={{ fontSize: '0.9rem' }}>{surat.tujuanSurat}</td>
                    <td data-label="Perihal" style={{ lineHeight: '1.5', fontSize: '0.9rem', color: 'var(--text-muted)', paddingRight: '2rem' }}>
                      {surat.perihal || '-'}
                    </td>
                    <td data-label="Aksi" style={{ textAlign: 'center' }}>
                      <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'center', alignItems: 'center' }}>
                        {user && (
                          <>
                            {(role !== 'pembuat_surat' || surat.pembuatSurat === user.name) && (
                              <Link 
                                href={`/edit-surat/${surat.$id}`}
                                title="Ubah Data"
                                style={{ 
                                  width: '36px',
                                  height: '36px',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  borderRadius: '10px',
                                  transition: 'all 0.2s',
                                  textDecoration: 'none',
                                  color: 'var(--text-main)',
                                  background: 'rgba(255, 255, 255, 0.05)',
                                  border: '1px solid rgba(255, 255, 255, 0.1)',
                                }}
                              >
                                <IconEdit />
                              </Link>
                            )}
                            {(role === 'superadmin' || role === 'admin') && (
                              <button
                                onClick={() => handleDelete(surat.$id, surat.nomorSurat)}
                                title="Hapus Permanen"
                                style={{ 
                                  width: '36px',
                                  height: '36px',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  borderRadius: '10px',
                                  background: 'rgba(255, 68, 68, 0.05)',
                                  border: '1px solid rgba(255, 68, 68, 0.1)',
                                  color: '#ff4444',
                                  cursor: 'pointer',
                                  transition: 'all 0.2s'
                                }}
                              >
                                <IconTrash />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
            </div>

            {/* PAGINATION CONTROLS */}
            <div className="pagination-controls">
              <div className="pagination-info">
                <strong>{Math.min((page - 1) * ITEMS_PER_PAGE + 1, total)}</strong>
                <span> – </span>
                <strong>{Math.min(page * ITEMS_PER_PAGE, total)}</strong>
                <span> dari </span>
                <strong>{total}</strong>
                <span> surat</span>
              </div>
              <div className="pagination-buttons">
                <button 
                  className="btn-primary" 
                  style={{ width: 'auto', padding: '0.45rem 1rem', fontSize: '0.82rem' }}
                  disabled={page === 1}
                  onClick={() => setPage(p => p - 1)}
                >
                  ← Sebelumnya
                </button>
                <div className="pagination-page-label">
                  {page} / {Math.ceil(total / ITEMS_PER_PAGE)}
                </div>
                <button 
                  className="btn-primary" 
                  style={{ width: 'auto', padding: '0.45rem 1rem', fontSize: '0.82rem' }}
                  disabled={page * ITEMS_PER_PAGE >= total}
                  onClick={() => setPage(p => p + 1)}
                >
                  Selanjutnya →
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      {/* MODAL KONFIRMASI HAPUS */}
      </div>
      </div>

      {/* 3 Tombol Melayang di Bawah Layar Mobile */}
      <div className="mobile-floating-actions">
        <button
          type="button"
          onClick={() => tableRef.current?.scrollIntoView({ behavior: 'smooth' })}
          className="mobile-fab-btn mobile-fab-secondary"
        >
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          Cari
        </button>
        <Link href="/surat-baru" className="mobile-fab-btn mobile-fab-center-primary" title="Buat Nomor Baru">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
            <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
          </svg>
        </Link>
        <Link href="/template-surat" className="mobile-fab-btn mobile-fab-secondary">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" />
          </svg>
          Template
        </Link>
      </div>

      {deleteModal.open && (
        <div className="modal-overlay" onClick={() => !deleteModal.deleting && setDeleteModal({ open: false, id: null, nomorSurat: '', deleting: false })}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '430px' }}>
            <div
              className="modal-icon"
              style={{
                background: 'rgba(242, 184, 181, 0.14)',
                color: 'var(--error)',
                border: '1px solid rgba(242, 184, 181, 0.35)',
              }}
            >
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="3 6 5 6 21 6" />
                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                <line x1="10" y1="11" x2="10" y2="17" />
                <line x1="14" y1="11" x2="14" y2="17" />
              </svg>
            </div>
            <h3 style={{ fontSize: '1.35rem', fontWeight: '800', color: 'var(--text-main)', margin: '0 0 0.5rem 0' }}>
              Hapus Data Surat?
            </h3>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.5, marginBottom: '1rem' }}>
              Yakin ingin menghapus surat berikut secara permanen? Riwayat data akan tetap disimpan di Audit Log untuk pemulihan.
            </p>
            <div
              style={{
                marginBottom: '1.5rem',
                padding: '0.85rem 1rem',
                borderRadius: '12px',
                background: 'rgba(26, 115, 232, 0.08)',
                border: '1px solid var(--border-color)',
              }}
            >
              <span className="modal-number" style={{ fontSize: '0.95rem', color: 'var(--primary)', fontWeight: '700' }}>
                {deleteModal.nomorSurat}
              </span>
            </div>
            <div className="modal-actions" style={{ display: 'flex', gap: '0.75rem' }}>
              <button
                type="button"
                disabled={deleteModal.deleting}
                onClick={() => setDeleteModal({ open: false, id: null, nomorSurat: '', deleting: false })}
                style={{
                  flex: 1,
                  padding: '0.75rem 1rem',
                  borderRadius: '10px',
                  border: '1px solid var(--border-color)',
                  background: 'transparent',
                  color: 'var(--text-main)',
                  fontWeight: '600',
                  cursor: deleteModal.deleting ? 'not-allowed' : 'pointer',
                }}
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deleteModal.deleting}
                onClick={confirmDelete}
                style={{
                  flex: 1,
                  padding: '0.75rem 1rem',
                  borderRadius: '10px',
                  border: 'none',
                  background: 'var(--error)',
                  color: '#fff',
                  fontWeight: '700',
                  cursor: deleteModal.deleting ? 'not-allowed' : 'pointer',
                  opacity: deleteModal.deleting ? 0.7 : 1,
                }}
              >
                {deleteModal.deleting ? 'Menghapus...' : 'Ya, Hapus'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
