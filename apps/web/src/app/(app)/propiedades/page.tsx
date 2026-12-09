'use client';

import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Icon } from '@/components/icons';
import { Avatar, Badge, Button, Card, EmptyState, Field, inputClass, Modal, SectionTitle } from '@/components/ui';
import { createProperty, deleteProperty, listProperties, patchProperty, type PropertyInput } from '@/lib/api';
import { useStore } from '@/lib/store';
import { cx } from '@/lib/utils';
import type { PropertyDTO, PropertyOperation, PropertyStatus } from '@/lib/types';

const OPERATION_LABEL: Record<PropertyOperation, string> = { SALE: 'Venta', RENT: 'Alquiler' };
const STATUS_LABEL: Record<PropertyStatus, string> = {
  AVAILABLE: 'Disponible', RESERVED: 'Apartada', SOLD: 'Vendida', RENTED: 'Rentada', ARCHIVED: 'Archivada',
};
const STATUS_TONE: Record<PropertyStatus, 'primary' | 'warn' | 'accent' | 'neutral'> = {
  AVAILABLE: 'primary', RESERVED: 'warn', SOLD: 'accent', RENTED: 'accent', ARCHIVED: 'neutral',
};
const TYPES = ['Casa', 'Departamento', 'Terreno', 'Oficina', 'Local comercial', 'Bodega', 'Edificio'];

interface FormState {
  title: string;
  description: string;
  operation: PropertyOperation;
  propertyType: string;
  price: string;
  currency: string;
  bedrooms: string;
  bathrooms: string;
  areaM2: string;
  address: string;
  city: string;
  status: PropertyStatus;
  contactId: string;
}

const EMPTY_FORM: FormState = {
  title: '', description: '', operation: 'SALE', propertyType: 'Casa', price: '', currency: 'MXN',
  bedrooms: '', bathrooms: '', areaM2: '', address: '', city: 'León', status: 'AVAILABLE', contactId: '',
};

function formatPrice(property: PropertyDTO): string {
  try {
    return new Intl.NumberFormat('es-MX', {
      style: 'currency', currency: property.currency || 'MXN', maximumFractionDigits: 0,
    }).format(property.price);
  } catch {
    return `${property.price} ${property.currency}`;
  }
}

function toInput(form: FormState): PropertyInput {
  const num = (value: string): number | null => (value.trim() === '' ? null : Number(value));
  return {
    title: form.title.trim(),
    description: form.description.trim() || null,
    operation: form.operation,
    propertyType: form.propertyType,
    price: Number(form.price),
    currency: form.currency,
    bedrooms: num(form.bedrooms),
    bathrooms: num(form.bathrooms),
    areaM2: num(form.areaM2),
    address: form.address.trim() || null,
    city: form.city.trim() || null,
    status: form.status,
    contactId: form.contactId || null,
  };
}

export default function PropiedadesPage() {
  const { contacts, users } = useStore();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [operation, setOperation] = useState<'ALL' | PropertyOperation>('ALL');
  const [status, setStatus] = useState<'ALL' | PropertyStatus>('ALL');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<PropertyDTO | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [deleting, setDeleting] = useState<PropertyDTO | null>(null);
  const [saving, setSaving] = useState(false);

  const query = useMemo(
    () => ({
      q: search.trim() || undefined,
      operation: operation === 'ALL' ? undefined : operation,
      status: status === 'ALL' ? undefined : status,
    }),
    [search, operation, status],
  );

  const { data, isError, isFetching, refetch } = useQuery({
    queryKey: ['properties', query],
    queryFn: () => listProperties(query),
  });

  const items = data?.items ?? [];

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormOpen(true);
  };

  const openEdit = (property: PropertyDTO) => {
    setEditing(property);
    setForm({
      title: property.title,
      description: property.description ?? '',
      operation: property.operation,
      propertyType: property.propertyType,
      price: String(property.price),
      currency: property.currency,
      bedrooms: property.bedrooms == null ? '' : String(property.bedrooms),
      bathrooms: property.bathrooms == null ? '' : String(property.bathrooms),
      areaM2: property.areaM2 == null ? '' : String(property.areaM2),
      address: property.address ?? '',
      city: property.city ?? '',
      status: property.status,
      contactId: property.contactId ?? '',
    });
    setFormOpen(true);
  };

  const save = async () => {
    if (!form.title.trim() || !form.price || Number(form.price) <= 0) return;
    setSaving(true);
    try {
      const payload = toInput(form);
      if (editing) await patchProperty(editing.id, payload);
      else await createProperty(payload);
      setFormOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['properties'] });
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!deleting) return;
    await deleteProperty(deleting.id);
    setDeleting(null);
    await queryClient.invalidateQueries({ queryKey: ['properties'] });
  };

  const contactName = (property: PropertyDTO): string | undefined =>
    property.contact?.name ?? contacts.find((item) => item.id === property.contactId)?.name;

  return (
    <div className="h-full overflow-y-auto scroll-thin p-4 sm:p-6">
      <SectionTitle
        icon="home"
        title="Propiedades"
        subtitle="Inventario de venta y alquiler de Inmobiliaria Segoviano"
        action={<Button variant="primary" icon="plus" onClick={openCreate}>Nueva propiedad</Button>}
      />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative min-w-[220px] flex-1">
          <Icon name="search" size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Buscar por título, dirección o ciudad…"
            className={`${inputClass} pl-9`}
          />
        </div>
        <select className="h-9 w-40 rounded-lg border border-line bg-surface px-2.5 text-xs font-semibold text-ink outline-none focus:border-primary" value={operation} onChange={(event) => setOperation(event.target.value as 'ALL' | PropertyOperation)}>
          <option value="ALL">Venta y alquiler</option>
          <option value="SALE">Solo venta</option>
          <option value="RENT">Solo alquiler</option>
        </select>
        <select className="h-9 w-44 rounded-lg border border-line bg-surface px-2.5 text-xs font-semibold text-ink outline-none focus:border-primary" value={status} onChange={(event) => setStatus(event.target.value as 'ALL' | PropertyStatus)}>
          <option value="ALL">Todos los estados</option>
          {(Object.keys(STATUS_LABEL) as PropertyStatus[]).map((value) => (
            <option key={value} value={value}>{STATUS_LABEL[value]}</option>
          ))}
        </select>
        {isFetching && <span className="text-[11px] text-muted">Actualizando…</span>}
      </div>

      {isError ? (
        <Card className="p-6">
          <EmptyState
            icon="alert"
            title="No se pudieron cargar las propiedades"
            description="Revisa la conexión con la API e inténtalo de nuevo."
          />
          <div className="mt-3 flex justify-center">
            <Button variant="secondary" size="sm" icon="refresh" onClick={() => void refetch()}>Reintentar</Button>
          </div>
        </Card>
      ) : items.length === 0 ? (
        <Card className="p-6">
          <EmptyState icon="home" title="Sin propiedades" description="Aún no hay propiedades con estos filtros. Crea la primera con «Nueva propiedad»." />
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {items.map((property) => {
            const owner = contactName(property);
            const agent = users.find((user) => user.id === property.agentId);
            return (
              <Card key={property.id} className="flex flex-col p-5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge tone={property.operation === 'SALE' ? 'primary' : 'accent'}>{OPERATION_LABEL[property.operation]}</Badge>
                  <Badge tone={STATUS_TONE[property.status]}>{STATUS_LABEL[property.status]}</Badge>
                  <span className="rounded bg-raised px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-muted">{property.propertyType}</span>
                </div>
                <h3 className="mt-3 text-sm font-bold leading-snug text-ink">{property.title}</h3>
                <p className="mt-1 text-xl font-bold tracking-tight text-primary">{formatPrice(property)}</p>
                <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted">
                  {property.bedrooms != null && <span>{property.bedrooms} rec.</span>}
                  {property.bathrooms != null && <span>{property.bathrooms} baños</span>}
                  {property.areaM2 != null && <span>{property.areaM2} m²</span>}
                  {(property.address || property.city) && (
                    <span className="inline-flex items-center gap-1">
                      <Icon name="info" size={12} /> {[property.address, property.city].filter(Boolean).join(', ')}
                    </span>
                  )}
                </p>
                {property.description && <p className="mt-2 line-clamp-2 text-[11px] leading-relaxed text-muted">{property.description}</p>}
                <div className="mt-3 space-y-1 border-t border-line pt-3 text-[11px]">
                  {owner && (
                    <p className="flex items-center gap-2 text-muted">
                      <Avatar name={owner} size={18} /> <span className="font-semibold text-ink">{owner}</span>
                    </p>
                  )}
                  {agent && <p className="text-muted">Asesor: <span className="font-semibold text-ink">{agent.name}</span></p>}
                </div>
                <div className="mt-auto flex gap-2 pt-4">
                  <Button variant="secondary" size="sm" icon="pencil" className="flex-1" onClick={() => openEdit(property)}>Editar</Button>
                  <Button variant="danger" size="sm" icon="trash" onClick={() => setDeleting(property)}>Eliminar</Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Modal open={formOpen} onClose={() => setFormOpen(false)} title={editing ? 'Editar propiedad' : 'Nueva propiedad'} width="max-w-2xl">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Título" className="sm:col-span-2">
            <input className={inputClass} value={form.title} onChange={(e) => setForm((c) => ({ ...c, title: e.target.value }))} placeholder="Ej. Casa en venta cerca del centro" />
          </Field>
          <Field label="Operación">
            <select className={inputClass} value={form.operation} onChange={(e) => setForm((c) => ({ ...c, operation: e.target.value as PropertyOperation }))}>
              <option value="SALE">Venta</option>
              <option value="RENT">Alquiler</option>
            </select>
          </Field>
          <Field label="Tipo de propiedad">
            <select className={inputClass} value={form.propertyType} onChange={(e) => setForm((c) => ({ ...c, propertyType: e.target.value }))}>
              {TYPES.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </Field>
          <Field label={form.operation === 'RENT' ? 'Renta mensual (MXN)' : 'Precio de venta (MXN)'}>
            <input type="number" min="0" className={inputClass} value={form.price} onChange={(e) => setForm((c) => ({ ...c, price: e.target.value }))} placeholder="0" />
          </Field>
          <Field label="Estado">
            <select className={inputClass} value={form.status} onChange={(e) => setForm((c) => ({ ...c, status: e.target.value as PropertyStatus }))}>
              {(Object.keys(STATUS_LABEL) as PropertyStatus[]).map((value) => (
                <option key={value} value={value}>{STATUS_LABEL[value]}</option>
              ))}
            </select>
          </Field>
          <Field label="Recámaras">
            <input type="number" min="0" className={inputClass} value={form.bedrooms} onChange={(e) => setForm((c) => ({ ...c, bedrooms: e.target.value }))} placeholder="—" />
          </Field>
          <Field label="Baños">
            <input type="number" min="0" className={inputClass} value={form.bathrooms} onChange={(e) => setForm((c) => ({ ...c, bathrooms: e.target.value }))} placeholder="—" />
          </Field>
          <Field label="Superficie (m²)">
            <input type="number" min="0" className={inputClass} value={form.areaM2} onChange={(e) => setForm((c) => ({ ...c, areaM2: e.target.value }))} placeholder="—" />
          </Field>
          <Field label="Contacto (propietario/vendedor)">
            <select className={inputClass} value={form.contactId} onChange={(e) => setForm((c) => ({ ...c, contactId: e.target.value }))}>
              <option value="">Sin contacto</option>
              {contacts.map((contact) => (
                <option key={contact.id} value={contact.id}>{contact.name ?? contact.email ?? 'Contacto'}</option>
              ))}
            </select>
          </Field>
          <Field label="Dirección" className="sm:col-span-2">
            <input className={inputClass} value={form.address} onChange={(e) => setForm((c) => ({ ...c, address: e.target.value }))} placeholder="Calle y número" />
          </Field>
          <Field label="Ciudad" className="sm:col-span-2">
            <input className={inputClass} value={form.city} onChange={(e) => setForm((c) => ({ ...c, city: e.target.value }))} placeholder="León" />
          </Field>
          <Field label="Descripción" className="sm:col-span-2">
            <textarea className={inputClass} rows={3} value={form.description} onChange={(e) => setForm((c) => ({ ...c, description: e.target.value }))} placeholder="Características, condiciones, amenidades…" />
          </Field>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setFormOpen(false)}>Cancelar</Button>
          <Button
            variant="primary"
            icon="check"
            disabled={saving || !form.title.trim() || !form.price || Number(form.price) <= 0}
            onClick={() => void save()}
          >
            {saving ? 'Guardando…' : editing ? 'Guardar cambios' : 'Crear propiedad'}
          </Button>
        </div>
      </Modal>

      <Modal open={deleting !== null} onClose={() => setDeleting(null)} title="Eliminar propiedad">
        <p className="text-xs leading-relaxed text-muted">
          Se eliminará «{deleting?.title}» del inventario. Esta acción no se puede deshacer.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setDeleting(null)}>Cancelar</Button>
          <Button variant="danger" icon="trash" onClick={() => void remove()}>Eliminar definitivamente</Button>
        </div>
      </Modal>
    </div>
  );
}
