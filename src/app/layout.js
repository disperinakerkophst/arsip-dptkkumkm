import './globals.css';
import Script from 'next/script';
import { AuthProvider } from '@/context/AuthContext';
import Sidebar from '@/components/Sidebar';

export const metadata = {
  title: 'Sistem Penomoran Digital Otomatis | DPTKKUMKM HST',
  description: 'Sistem Penomoran Digital Otomatis Dinas Perindustrian, Tenaga Kerja, Koperasi dan UMKM Kabupaten Hulu Sungai Tengah',
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'SPDO HST',
  },
};

export default function RootLayout({ children }) {
  return (
    <html lang="id" suppressHydrationWarning>
      <head>
        <Script
          id="theme-init"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem('spdo_theme');if(t){document.documentElement.setAttribute('data-theme',t);}}catch(e){}})();`,
          }}
        />
      </head>
      <body>
        <AuthProvider>
          <div className="app-container">
            <Sidebar />
            <div className="content-wrapper">
              <main className="main-content">
                {children}
              </main>
              <footer className="main-footer" style={{ color: 'var(--text-main)', opacity: 0.85, fontWeight: 500 }}>
                @2026-{new Date().getFullYear()} v2.3.0 - Diberdayakan Oleh SEKRETARIAT DPTKKUMKM HST
              </footer>
            </div>
          </div>
        </AuthProvider>
      </body>
    </html>
  );
}
