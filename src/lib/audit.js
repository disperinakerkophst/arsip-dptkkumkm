import { createItem, NODE_AUDIT, isFirebaseConfigured } from './firebase';

export const logActivity = async (username, aktivitas, payload = null) => {
  if (!NODE_AUDIT || !isFirebaseConfigured) return;

  try {
    let activityText = aktivitas;
    if (payload) {
      // Simpan field esensial guna pemulihan
      const minData = {
        s: payload.suratId,
        j: payload.jenisSurat,
        n: payload.nomorSurat,
        t: payload.tanggalSurat,
        p: payload.perihal,
        o: payload.tujuanSurat,
        m: payload.pembuatSurat,
        l: payload.linkFile,
        d: payload.idDrive,
        u: payload.noUrut,        // noUrut is required
        k: payload.klasifikasiSurat // klasifikasiSurat is required
      };
      
      const payloadStr = JSON.stringify(minData);
      const encodedPayload = typeof window !== 'undefined' ? btoa(unescape(encodeURIComponent(payloadStr))) : Buffer.from(payloadStr).toString('base64');
      
      // Tambahkan marker restorasi
      activityText += ` [R:${encodedPayload}]`;
    }

    await createItem(NODE_AUDIT, {
      username: username || 'System',
      aktivitas: activityText,
      tanggal: new Date().toISOString()
    });
  } catch (err) {
    console.error("Gagal mencatat audit log:", err);
  }
};
