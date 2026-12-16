'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Icon, type IconName } from './icons';
import { Logo } from './Logo';
import { AiChat } from './AiChat';
import { Avatar, Badge } from './ui';
import { useStore } from '@/lib/store';
import { useTheme } from '@/lib/theme';
import { cx } from '@/lib/utils';

const NAV: Array<{ href: string; label: string; icon: IconName; group: string }> = [
  { href: '/dashboard', label: 'Dashboard', icon: 'sparkles', group: 'Trabajo' },
  { href: '/inbox', label: 'Bandeja de entrada', icon: 'inbox', group: 'Trabajo' },
  { href: '/contactos', label: 'Contactos', icon: 'users', group: 'Trabajo' },
  { href: '/propiedades', label: 'Propiedades', icon: 'home', group: 'Trabajo' },
  { href: '/pipeline', label: 'Pipeline comercial', icon: 'chart', group: 'Trabajo' },
  { href: '/informes', label: 'Informes', icon: 'activity', group: 'Trabajo' },
  { href: '/config/equipos', label: 'Equipos', icon: 'building', group: 'Configuración' },
  { href: '/config/etiquetas', label: 'Etiquetas', icon: 'tag', group: 'Configuración' },
  { href: '/config/automatizaciones', label: 'Automatizaciones', icon: 'bolt', group: 'Configuración' },
  { href: '/config/integraciones', label: 'Integraciones', icon: 'settings', group: 'Configuración' },
  { href: '/config/asistente', label: 'Asistente IA', icon: 'bot', group: 'Configuración' },
  { href: '/config/api-keys', label: 'Claves API', icon: 'shield', group: 'Configuración' },
  { href: '/mercancia', label: 'Mercancía (módulo)', icon: 'archive', group: 'Recursos' },
  { href: '/ayuda', label: 'Ayuda', icon: 'help', group: 'Recursos' },
];

const TITLES: Record<string, { title: string; subtitle: string }> = {
  '/dashboard': { title: 'Dashboard', subtitle: 'Indicadores reales de tu operación' },
  '/inbox': { title: 'Bandeja única', subtitle: 'Todas tus conversaciones, un solo lugar' },
  '/contactos': { title: 'Contactos', subtitle: 'Directorio y perfiles de tus clientes' },
  '/propiedades': { title: 'Propiedades', subtitle: 'Inventario de venta y alquiler de Inmobiliaria Segoviano' },
  '/pipeline': { title: 'Pipeline comercial', subtitle: 'Etapas reales de cada oportunidad' },
  '/informes': { title: 'Informes', subtitle: 'Volumen, tiempos y satisfacción desde la base de datos' },
  '/config/equipos': { title: 'Equipos', subtitle: 'Equipos y reglas activas' },
  '/config/etiquetas': { title: 'Etiquetas', subtitle: 'Clasifica conversaciones y contactos' },
  '/config/automatizaciones': { title: 'Automatizaciones', subtitle: 'Reglas ejecutadas por el servidor' },
  '/config/integraciones': { title: 'Integraciones', subtitle: 'Estado real de Telegram, n8n y canales' },
  '/config/asistente': { title: 'Asistente IA', subtitle: 'Instrucciones, tono y conocimiento del asistente' },
  '/config/api-keys': { title: 'Claves API', subtitle: 'Acceso de sistema para Muse for Meta y n8n' },
  '/mercancia': { title: 'Mercancía', subtitle: 'Módulo de inventario (datos locales, no CRM)' },
  '/ayuda': { title: 'Centro de ayuda', subtitle: 'Guías y respuestas rápidas' },
};

function Brand() {
  return (
    <Link href="/inbox" className="flex items-center gap-3 rounded-xl bg-white px-4 py-2.5 shadow-soft">
      <Logo height={44} />
      <span className="leading-tight">
        <span className="block text-xl font-bold tracking-tight text-slate-900">Segoviano</span>
        <span className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-[.22em] text-[#46617F]">
          Inmobiliaria<span className="h-1 w-1 rounded-full bg-[#9E5060]" />
        </span>
      </span>
    </Link>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { ready, session, conversations, logout, apiOnline, realtime, error, clearError, refresh } = useStore();
  const { theme, toggle } = useTheme();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [userMenu, setUserMenu] = useState(false);

  useEffect(() => {
    if (ready && !session) router.replace('/login');
  }, [ready, session, router]);

  useEffect(() => {
    setSidebarOpen(false);
    setUserMenu(false);
  }, [pathname]);

  const unattended = useMemo(
    () => conversations.filter((item) => item.status === 'OPEN' && !item.assigneeId).length,
    [conversations],
  );

  const header = TITLES[pathname] ?? { title: 'Inmobiliaria Segoviano', subtitle: '' };

  if (!ready || !session) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg">
        <div className="flex flex-col items-center gap-3 text-muted">
          <span className="h-9 w-9 animate-spin rounded-full border-2 border-primary-strong/20 border-t-primary-strong" />
          <span className="text-xs font-medium">Preparando tu bandeja…</span>
        </div>
      </div>
    );
  }

  const groups = Array.from(new Set(NAV.map((item) => item.group)));

  return (
    <div className="flex h-screen overflow-hidden bg-bg">
      {/* Sidebar */}
      <aside className={cx(
        'fixed inset-y-0 left-0 z-40 flex w-[248px] flex-col border-r border-line bg-surface transition-transform duration-200 lg:static lg:translate-x-0',
        sidebarOpen ? 'translate-x-0' : '-translate-x-full',
      )}>
        <div className="flex h-16 items-center justify-between px-5">
          <Brand />
          <button className="rounded-lg p-1.5 text-muted hover:bg-raised lg:hidden" onClick={() => setSidebarOpen(false)} aria-label="Cerrar menú">
            <Icon name="close" size={18} />
          </button>
        </div>

        <nav className="scroll-thin flex-1 overflow-y-auto px-3 py-3">
          {groups.map((group) => (
            <div key={group} className="mb-5">
              <p className="mb-1.5 px-3 text-[10px] font-bold uppercase tracking-[.14em] text-muted/80">{group}</p>
              <div className="space-y-0.5">
                {NAV.filter((item) => item.group === group).map((item) => {
                  const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={cx(
                        'group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold transition-colors',
                        active ? 'bg-primary-soft text-primary' : 'text-muted hover:bg-raised hover:text-ink',
                      )}
                    >
                      <Icon name={item.icon} size={18} className={active ? 'text-primary' : 'text-muted group-hover:text-ink'} />
                      <span className="flex-1">{item.label}</span>
                      {item.href === '/inbox' && unattended > 0 && (
                        <span className="rounded-full bg-primary-strong px-1.5 py-0.5 text-[10px] font-bold text-white">{unattended}</span>
                      )}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="border-t border-line p-3">
          <div className="mb-3 rounded-lg border border-line bg-raised p-3">
            <div className="flex items-center gap-2 text-xs font-bold text-ink"><Icon name="sparkles" size={15} className="text-primary" /> Bandeja única</div>
            <p className="mt-1 text-[11px] leading-relaxed text-muted">Web, correo y redes en el mismo hilo de trabajo.</p>
          </div>
          <div className="flex items-center gap-2 rounded-lg px-2 py-2">
            <Avatar name={session.user.name} size={34} online />
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-bold text-ink">{session.user.name}</p>
              <p className="truncate text-[10px] text-muted">{session.demo ? 'Modo demo' : session.user.role}</p>
            </div>
            <button onClick={logout} title="Cerrar sesión" className="rounded-lg p-1.5 text-muted hover:bg-raised hover:text-accent"><Icon name="logout" size={16} /></button>
          </div>
        </div>
      </aside>

      {sidebarOpen && <button className="fixed inset-0 z-30 bg-ink/30 lg:hidden" onClick={() => setSidebarOpen(false)} aria-label="Cerrar menú" />}

      {/* Contenido */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="z-20 flex h-16 shrink-0 items-center gap-3 border-b border-line bg-surface px-4 sm:px-6">
          <button className="rounded-lg p-2 text-muted hover:bg-raised lg:hidden" onClick={() => setSidebarOpen(true)} aria-label="Abrir menú">
            <Icon name="menu" size={20} />
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-base font-bold text-ink">{header.title}</h1>
            <p className="hidden truncate text-[11px] text-muted sm:block">{header.subtitle}</p>
          </div>
          <div className="hidden items-center gap-2 md:flex">
            {session.demo ? (
              <Badge tone="accent" icon="bolt">Demo</Badge>
            ) : (
              <Badge tone={apiOnline ? 'primary' : 'warn'} icon="activity">
                {realtime === 'socket' ? 'En vivo' : realtime === 'polling' ? 'Polling' : 'Sin conexión'}
              </Badge>
            )}
          </div>
          <button onClick={toggle} title={theme === 'dark' ? 'Tema claro' : 'Tema oscuro'} className="rounded-lg p-2 text-muted transition-colors hover:bg-raised hover:text-ink">
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={18} />
          </button>
          <Link href="/ayuda" title="Ayuda" className="rounded-lg p-2 text-muted transition-colors hover:bg-raised hover:text-ink"><Icon name="help" size={18} /></Link>
          <div className="relative">
            <button onClick={() => setUserMenu((open) => !open)} className="flex items-center gap-2 rounded-lg p-1 pr-2 hover:bg-raised">
              <Avatar name={session.user.name} size={30} />
              <Icon name="chevronDown" size={14} className="hidden text-muted sm:block" />
            </button>
            {userMenu && (
              <div className="absolute right-0 top-11 w-56 rounded-lg border border-line bg-surface p-2 shadow-pop animate-fade-up">
                <div className="mb-1 border-b border-line px-2 pb-2">
                  <p className="text-xs font-bold text-ink">{session.user.name}</p>
                  <p className="truncate text-[11px] text-muted">{session.user.email}</p>
                </div>
                <Link href="/config/integraciones" className="flex items-center gap-2 rounded-lg px-2 py-2 text-xs font-medium text-muted hover:bg-raised hover:text-ink"><Icon name="settings" size={15} /> Configuración</Link>
                <button onClick={logout} className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-xs font-medium text-accent hover:bg-accent-soft"><Icon name="logout" size={15} /> Cerrar sesión</button>
              </div>
            )}
          </div>
        </header>
        {error && (
          <div className="flex shrink-0 items-start gap-3 border-b border-danger/20 bg-danger/5 px-4 py-2.5 sm:px-6" role="alert">
            <Icon name="alert" size={16} className="mt-0.5 shrink-0 text-danger" />
            <p className="min-w-0 flex-1 text-xs font-medium leading-relaxed text-ink">{error}</p>
            <button onClick={() => void refresh()} className="shrink-0 rounded-md px-2 py-1 text-[11px] font-bold text-primary hover:bg-primary-soft">Reintentar</button>
            <button onClick={clearError} className="shrink-0 rounded-md p-1 text-muted hover:bg-raised" aria-label="Cerrar aviso"><Icon name="close" size={14} /></button>
          </div>
        )}
        <main className="min-h-0 flex-1 overflow-hidden">{children}</main>
      </div>

      <AiChat />
    </div>
  );
}
