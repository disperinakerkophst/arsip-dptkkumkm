'use client';
import { useState, useEffect } from 'react';
import { getList, formatExportTimestamp, NODE_SURAT, NODE_JENIS, NODE_KLASIFIKASI } from '@/lib/firebase';
import { useAuth } from '@/context/AuthContext';
import { useRouter } from 'next/navigation';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { PieChart, Pie, Cell, BarChart, Bar, AreaChart, Area, CartesianGrid, XAxis, YAxis, ResponsiveContainer, Tooltip as RechartsTooltip } from 'recharts';

const BULAN = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

const CHART_COLORS = [
  '#A8C7FA', '#6DD58C', '#F6C177', '#F28B82', '#C58AF9', '#78D9EC', '#FDD663', '#FF9EBB'
];

export default function LaporanPage() {
  const { user, role, loading: authLoading } = useAuth();
  const router = useRouter();

  const [tahunPilihan, setTahunPilihan] = useState([]);
  const [tahun, setTahun] = useState('');
  const [bulan, setBulan] = useState('all'); // 'all' or '0'-'11'
  const [jenisSuratList, setJenisSuratList] = useState([]);
  const [klasifikasiList, setKlasifikasiList] = useState([]);
  
  const [dataLaporan, setDataLaporan] = useState([]);
  const [allDocsForReport, setAllDocsForReport] = useState([]);
  const [totalSurat, setTotalSurat] = useState(0);
  const [loading, setLoading] = useState(false);
  const [pdfPreview, setPdfPreview] = useState(null);
  const [hoveredSeg, setHoveredSeg] = useState(null);

  // State untuk penandatangan
  const [ttd, setTtd] = useState({
    mengetahuiNama: '',
    mengetahuiNip: '',
    mengetahuiJabatan: 'Kepala Dinas',
    pjNama: '',
    pjNip: '',
    pjJabatan: 'Admin Sistem'
  });

  useEffect(() => {
    const currentYear = new Date().getFullYear();
    const years = [
      currentYear.toString(),
      (currentYear - 1).toString(),
      (currentYear - 2).toString()
    ];
    setTahunPilihan(years);
    setTahun(years[0]);

    // Fetch Configs
    const fetchConfig = async () => {
      try {
        const [resJenis, resKlas] = await Promise.all([
          getList(NODE_JENIS),
          getList(NODE_KLASIFIKASI)
        ]);
        setJenisSuratList(resJenis);
        setKlasifikasiList(resKlas);
      } catch (err) {
        console.error('Error fetching config', err);
      }
    };
    fetchConfig();
  }, []);

  useEffect(() => {
    if (!authLoading) {
      if (!user) {
        router.push('/login');
      }
    }
  }, [user, role, authLoading, router]);

  useEffect(() => {
    if (user && tahun && jenisSuratList.length >= 0) {
      fetchLaporanData();
    }
  }, [tahun, bulan, user, jenisSuratList]);

  const fetchLaporanData = async () => {
    if (!tahun) return;
    setLoading(true);
    try {
      const yearStr = tahun.toString();
      let startDate, endDate;

      if (bulan === 'all') {
        startDate = `${yearStr}-01-01T00:00:00.000Z`;
        endDate = `${yearStr}-12-31T23:59:59.999Z`;
      } else {
        const m = parseInt(bulan);
        const lastDay = new Date(parseInt(yearStr), m + 1, 0).getDate();
        const monthStr = (m + 1).toString().padStart(2, '0');
        startDate = `${yearStr}-${monthStr}-01T00:00:00.000Z`;
        endDate = `${yearStr}-${monthStr}-${lastDay}T23:59:59.999Z`;
      }

      const startMs = new Date(startDate).getTime();
      const endMs = new Date(endDate).getTime();

      const rawDocs = await getList(NODE_SURAT);
      const allDocuments = rawDocs.filter((doc) => {
        if (!doc.tanggalSurat) return false;
        const ms = new Date(doc.tanggalSurat).getTime();
        return !isNaN(ms) && ms >= startMs && ms <= endMs;
      });

      setAllDocsForReport(allDocuments);
      setTotalSurat(allDocuments.length);

      let groupedData = [];

      if (bulan === 'all') {
        groupedData = BULAN.map((namaBulan, index) => {
          const suratBulanIni = allDocuments.filter(doc => {
            if (!doc.tanggalSurat) return false;
            return new Date(doc.tanggalSurat).getMonth() === index;
          });

          const counts = {};
          jenisSuratList.forEach(j => counts[j.code] = 0);
          let lainnya = 0;

          suratBulanIni.forEach(doc => {
            if (counts[doc.jenisSurat] !== undefined) {
              counts[doc.jenisSurat]++;
            } else {
              lainnya++;
            }
          });

          return {
            label: namaBulan,
            total: suratBulanIni.length,
            counts,
            lainnya
          };
        });
      } else {
        const m = parseInt(bulan);
        const lastDay = new Date(parseInt(yearStr), m + 1, 0).getDate();
        
        for (let i = 1; i <= lastDay; i++) {
          const suratHariIni = allDocuments.filter(doc => {
            if (!doc.tanggalSurat) return false;
            return new Date(doc.tanggalSurat).getDate() === i;
          });

          const counts = {};
          jenisSuratList.forEach(j => counts[j.code] = 0);
          let lainnya = 0;

          suratHariIni.forEach(doc => {
            if (counts[doc.jenisSurat] !== undefined) {
              counts[doc.jenisSurat]++;
            } else {
              lainnya++;
            }
          });

          groupedData.push({
            label: `${i} ${BULAN[m]}`,
            total: suratHariIni.length,
            counts,
            lainnya
          });
        }
      }

      setDataLaporan(groupedData);
    } catch (err) {
      console.error('Error fetching report', err);
    } finally {
      setLoading(false);
    }
  };

  const generatePDF = () => {
    const doc = new jsPDF('l', 'mm', 'a4');
    const isMonthly = bulan !== 'all';
    const periodName = isMonthly ? `${BULAN[parseInt(bulan)]} ${tahun}` : `Tahun ${tahun}`;

    // Header
    // Note: Pastikan file logo_hst.png sudah ada di folder public/
    try {
      // Perkecil logo sedikit
      doc.addImage('/logo_hst.png', 'PNG', 15, 8, 15, 18);
    } catch (e) {
      console.warn("Logo tidak ditemukan di /public/logo_hst.png");
    }

    doc.setFontSize(14);
    doc.setFont('helvetica', 'bold');
    doc.text('PEMERINTAH KABUPATEN HULU SUNGAI TENGAH', 155, 15, { align: 'center' });
    doc.text('DINAS PERINDUSTRIAN, TENAGA KERJA, KOPERASI DAN UMKM', 155, 22, { align: 'center' });
    doc.setFontSize(11);
    doc.setFont('helvetica', 'normal');
    doc.text('Jl. H. Sibli Imansyah, Kel. Barabai Barat, Kec. Barabai, Kab. Hulu Sungai Tengah, Kalimantan Selatan 71352', 155, 28, { align: 'center' });
    doc.line(14, 32, 282, 32);
    doc.setLineWidth(1);
    doc.line(14, 33, 282, 33);

    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.text(`LAPORAN STATISTIK PENOMORAN SURAT KELUAR`, 148, 42, { align: 'center' });
    doc.text(`PERIODE: ${periodName.toUpperCase()}`, 148, 48, { align: 'center' });

    const tableStartY = 55;

    // Table 1: Monthly Summary
    let mainTableData = [];
    if (!isMonthly) {
      mainTableData = dataLaporan.map(item => [
        item.label,
        item.total.toString(),
        ...jenisSuratList.map(j => (item.counts[j.code] || 0).toString()),
        item.lainnya.toString()
      ]);
    } else {
      const totalCounts = {};
      jenisSuratList.forEach(j => totalCounts[j.code] = 0);
      let totalLainnya = 0;
      allDocsForReport.forEach(doc => {
         if (totalCounts[doc.jenisSurat] !== undefined) totalCounts[doc.jenisSurat]++;
         else totalLainnya++;
      });
      mainTableData = [[
        BULAN[parseInt(bulan)],
        totalSurat.toString(),
        ...jenisSuratList.map(j => (totalCounts[j.code] || 0).toString()),
        totalLainnya.toString()
      ]];
    }

    const grandTotalRow = [
      "TOTAL",
      totalSurat.toString(),
      ...jenisSuratList.map(j => {
        if (!isMonthly) return (dataLaporan.reduce((acc, curr) => acc + (curr.counts[j.code] || 0), 0)).toString();
        return allDocsForReport.filter(d => d.jenisSurat === j.code).length.toString();
      }),
      (!isMonthly ? dataLaporan.reduce((acc, curr) => acc + curr.lainnya, 0) : allDocsForReport.filter(d => !jenisSuratList.some(j => j.code === d.jenisSurat)).length).toString()
    ];
    mainTableData.push(grandTotalRow);

    autoTable(doc, {
      head: [["Bulan", "Total", ...jenisSuratList.map(j => j.code), "Lainnya"]],
      body: mainTableData,
      startY: tableStartY,
      theme: 'grid',
      styles: { fontSize: 8, cellPadding: 2 },
      margin: { bottom: 20 },
      headStyles: { fillColor: [44, 62, 80], textColor: [255, 255, 255], fontStyle: 'bold' },
      didParseCell: function(data) {
        if (data.row.index === mainTableData.length - 1) {
          data.cell.styles.fontStyle = 'bold';
          data.cell.styles.fillColor = [230, 230, 230];
        }
      }
    });

    let currentY = doc.lastAutoTable.finalY + 5;

    // Neat Legend Table - Max 3 rows
    doc.setFontSize(8);
    doc.setFont('helvetica', 'bold');
    doc.text('Keterangan Kode Jenis Surat:', 14, currentY);
    
    // Calculate columns needed to keep it within 3 rows
    const numRows = 3;
    const numCols = Math.ceil(jenisSuratList.length / numRows);
    const legendData = [];
    
    for (let r = 0; r < numRows; r++) {
      const row = [];
      for (let c = 0; c < numCols; c++) {
        const index = c * numRows + r;
        if (index < jenisSuratList.length) {
          const j = jenisSuratList[index];
          row.push(`${j.code}: ${j.label}`);
        } else {
          row.push("");
        }
      }
      legendData.push(row);
    }

    autoTable(doc, {
      body: legendData,
      startY: currentY + 2,
      theme: 'plain',
      styles: { 
        fontSize: 7, 
        cellPadding: 0.5, 
        fontStyle: 'italic', 
        color: [100, 100, 100],
        minCellWidth: 30
      },
      margin: { left: 14, bottom: 20 }
    });

    currentY = doc.lastAutoTable.finalY + 10;

    // Category Recap
    if (currentY > 180) { doc.addPage(); currentY = 20; }
    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.text('REKAPITULASI KATEGORI ARSIP', 14, currentY);
    currentY += 5;

    // Recap 1: Jenis Surat
    const jenisRows = jenisSuratList.map(j => {
      const count = allDocsForReport.filter(d => d.jenisSurat === j.code).length;
      return [j.label, j.code, count.toString(), ((count/totalSurat)*100 || 0).toFixed(1) + '%'];
    }).filter(r => parseInt(r[2]) > 0);

    autoTable(doc, {
      head: [['Nama Jenis', 'Kode', 'Jumlah', '%']],
      body: jenisRows,
      startY: currentY,
      margin: { left: 14, bottom: 20 },
      tableWidth: 80,
      styles: { fontSize: 8 },
      headStyles: { fillColor: [52, 152, 219] }
    });

    // Recap 2: Klasifikasi
    const klasRows = klasifikasiList.map(k => {
      const count = allDocsForReport.filter(d => d.klasifikasiSurat === k.code).length;
      return [k.label, k.code, count.toString()];
    }).filter(r => parseInt(r[2]) > 0);

    autoTable(doc, {
      head: [['Klasifikasi', 'Kode', 'Jml']],
      body: klasRows,
      startY: currentY,
      margin: { left: 100, bottom: 20 },
      tableWidth: 85,
      styles: { fontSize: 8 },
      headStyles: { fillColor: [46, 204, 113] }
    });

    const recapFinalY = doc.lastAutoTable.finalY;
    
    // Fleksibilitas: Jika ruang sempit, kecilkan gap tanda tangan
    let gap = 20;
    let signatureY = recapFinalY + gap;
    
    if (signatureY > 165) {
      // Coba kecilkan gap ke 10mm jika itu membantu muat di halaman ini
      if (recapFinalY + 10 <= 165) {
        signatureY = recapFinalY + 10;
      } else {
        doc.addPage();
        signatureY = 30;
      }
    }

    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    
    const col1X = 50; 
    const col2X = 220; 

    // Tanggal
    doc.text(`Barabai, ${new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}`, col2X, signatureY - 5);

    // Kolom 1: Mengetahui
    doc.text('Mengetahui,', col1X, signatureY);
    doc.text(ttd.mengetahuiJabatan, col1X, signatureY + 5);
    doc.setFont('helvetica', 'bold');
    doc.text(ttd.mengetahuiNama || '..........................................', col1X, signatureY + 25);
    doc.setFont('helvetica', 'normal');
    doc.text(ttd.mengetahuiNip ? `NIP. ${ttd.mengetahuiNip}` : 'NIP. ..........................................', col1X, signatureY + 30);

    // Kolom 2: Penanggung Jawab
    doc.text('Penanggung Jawab,', col2X, signatureY);
    doc.text(ttd.pjJabatan, col2X, signatureY + 5);
    doc.setFont('helvetica', 'bold');
    doc.text(ttd.pjNama || '..........................................', col2X, signatureY + 25);
    doc.setFont('helvetica', 'normal');
    doc.text(ttd.pjNip ? `NIP. ${ttd.pjNip}` : 'NIP. ..........................................', col2X, signatureY + 30);

    return doc;
  };

  const handleExportPDF = () => {
    const doc = generatePDF();
    const periodName = bulan !== 'all' ? `${BULAN[parseInt(bulan)]}_${tahun}` : `Tahun_${tahun}`;
    doc.save(`Laporan_Statistik_${periodName}_${formatExportTimestamp()}.pdf`);
  };

  const handleExportExcel = () => {
    const isMonthly = bulan !== 'all';
    const periodName = isMonthly ? `${BULAN[parseInt(bulan)]} ${tahun}` : `Tahun ${tahun}`;
    const filePeriod = isMonthly ? `${BULAN[parseInt(bulan)]}_${tahun}` : `Tahun_${tahun}`;

    const jenisMap = Object.fromEntries(jenisSuratList.map(j => [j.code, j.label]));
    const klasMap = Object.fromEntries(klasifikasiList.map(k => [k.code, k.label]));

    const sortedDocs = [...allDocsForReport].sort((a, b) => {
      const tA = new Date(a.tanggalSurat || a.$createdAt || 0).getTime();
      const tB = new Date(b.tanggalSurat || b.$createdAt || 0).getTime();
      return tA - tB;
    });

    const escapeHtml = (val) => String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

    const rowsHtml = sortedDocs.length > 0
      ? sortedDocs.map((d, idx) => {
          const tglRaw = d.tanggalSurat || d.$createdAt;
          const tglFormatted = tglRaw
            ? new Date(tglRaw).toLocaleDateString('id-ID', { day: '2-digit', month: '2-digit', year: 'numeric' })
            : '-';
          const jenisLabel = jenisMap[d.jenisSurat] ? `${d.jenisSurat} - ${jenisMap[d.jenisSurat]}` : (d.jenisSurat || '-');
          const klasLabel = klasMap[d.klasifikasiSurat] ? `${d.klasifikasiSurat} - ${klasMap[d.klasifikasiSurat]}` : (d.klasifikasiSurat || '-');
          return `
            <tr>
              <td style="text-align:center;">${idx + 1}</td>
              <td style="mso-number-format:'\\@'; font-weight:bold;">${escapeHtml(d.nomorSurat || '-')}</td>
              <td style="text-align:center;">${escapeHtml(tglFormatted)}</td>
              <td>${escapeHtml(jenisLabel)}</td>
              <td>${escapeHtml(klasLabel)}</td>
              <td>${escapeHtml(d.perihal || '-')}</td>
              <td>${escapeHtml(d.tujuan || d.penerima || '-')}</td>
              <td>${escapeHtml(d.pembuat || d.createdBy || '-')}</td>
            </tr>
          `;
        }).join('')
      : `<tr><td colspan="8" style="text-align:center; padding:12px;">Tidak ada data penomoran surat pada periode ini.</td></tr>`;

    const tanggalCetak = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });

    const htmlContent = `
      <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
      <head>
        <meta charset="utf-8" />
        <style>
          body { font-family: Arial, sans-serif; font-size: 11pt; }
          .kop-title-1 { font-size: 13pt; font-weight: bold; text-align: center; }
          .kop-title-2 { font-size: 14pt; font-weight: bold; text-align: center; }
          .kop-addr { font-size: 10pt; text-align: center; border-bottom: 3px double #000000; padding-bottom: 6px; }
          .report-title { font-size: 12pt; font-weight: bold; text-align: center; }
          table.data { border-collapse: collapse; width: 100%; }
          table.data th, table.data td { border: 1px solid #000000; padding: 6px 8px; vertical-align: top; }
          table.data th { background-color: #2c3e50; color: #ffffff; font-weight: bold; text-align: center; }
        </style>
      </head>
      <body>
        <table>
          <tr><td colspan="8" class="kop-title-1">PEMERINTAH KABUPATEN HULU SUNGAI TENGAH</td></tr>
          <tr><td colspan="8" class="kop-title-2">DINAS PERINDUSTRIAN, TENAGA KERJA, KOPERASI DAN UMKM</td></tr>
          <tr><td colspan="8" class="kop-addr">Jl. H. Sibli Imansyah, Kel. Barabai Barat, Kec. Barabai, Kab. Hulu Sungai Tengah, Kalimantan Selatan 71352</td></tr>
          <tr><td colspan="8"></td></tr>
          <tr><td colspan="8" class="report-title">DATA PENOMORAN SURAT KELUAR</td></tr>
          <tr><td colspan="8" class="report-title">PERIODE: ${escapeHtml(periodName.toUpperCase())}</td></tr>
          <tr><td colspan="8"></td></tr>
        </table>
        <table class="data">
          <thead>
            <tr>
              <th>No</th>
              <th>Nomor Surat</th>
              <th>Tanggal Surat</th>
              <th>Jenis Surat</th>
              <th>Klasifikasi</th>
              <th>Perihal</th>
              <th>Tujuan / Penerima</th>
              <th>Pembuat</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>
        <br />
        <table>
          <tr>
            <td colspan="4"></td>
            <td colspan="4" style="text-align:center;">Barabai, ${escapeHtml(tanggalCetak)}</td>
          </tr>
          <tr>
            <td colspan="4" style="text-align:center;">Mengetahui,<br/>${escapeHtml(ttd.mengetahuiJabatan)}</td>
            <td colspan="4" style="text-align:center;">Penanggung Jawab,<br/>${escapeHtml(ttd.pjJabatan)}</td>
          </tr>
          <tr><td colspan="8"></td></tr>
          <tr><td colspan="8"></td></tr>
          <tr>
            <td colspan="4" style="text-align:center; font-weight:bold;">${escapeHtml(ttd.mengetahuiNama || '..........................................')}</td>
            <td colspan="4" style="text-align:center; font-weight:bold;">${escapeHtml(ttd.pjNama || '..........................................')}</td>
          </tr>
          <tr>
            <td colspan="4" style="text-align:center;">${ttd.mengetahuiNip ? `NIP. ${escapeHtml(ttd.mengetahuiNip)}` : 'NIP. ..........................................'}</td>
            <td colspan="4" style="text-align:center;">${ttd.pjNip ? `NIP. ${escapeHtml(ttd.pjNip)}` : 'NIP. ..........................................'}</td>
          </tr>
        </table>
      </body>
      </html>
    `;

    const blob = new Blob(['\ufeff', htmlContent], { type: 'application/vnd.ms-excel;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Data_Penomoran_Surat_${filePeriod}_${formatExportTimestamp()}.xls`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  useEffect(() => {
    if (dataLaporan.length > 0 && !loading) {
      const doc = generatePDF();
      setPdfPreview(doc.output('datauristring'));
    }
  }, [dataLaporan, loading, ttd]);

  if (authLoading || !user) {
    return <div style={{ padding: '3rem', textAlign: 'center' }}>Memverifikasi otorisasi...</div>;
  }

  const maxVal = Math.max(...dataLaporan.map(d => d.total), 1);

  const klasifikasiMap = {};
  klasifikasiList.forEach(k => { klasifikasiMap[k.code] = k.label; });

  const klasCounts = {};
  const tujuanCounts = {};
  allDocsForReport.forEach(doc => {
    if (doc.klasifikasiSurat) {
      klasCounts[doc.klasifikasiSurat] = (klasCounts[doc.klasifikasiSurat] || 0) + 1;
    }
    if (doc.tujuanSurat) {
      doc.tujuanSurat
        .split(',')
        .map(s => s.trim())
        .filter(Boolean)
        .forEach(t => {
          tujuanCounts[t] = (tujuanCounts[t] || 0) + 1;
        });
    }
  });

  const klasifikasiPieData = Object.keys(klasCounts)
    .map(k => ({ name: k, value: klasCounts[k] }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 5);

  const tujuanChartData = Object.keys(tujuanCounts)
    .map(k => ({ name: k, value: tujuanCounts[k] }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 5);

  const jenisCounts = {};
  allDocsForReport.forEach(doc => {
    const j = doc.jenisSurat || 'Lainnya';
    jenisCounts[j] = (jenisCounts[j] || 0) + 1;
  });
  const jenisLabelMap = Object.fromEntries(jenisSuratList.map(j => [j.code, j.label]));
  const topJenisList = Object.keys(jenisCounts)
    .map(k => ({ name: k, fullName: jenisLabelMap[k] || k, value: jenisCounts[k] }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 5);
  const bulanNames = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const topJenisKeys = topJenisList.map(item => item.name);
  const jenisLineData = bulanNames.map(name => {
    const row = { name };
    topJenisKeys.forEach(k => { row[k] = 0; });
    return row;
  });
  allDocsForReport.forEach(doc => {
    const j = doc.jenisSurat || 'Lainnya';
    if (doc.tanggalSurat && topJenisKeys.includes(j)) {
      const m = new Date(doc.tanggalSurat).getMonth();
      if (!isNaN(m) && m >= 0 && m < 12) {
        jenisLineData[m][j] += 1;
      }
    }
  });

  return (
    <div className="card" style={{ maxWidth: '1200px', margin: '0 auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem', marginBottom: '2rem' }}>
        <div>
          <h2 style={{ margin: 0, marginBottom: '0.5rem' }}>Laporan Statistik Penomoran</h2>
          <p style={{ color: 'var(--text-muted)', margin: 0 }}> Ringkasan penerbitan surat berdasarkan kategori. </p>
        </div>
        
        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <select 
            value={bulan} 
            onChange={(e) => setBulan(e.target.value)}
            style={{ padding: '0.5rem 1rem', borderRadius: '8px', background: 'rgba(255,255,255,0.05)', color: 'var(--text-main)', border: '1px solid var(--border-color)' }}
          >
            <option value="all">Seluruh Bulan</option>
            {BULAN.map((b, i) => <option key={i} value={i.toString()}>{b}</option>)}
          </select>

          <select 
            value={tahun} 
            onChange={(e) => setTahun(e.target.value)}
            style={{ padding: '0.5rem 1rem', borderRadius: '8px', background: 'rgba(255,255,255,0.05)', color: 'var(--text-main)', border: '1px solid var(--border-color)' }}
          >
            {tahunPilihan.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>
      </div>

      {/* Grafik Daftar Klasifikasi Surat & Tujuan Terbanyak */}
      {!loading && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1.5rem', marginBottom: '2rem' }}>
          <div style={{ background: 'rgba(255,255,255,0.02)', padding: '1.5rem', borderRadius: '16px', border: '1px solid var(--border-color)', display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <h4 style={{ margin: 0 }}>Daftar Klasifikasi Surat</h4>
              <span className="badge" style={{ background: 'rgba(168, 199, 250, 0.1)', color: 'var(--primary)', fontWeight: 'bold' }}>Top 5</span>
            </div>
            <div style={{ flex: 1, width: '100%', minHeight: '260px', display: 'flex', flexDirection: 'column' }}>
              {klasifikasiPieData.length > 0 ? (
                <>
                  <div style={{ height: '190px', width: '100%' }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={klasifikasiPieData}
                          cx="50%"
                          cy="50%"
                          innerRadius={55}
                          outerRadius={85}
                          paddingAngle={4}
                          dataKey="value"
                          stroke="none"
                        >
                          {klasifikasiPieData.map((entry, index) => (
                            <Cell key={`klas-cell-${index}`} fill={CHART_COLORS[index % CHART_COLORS.length]} />
                          ))}
                        </Pie>
                        <RechartsTooltip
                          formatter={(value, name) => [value, klasifikasiMap[name] || `Klasifikasi (${name})`]}
                          contentStyle={{ backgroundColor: 'rgba(30, 31, 32, 0.95)', border: '1px solid #444746', borderRadius: '8px', color: '#fff', backdropFilter: 'blur(10px)' }}
                          itemStyle={{ color: '#E3E3E3' }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '0.6rem', marginTop: 'auto', paddingTop: '1rem', borderTop: '1px solid rgba(255,255,255,0.05)' }}>
                    {klasifikasiPieData.map((entry, index) => {
                      const percentage = ((entry.value / (totalSurat || 1)) * 100).toFixed(0);
                      return (
                        <div key={entry.name} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.45rem 0.65rem', background: 'rgba(255,255,255,0.02)', borderRadius: '10px', border: '1px solid rgba(255,255,255,0.03)', minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 0, flex: 1 }}>
                            <div style={{ width: '8px', height: '8px', backgroundColor: CHART_COLORS[index % CHART_COLORS.length], borderRadius: '50%', flexShrink: 0 }}></div>
                            <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                              <span style={{ fontSize: '0.75rem', color: '#fff', fontWeight: '600', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                {klasifikasiMap[entry.name] || entry.name}
                              </span>
                              <span style={{ fontSize: '0.6rem', color: 'var(--text-muted)', fontWeight: '500' }}>
                                {entry.name} • {percentage}%
                              </span>
                            </div>
                          </div>
                          <div style={{ fontSize: '0.85rem', fontWeight: '700', color: 'var(--primary)', marginLeft: '0.4rem' }}>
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

          <div style={{ background: 'rgba(255,255,255,0.02)', padding: '1.5rem', borderRadius: '16px', border: '1px solid var(--border-color)', display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <h4 style={{ margin: 0 }}>Tujuan Surat Terbanyak</h4>
              <span className="badge" style={{ background: 'rgba(168, 199, 250, 0.1)', color: 'var(--primary)', fontWeight: 'bold' }}>Top 5</span>
            </div>
            <div style={{ flex: 1, width: '100%', minHeight: '260px', display: 'flex', flexDirection: 'column' }}>
              {tujuanChartData.length > 0 ? (
                <div style={{ height: '260px', width: '100%' }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={tujuanChartData} margin={{ top: 10, right: 16, left: -10, bottom: 20 }}>
                      <XAxis
                        dataKey="name"
                        stroke="#ccc"
                        fontSize={11}
                        interval={0}
                        tickFormatter={(v) => (v.length > 14 ? `${v.slice(0, 14)}...` : v)}
                      />
                      <YAxis allowDecimals={false} stroke="#888" fontSize={12} />
                      <RechartsTooltip
                        formatter={(value) => [`${value} surat`, 'Jumlah']}
                        contentStyle={{ backgroundColor: 'rgba(30, 31, 32, 0.95)', border: '1px solid #444746', borderRadius: '8px', color: '#fff', backdropFilter: 'blur(10px)' }}
                        itemStyle={{ color: '#E3E3E3' }}
                      />
                      <Bar dataKey="value" fill="#A8C7FA" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: 'var(--text-muted)' }}>Belum ada data tujuan surat</div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Grafik Line Chart Distribusi Jenis Surat */}
      {!loading && (
        <div style={{ background: 'rgba(255,255,255,0.02)', padding: '1.5rem', borderRadius: '16px', border: '1px solid var(--border-color)', marginBottom: '2rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
            <h4 style={{ margin: 0 }}>Distribusi Jenis Surat</h4>
            <span className="badge" style={{ background: 'rgba(26, 115, 232, 0.12)', color: 'var(--primary)', fontWeight: 'bold' }}>Line Chart</span>
          </div>
          {topJenisList.length > 0 ? (
            <div style={{ height: '240px', width: '100%' }}>
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={jenisLineData} margin={{ top: 14, right: 16, left: -12, bottom: 4 }}>
                  <defs>
                    {topJenisList.map((_, idx) => (
                      <linearGradient key={`lap-grad-${idx}`} id={`laporanJenisGrad${idx}`} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={CHART_COLORS[idx % CHART_COLORS.length]} stopOpacity={0.32} />
                        <stop offset="95%" stopColor={CHART_COLORS[idx % CHART_COLORS.length]} stopOpacity={0.02} />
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
                  {topJenisList.map((entry, idx) => (
                    <Area
                      key={entry.name}
                      type="monotone"
                      dataKey={entry.name}
                      name={entry.fullName}
                      stroke={CHART_COLORS[idx % CHART_COLORS.length]}
                      strokeWidth={2.5}
                      fill={`url(#laporanJenisGrad${idx})`}
                      dot={{ r: 3.5, fill: CHART_COLORS[idx % CHART_COLORS.length], stroke: '#ffffff', strokeWidth: 1.5 }}
                      activeDot={{ r: 6, fill: CHART_COLORS[idx % CHART_COLORS.length], stroke: '#ffffff', strokeWidth: 2 }}
                    />
                  ))}
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '160px', color: 'var(--text-muted)' }}>Belum ada data jenis surat</div>
          )}
        </div>
      )}

      {loading ? (
        <div style={{ padding: '4rem', textAlign: 'center' }}>
          <div className="loader" style={{ margin: '0 auto 1rem' }}></div>
          <p>Menganalisis data arsip...</p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          {/* Vertical Bar Chart */}
          <div style={{
            background: 'rgba(255, 255, 255, 0.02)',
            borderRadius: '16px',
            padding: '1.5rem',
            boxShadow: '0 10px 30px -10px rgba(0, 0, 0, 0.5)'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: '700' }}>Grafik Penomoran Surat</h3>
                <p style={{ margin: '0.2rem 0 0', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  Distribusi {bulan === 'all' ? `bulanan tahun ${tahun}` : `harian bulan ${BULAN[parseInt(bulan)]} ${tahun}`}
                </p>
              </div>
              <span style={{ fontSize: '0.75rem', color: 'var(--primary)', background: 'rgba(168, 199, 250, 0.1)', padding: '0.3rem 0.75rem', borderRadius: '999px', fontWeight: '600' }}>
                Maks: {maxVal} surat
              </span>
            </div>

            <div style={{ overflowX: 'auto', paddingBottom: '0.5rem' }}>
              <div style={{
                position: 'relative',
                minWidth: bulan === 'all' ? '600px' : '760px',
                height: '275px',
                display: 'flex',
                alignItems: 'flex-end',
                gap: bulan === 'all' ? '0.75rem' : '0.35rem',
                padding: '3.5rem 0.5rem 0.25rem',
                borderBottom: '1px solid rgba(255, 255, 255, 0.1)'
              }}>
                {/* Subtle horizontal gridlines */}
                {[0.25, 0.5, 0.75, 1].map((ratio) => (
                  <div
                    key={ratio}
                    style={{
                      position: 'absolute',
                      left: 0,
                      right: 0,
                      bottom: `${ratio * 190}px`,
                      borderTop: '1px dashed rgba(255, 255, 255, 0.06)',
                      pointerEvents: 'none'
                    }}
                  />
                ))}

                {dataLaporan.map((item, idx) => {
                  const totalHeightPx = item.total > 0 ? Math.max((item.total / maxVal) * 190, 8) : 2;
                  const segments = [];
                  jenisSuratList.forEach((j, jIdx) => {
                    const count = item.counts[j.code] || 0;
                    if (count > 0) {
                      segments.push({
                        key: j.code,
                        label: j.label || j.code,
                        count,
                        color: CHART_COLORS[jIdx % CHART_COLORS.length]
                      });
                    }
                  });
                  if (item.lainnya > 0) {
                    segments.push({
                      key: 'Lainnya',
                      label: 'Lainnya',
                      count: item.lainnya,
                      color: '#9AA0A6'
                    });
                  }

                  const activeHover = hoveredSeg && hoveredSeg.barIdx === idx ? hoveredSeg : null;

                  return (
                    <div
                      key={idx}
                      style={{
                        flex: 1,
                        position: 'relative',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'flex-end',
                        height: '100%',
                        minWidth: bulan === 'all' ? '36px' : '18px'
                      }}
                    >
                      {activeHover && (
                        <div style={{
                          position: 'absolute',
                          bottom: `${totalHeightPx + 28}px`,
                          left: '50%',
                          transform: 'translateX(-50%)',
                          background: 'rgba(20, 22, 25, 0.96)',
                          border: `1px solid ${activeHover.color}`,
                          color: '#fff',
                          padding: '0.3rem 0.55rem',
                          borderRadius: '8px',
                          fontSize: '0.72rem',
                          whiteSpace: 'nowrap',
                          zIndex: 20,
                          pointerEvents: 'none',
                          boxShadow: `0 6px 18px rgba(0,0,0,0.55), 0 0 10px ${activeHover.color}40`
                        }}>
                          <span style={{ color: activeHover.color, fontWeight: '700' }}>{activeHover.key}</span>: <strong>{activeHover.count}</strong>
                        </div>
                      )}
                      <span style={{
                        fontSize: bulan === 'all' ? '0.75rem' : '0.65rem',
                        fontWeight: '700',
                        color: item.total > 0 ? 'var(--primary)' : 'rgba(255,255,255,0.25)',
                        marginBottom: '0.35rem'
                      }}>
                        {item.total}
                      </span>
                      <div style={{
                        width: '100%',
                        maxWidth: bulan === 'all' ? '36px' : '18px',
                        height: `${totalHeightPx}px`,
                        display: 'flex',
                        flexDirection: 'column-reverse',
                        borderRadius: '6px 6px 2px 2px',
                        overflow: 'visible',
                        background: item.total > 0 ? 'transparent' : 'rgba(255, 255, 255, 0.06)',
                        boxShadow: item.total > 0 ? '0 4px 14px rgba(0, 0, 0, 0.35)' : 'none',
                        transition: 'height 0.6s cubic-bezier(0.22, 1, 0.36, 1)'
                      }}>
                        {segments.map((seg, sIdx) => {
                          const isHovered = activeHover && activeHover.key === seg.key;
                          const isTop = sIdx === segments.length - 1;
                          const isBottom = sIdx === 0;
                          return (
                            <div
                              key={seg.key}
                              title={`${seg.label} (${seg.key}): ${seg.count} surat`}
                              onMouseEnter={() => setHoveredSeg({ barIdx: idx, ...seg })}
                              onMouseLeave={() => setHoveredSeg(null)}
                              style={{
                                width: '100%',
                                height: `${(seg.count / item.total) * 100}%`,
                                minHeight: '3px',
                                backgroundColor: seg.color,
                                borderTop: '1px solid rgba(0,0,0,0.18)',
                                borderTopLeftRadius: isTop ? '6px' : 0,
                                borderTopRightRadius: isTop ? '6px' : 0,
                                borderBottomLeftRadius: isBottom ? '2px' : 0,
                                borderBottomRightRadius: isBottom ? '2px' : 0,
                                cursor: 'pointer',
                                transform: isHovered ? 'scaleX(1.16)' : 'scaleX(1)',
                                filter: isHovered ? 'brightness(1.25)' : 'none',
                                boxShadow: isHovered ? `0 0 12px ${seg.color}99` : 'none',
                                zIndex: isHovered ? 5 : 1,
                                transition: 'transform 0.2s cubic-bezier(0.22, 1, 0.36, 1), filter 0.2s ease, box-shadow 0.2s ease'
                              }}
                            />
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* X-Axis Labels */}
              <div style={{
                minWidth: bulan === 'all' ? '600px' : '760px',
                display: 'flex',
                gap: bulan === 'all' ? '0.75rem' : '0.35rem',
                padding: '0.5rem 0.5rem 0'
              }}>
                {dataLaporan.map((item, idx) => {
                  const shortLabel = bulan === 'all' ? item.label.slice(0, 3) : item.label.split(' ')[0];
                  return (
                    <div
                      key={idx}
                      style={{
                        flex: 1,
                        textAlign: 'center',
                        fontSize: bulan === 'all' ? '0.75rem' : '0.65rem',
                        fontWeight: '600',
                        color: 'var(--text-muted)',
                        minWidth: bulan === 'all' ? '36px' : '18px'
                      }}
                    >
                      {shortLabel}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Legend Rincian Per Jenis (hanya yang sudah ada datanya) */}
            <div style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '0.75rem',
              marginTop: '1rem',
              paddingTop: '0.85rem',
              borderTop: '1px solid rgba(255, 255, 255, 0.06)'
            }}>
              {jenisSuratList
                .filter(j => dataLaporan.some(d => (d.counts[j.code] || 0) > 0))
                .map((j) => {
                  const jIdx = jenisSuratList.findIndex(item => item.code === j.code);
                  return (
                    <div key={j.code} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                      <span style={{
                        width: '10px',
                        height: '10px',
                        borderRadius: '3px',
                        backgroundColor: CHART_COLORS[jIdx % CHART_COLORS.length],
                        display: 'inline-block'
                      }} />
                      <strong style={{ color: 'var(--text-main)' }}>{j.code}</strong>
                      {j.label ? <span>({j.label})</span> : null}
                    </div>
                  );
                })}
              {dataLaporan.some(d => d.lainnya > 0) && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                  <span style={{
                    width: '10px',
                    height: '10px',
                    borderRadius: '3px',
                    backgroundColor: '#9AA0A6',
                    display: 'inline-block'
                  }} />
                  <strong style={{ color: 'var(--text-main)' }}>Lainnya</strong>
                </div>
              )}
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
            <div style={{ background: 'rgba(168, 199, 250, 0.05)', padding: '1.5rem', borderRadius: '16px', border: '1px solid var(--primary)' }}>
              <div style={{ fontSize: '0.9rem', color: 'var(--primary)', fontWeight: '700' }}>
                Total Surat ({bulan === 'all' ? tahun : BULAN[parseInt(bulan)] + ' ' + tahun})
              </div>
              <div style={{ fontSize: '2.5rem', fontWeight: '800', color: 'var(--text-main)', marginTop: '0.5rem' }}>{totalSurat}</div>
            </div>

            {/* Form Input Penandatangan */}
            <div style={{ background: 'rgba(255,255,255,0.02)', padding: '1.25rem', borderRadius: '16px', border: '1px solid var(--border-color)', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1rem' }}>
              <div>
                <div style={{ fontSize: '0.8rem', fontWeight: 'bold', marginBottom: '0.5rem', color: 'var(--primary)' }}>MENGETAHUI</div>
                <input 
                  type="text" 
                  placeholder="Nama Pejabat" 
                  value={ttd.mengetahuiNama} 
                  onChange={e => setTtd({...ttd, mengetahuiNama: e.target.value})}
                  style={{ width: '100%', padding: '0.4rem', borderRadius: '4px', background: 'rgba(0,0,0,0.2)', border: '1px solid var(--border-color)', color: 'white', marginBottom: '0.4rem', fontSize: '0.85rem' }}
                />
                <input 
                  type="text" 
                  placeholder="NIP Pejabat" 
                  value={ttd.mengetahuiNip} 
                  onChange={e => setTtd({...ttd, mengetahuiNip: e.target.value})}
                  style={{ width: '100%', padding: '0.4rem', borderRadius: '4px', background: 'rgba(0,0,0,0.2)', border: '1px solid var(--border-color)', color: 'white', fontSize: '0.85rem' }}
                />
              </div>
              <div>
                <div style={{ fontSize: '0.8rem', fontWeight: 'bold', marginBottom: '0.5rem', color: 'var(--primary)' }}>PENANGGUNG JAWAB</div>
                <input 
                  type="text" 
                  placeholder="Nama Admin" 
                  value={ttd.pjNama} 
                  onChange={e => setTtd({...ttd, pjNama: e.target.value})}
                  style={{ width: '100%', padding: '0.4rem', borderRadius: '4px', background: 'rgba(0,0,0,0.2)', border: '1px solid var(--border-color)', color: 'white', marginBottom: '0.4rem', fontSize: '0.85rem' }}
                />
                <input 
                  type="text" 
                  placeholder="NIP Admin (Opsional)" 
                  value={ttd.pjNip} 
                  onChange={e => setTtd({...ttd, pjNip: e.target.value})}
                  style={{ width: '100%', padding: '0.4rem', borderRadius: '4px', background: 'rgba(0,0,0,0.2)', border: '1px solid var(--border-color)', color: 'white', fontSize: '0.85rem' }}
                />
              </div>
            </div>
          </div>

          {(role === 'superadmin' || role === 'admin' || role === 'pembuat_surat') && (
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', flexWrap: 'wrap' }}>
              <button onClick={handleExportPDF} className="btn-primary" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', borderRadius: '8px' }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                  <polyline points="7 10 12 15 17 10"></polyline>
                  <line x1="12" y1="15" x2="12" y2="3"></line>
                </svg>
                Unduh PDF
              </button>
              <button onClick={handleExportExcel} className="btn-primary" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', borderRadius: '8px', background: '#1e7e34' }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                  <polyline points="14 2 14 8 20 8"></polyline>
                  <line x1="16" y1="13" x2="8" y2="13"></line>
                  <line x1="16" y1="17" x2="8" y2="17"></line>
                </svg>
                Unduh Excel
              </button>
            </div>
          )}
        </div>
      )}

      {/* Live Preview Section */}
      {pdfPreview && (
        <div style={{ marginTop: '2rem' }}>
          <h3 style={{ marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>
            Live Preview Laporan
          </h3>
          <div style={{ width: '100%', height: '600px', background: 'rgba(0,0,0,0.1)', borderRadius: '12px', overflow: 'hidden', border: '1px solid var(--border-color)' }}>
            <iframe 
              src={pdfPreview} 
              style={{ width: '100%', height: '100%', border: 'none' }} 
              title="PDF Preview"
            />
          </div>
          <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.5rem', textAlign: 'center' }}>
            Preview di atas akan diperbarui secara otomatis saat Anda mengubah data penandatangan atau filter.
          </p>
        </div>
      )}
    </div>
  );
}
