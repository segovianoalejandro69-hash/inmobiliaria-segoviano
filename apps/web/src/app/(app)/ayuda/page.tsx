'use client';

import React, { useMemo, useState } from 'react';
import { Icon } from '@/components/icons';
import { Badge, Button, Card, EmptyState, inputClass, SectionTitle } from '@/components/ui';
import { MOCK_ARTICLES } from '@/lib/mock';
import { cx } from '@/lib/utils';
import type { HelpArticle } from '@/lib/types';

const CATEGORIES = ['Todos', ...Array.from(new Set(MOCK_ARTICLES.map((article) => article.category)))];

const FAQ = [
  { q: '¿La aplicación funciona sin backend?', a: 'Sí. Si la API no responde y el modo demo está activado (NEXT_PUBLIC_DEMO_MODE=true), Inmobiliaria Segoviano muestra datos locales de ejemplo para revisar las pantallas. Sin ese modo, muestra un error explícito.' },
  { q: '¿Puedo desplegarlo en Vercel?', a: 'Sí. El frontend es un Next.js estándar con App Router, sin custom server. Solo configura NEXT_PUBLIC_API_URL y NEXT_PUBLIC_SOCKET_URL.' },
  { q: '¿Dónde se configuran los canales?', a: 'En Configuración > Integraciones. Cada tarjeta usa los mismos nombres de variables que .env.example y permite probar la conexión.' },
];

export default function AyudaPage() {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('Todos');
  const [openArticle, setOpenArticle] = useState<HelpArticle | null>(null);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const articles = useMemo(() => {
    const term = search.trim().toLowerCase();
    return MOCK_ARTICLES.filter((article) => {
      if (category !== 'Todos' && article.category !== category) return false;
      if (!term) return true;
      return `${article.title} ${article.summary} ${article.body.join(' ')}`.toLowerCase().includes(term);
    });
  }, [search, category]);

  if (openArticle) {
    return (
      <div className="h-full overflow-y-auto scroll-thin p-4 sm:p-6">
        <div className="mx-auto max-w-3xl animate-fade-up">
          <Button variant="ghost" size="sm" icon="chevronLeft" onClick={() => setOpenArticle(null)}>Volver al centro de ayuda</Button>
          <Card className="mt-4 p-6 sm:p-8">
            <Badge tone="primary">{openArticle.category}</Badge>
            <h1 className="mt-3 text-2xl font-bold tracking-tight text-ink">{openArticle.title}</h1>
            <p className="mt-2 text-sm text-muted">{openArticle.summary}</p>
            <p className="mt-2 flex items-center gap-1.5 text-[11px] text-muted"><Icon name="clock" size={13} /> {openArticle.readMins} min de lectura</p>
            <div className="mt-6 space-y-4 border-t border-line pt-6">
              {openArticle.body.map((paragraph, index) => (
                <p key={index} className="text-sm leading-7 text-ink/90">{paragraph}</p>
              ))}
            </div>
            <div className="mt-8 rounded-xl bg-primary-soft p-4">
              <p className="text-xs font-bold text-ink">¿Necesitas más ayuda?</p>
              <p className="mt-1 text-[11px] text-muted">Revisa las integraciones o escribe a soporte desde la bandeja.</p>
            </div>
          </Card>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto scroll-thin p-4 sm:p-6">
      <div className="mx-auto max-w-5xl">
        <SectionTitle icon="help" title="Centro de ayuda" subtitle="Todo lo que necesitas para sacar el máximo partido a Inmobiliaria Segoviano." />

        <div className="relative mb-5">
          <Icon name="search" size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar artículos, integraciones, equipos…" className={`${inputClass} h-12 pl-11 text-sm`} />
        </div>

        <div className="mb-6 flex flex-wrap gap-2">
          {CATEGORIES.map((item) => (
            <button key={item} onClick={() => setCategory(item)} className={cx('rounded-lg px-3 py-1.5 text-xs font-bold transition', category === item ? 'bg-primary text-white' : 'bg-surface text-muted ring-1 ring-line hover:text-ink')}>
              {item}
            </button>
          ))}
        </div>

        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {articles.map((article) => (
            <button key={article.id} onClick={() => setOpenArticle(article)} className="group rounded-xl border border-line bg-surface p-5 text-left transition-colors hover:border-primary/40">
              <div className="flex items-center justify-between">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary-soft text-primary"><Icon name="book" size={17} /></span>
                <Icon name="chevronRight" size={16} className="text-muted transition group-hover:translate-x-1 group-hover:text-primary" />
              </div>
              <Badge tone="neutral" className="mt-3">{article.category}</Badge>
              <h3 className="mt-2 text-sm font-bold text-ink">{article.title}</h3>
              <p className="mt-1.5 line-clamp-2 text-[11px] leading-relaxed text-muted">{article.summary}</p>
              <p className="mt-3 text-[10px] font-semibold text-muted">{article.readMins} min de lectura</p>
            </button>
          ))}
        </div>
        {articles.length === 0 && <Card><EmptyState icon="search" title="Sin resultados" description="Prueba con otras palabras o cambia la categoría." /></Card>}

        <div className="mt-8 grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          <Card className="p-5">
            <h2 className="text-sm font-bold text-ink">Preguntas frecuentes</h2>
            <div className="mt-3 divide-y divide-line">
              {FAQ.map((item, index) => (
                <div key={item.q} className="py-3">
                  <button onClick={() => setOpenFaq(openFaq === index ? null : index)} className="flex w-full items-center justify-between gap-3 text-left">
                    <span className="text-xs font-bold text-ink">{item.q}</span>
                    <Icon name={openFaq === index ? 'chevronDown' : 'chevronRight'} size={15} className="shrink-0 text-muted" />
                  </button>
                  {openFaq === index && <p className="mt-2 text-[11px] leading-relaxed text-muted">{item.a}</p>}
                </div>
              ))}
            </div>
          </Card>

          <Card className="flex flex-col justify-between bg-raised p-5">
            <div>
              <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary-soft text-primary"><Icon name="bolt" size={19} /></span>
              <h2 className="mt-3 text-sm font-bold text-ink">¿Empiezas desde cero?</h2>
              <p className="mt-1 text-[11px] leading-relaxed text-muted">Sigue la guía de primeros pasos y conecta tu primer canal en menos de diez minutos.</p>
            </div>
            <Button variant="primary" size="sm" className="mt-4 w-full" icon="book" onClick={() => setOpenArticle(MOCK_ARTICLES[0])}>Leer primeros pasos</Button>
          </Card>
        </div>
      </div>
    </div>
  );
}
