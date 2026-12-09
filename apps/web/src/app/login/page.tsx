'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Icon } from '@/components/icons';
import { Button, inputClass } from '@/components/ui';
import { DEMO_MODE } from '@/lib/api';
import { useStore } from '@/lib/store';

export default function LoginPage() {
  const router = useRouter();
  const { ready, session, login, enterDemo } = useStore();
  const [email, setEmail] = useState('admin@nexo.local');
  const [password, setPassword] = useState('nexo1234');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (ready && session) router.replace('/inbox');
  }, [ready, session, router]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setLoading(true);
    setNotice(null);
    const result = await login(email, password);
    setLoading(false);
    if (result === 'ok') {
      router.push('/inbox');
      return;
    }
    if (result === 'demo') {
      setNotice({ kind: 'info', text: 'Modo demo explícito activado.' });
      router.push('/inbox');
      return;
    }
    setNotice({ kind: 'error', text: 'Credenciales incorrectas o API no disponible. Revisa la conexión.' });
  };

  const demo = async () => {
    setLoading(true);
    enterDemo();
    setTimeout(() => router.push('/inbox'), 350);
  };

  return (
    <div className="grid min-h-screen bg-bg lg:grid-cols-[1.05fr_.95fr]">
      {/* Panel visual de marca: superficie plana, azul + guinda, sin degradados */}
      <div className="hidden border-r border-line bg-surface p-10 text-ink lg:flex lg:flex-col lg:justify-between xl:p-14">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary-strong text-white">
            <Icon name="inbox" size={21} strokeWidth={1.8} />
          </span>
          <span className="leading-tight">
            <span className="block text-lg font-bold tracking-tight">Segoviano</span>
            <span className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-[.24em] text-primary">
              Inmobiliaria<span className="h-1 w-1 rounded-full bg-accent" />
            </span>
          </span>
        </div>

        <div className="max-w-lg">
          <span className="inline-flex items-center gap-2 rounded-md border border-line bg-raised px-3 py-1.5 text-[11px] font-semibold text-muted">
            <Icon name="sparkles" size={14} className="text-primary" /> Una bandeja. Todos tus canales.
          </span>
          <h1 className="mt-5 text-4xl font-bold leading-tight tracking-tight xl:text-5xl">
            Tu negocio inmobiliario, <span className="text-accent">conectado</span> con tus clientes.
          </h1>
          <p className="mt-5 text-sm leading-relaxed text-muted">
            Compradores, vendedores e inquilinos atendidos por web, WhatsApp, Telegram y correo en un único hilo de trabajo. Responde, asigna visitas y da seguimiento sin cambiar de herramienta.
          </p>

          <div className="mt-9 divide-y divide-line border-y border-line">
            {[
              { icon: 'inbox' as const, title: 'Bandeja única', text: 'Sin bandejas separadas por canal.' },
              { icon: 'bolt' as const, title: 'Respuestas rápidas', text: 'Macros y asignación en un clic.' },
              { icon: 'chart' as const, title: 'Métricas claras', text: 'Tiempos, volumen y CSAT en vivo.' },
            ].map((item) => (
              <div key={item.title} className="flex items-start gap-3 py-4">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary"><Icon name={item.icon} size={17} /></span>
                <div>
                  <p className="text-sm font-bold text-ink">{item.title}</p>
                  <p className="text-xs text-muted">{item.text}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <p className="text-[11px] text-muted">© {new Date().getFullYear()} Inmobiliaria Segoviano · CRM propio</p>
      </div>

      {/* Formulario */}
      <div className="flex items-center justify-center px-5 py-10 sm:px-10">
        <div className="w-full max-w-[400px] animate-fade-up">
          <div className="mb-8 flex items-center gap-2 lg:hidden">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary-strong text-white"><Icon name="inbox" size={18} /></span>
            <span className="font-bold text-ink">Inmobiliaria Segoviano</span>
          </div>

          <h2 className="text-2xl font-bold tracking-tight text-ink">Bienvenido de nuevo</h2>
          <p className="mt-1.5 text-sm text-muted">Entra a tu espacio de trabajo para seguir atendiendo.</p>

          {notice && (
            <div className={notice.kind === 'error'
              ? 'mt-5 rounded-lg bg-accent-soft p-3 text-xs font-medium text-accent'
              : 'mt-5 rounded-lg bg-primary-soft p-3 text-xs font-medium text-primary'}>
              <Icon name={notice.kind === 'error' ? 'alert' : 'info'} size={14} className="mr-1.5 inline" />
              {notice.text}
            </div>
          )}

          <form onSubmit={submit} className="mt-7 space-y-4">
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-ink">Correo electrónico</span>
              <div className="relative">
                <Icon name="mail" size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
                <input type="email" required value={email} onChange={(event) => setEmail(event.target.value)} className={`${inputClass} pl-9`} placeholder="tu@empresa.com" autoComplete="email" />
              </div>
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-ink">Contraseña</span>
              <div className="relative">
                <Icon name="shield" size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
                <input type={showPassword ? 'text' : 'password'} required value={password} onChange={(event) => setPassword(event.target.value)} className={`${inputClass} pl-9 pr-10`} placeholder="••••••••" autoComplete="current-password" />
                <button type="button" onClick={() => setShowPassword((value) => !value)} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-muted hover:text-ink" aria-label="Mostrar contraseña">
                  <Icon name={showPassword ? 'eyeOff' : 'eye'} size={16} />
                </button>
              </div>
            </label>

            <p className="text-[11px] leading-relaxed text-muted">
              Usuario de prueba: <code className="rounded bg-raised px-1.5 py-0.5 text-ink">admin@nexo.local</code> / <code className="rounded bg-raised px-1.5 py-0.5 text-ink">nexo1234</code> (cámbialo en producción).
            </p>

            <Button type="submit" variant="primary" size="lg" className="w-full" disabled={loading}>
              {loading ? 'Entrando…' : 'Entrar a Inmobiliaria Segoviano'}
            </Button>
          </form>

          <div className="my-6 flex items-center gap-3">
            <span className="h-px flex-1 bg-line" />
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">o</span>
            <span className="h-px flex-1 bg-line" />
          </div>

          {DEMO_MODE && (
            <>
              <Button variant="secondary" size="lg" className="w-full" icon="bolt" onClick={demo} disabled={loading}>
                Explorar en modo demo
              </Button>
              <p className="mt-3 text-center text-[11px] leading-relaxed text-muted">
                El modo demo sólo existe cuando NEXT_PUBLIC_DEMO_MODE=true. Sin esa variable, la aplicación exige API y base de datos reales.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
