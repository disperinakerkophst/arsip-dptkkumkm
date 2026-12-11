import { NextResponse } from 'next/server';

export async function POST(request) {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey.startsWith('YOUR_')) {
      return NextResponse.json(
        { error: 'GEMINI_API_KEY belum diisi di .env.local' },
        { status: 500 }
      );
    }

    const formData = await request.formData();
    const file = formData.get('file');
    const jenisRaw = formData.get('jenisOptions') || '[]';
    const klasifikasiRaw = formData.get('klasifikasiOptions') || '[]';

    if (!file) {
      return NextResponse.json({ error: 'File gambar/PDF surat tidak ditemukan.' }, { status: 400 });
    }

    const bytes = await file.arrayBuffer();
    const base64Data = Buffer.from(bytes).toString('base64');
    const mimeType = file.type || 'image/jpeg';

    const prompt = `Anda adalah asisten administrasi pemerintahan Indonesia (DPTKKUMKM Kabupaten Hulu Sungai Tengah).
Baca dokumen/foto surat ini dan ekstrak data berikut dalam format JSON valid:
- "tanggalSurat": tanggal surat dalam format YYYY-MM-DD (kosongkan "" jika tidak ditemukan)
- "tujuanSurat": nama penerima / tujuan surat (bagian "Kepada Yth." atau "Yth."). Jika lebih dari satu penerima, pisahkan dengan koma ", " (kosongkan "" jika tidak ditemukan)
- "perihal": isi perihal/hal surat secara ringkas dan jelas (kosongkan "" jika tidak ditemukan)
- "jenisSurat": pilih SATU kode "value" yang paling sesuai dari daftar jenis surat berikut: ${jenisRaw} (kosongkan "" jika tidak yakin)
- "klasifikasiSurat": pilih SATU kode "value" yang paling sesuai dari daftar klasifikasi berikut: ${klasifikasiRaw} (kosongkan "" jika tidak yakin)

Kembalikan HANYA JSON tanpa markdown atau penjelasan tambahan.`;

    const geminiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: prompt },
                {
                  inlineData: {
                    mimeType,
                    data: base64Data,
                  },
                },
              ],
            },
          ],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.1,
          },
        }),
      }
    );

    const geminiJson = await geminiRes.json();
    if (!geminiRes.ok) {
      const msg = geminiJson?.error?.message || 'Gagal memanggil Gemini API';
      return NextResponse.json({ error: msg }, { status: geminiRes.status });
    }

    const rawText = geminiJson?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
    let parsed = {};
    try {
      parsed = JSON.parse(rawText);
    } catch {
      const match = rawText.match(/\{[\s\S]*\}/);
      parsed = match ? JSON.parse(match[0]) : {};
    }

    return NextResponse.json({
      success: true,
      data: {
        tanggalSurat: parsed.tanggalSurat || '',
        tujuanSurat: parsed.tujuanSurat || '',
        perihal: parsed.perihal || '',
        jenisSurat: parsed.jenisSurat || '',
        klasifikasiSurat: parsed.klasifikasiSurat || '',
      },
    });
  } catch (error) {
    console.error('Scan Surat Error:', error);
    return NextResponse.json({ error: error.message || 'Gagal memproses scan surat' }, { status: 500 });
  }
}
