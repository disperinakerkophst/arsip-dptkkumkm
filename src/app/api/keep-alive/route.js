import { pingRtdb, NODE_SURAT } from '@/lib/firebase';
import { NextResponse } from 'next/server';

export async function GET(request) {
  // Verifikasi Cron Secret untuk keamanan (Opsional tapi direkomendasikan)
  const authHeader = request.headers.get('authorization');
  if (process.env.CRON_SECRET && authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return new Response('Unauthorized', { status: 401 });
  }

  try {
    // Melakukan operasi ringan ke Firebase Realtime Database
    await pingRtdb(NODE_SURAT);

    console.log('Keep-alive cron executed successfully at:', new Date().toISOString());

    return NextResponse.json({ 
      success: true, 
      message: 'Firebase Realtime Database activity triggered',
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    console.error('Keep-alive cron failed:', error);
    return NextResponse.json({ 
      success: false, 
      error: error.message 
    }, { status: 500 });
  }
}
