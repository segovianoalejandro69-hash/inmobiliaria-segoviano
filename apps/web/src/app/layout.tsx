import type { Metadata } from 'next';
import './globals.css';
import { Providers } from './providers';

export const metadata: Metadata = {
  title: 'Inmobiliaria Segoviano — CRM de clientes y conversaciones',
  description: 'CRM conversacional para venta y alquiler de propiedades: compradores, vendedores e inquilinos en una sola bandeja (web, correo, WhatsApp, Telegram y más).',
  icons: { icon: '/favicon.svg' },
};

// Fondo oscuro por defecto: se aplica la clase antes del primer pintado
// (sin flash claro) salvo que el usuario hubiera elegido el tema claro.
const themeScript = `try{var t=localStorage.getItem('nexo.theme');if(t==='light'){document.documentElement.classList.remove('dark')}else{document.documentElement.classList.add('dark')}}catch(e){document.documentElement.classList.add('dark')}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className="dark" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet" />
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-screen bg-bg text-ink antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
