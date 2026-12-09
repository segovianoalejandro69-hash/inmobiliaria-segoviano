import React from 'react';

/**
 * Logotipo «AM» de Inmobiliaria Segoviano, recreado en vector fiel al
 * diseño original aportado por el cliente: A azul/cian con travesaño y
 * pie a la izquierda, M negra interrelacionada a la derecha.
 * Debe montarse sobre recuadro blanco para conservar sus colores.
 */
export function Logo({ height = 34, className }: { height?: number; className?: string }) {
  return (
    <svg
      viewBox="0 0 150 66"
      style={{ height, width: 'auto' }}
      className={className}
      role="img"
      aria-label="Inmobiliaria Segoviano"
      fill="none"
    >
      {/* Pie izquierdo de la A */}
      <path d="M6 56 H30" stroke="#0B5FFF" strokeWidth="10" />
      {/* Lado izquierdo de la A */}
      <path d="M18 56 L42 12" stroke="#0B5FFF" strokeWidth="11" />
      {/* Lado derecho de la A (cian) */}
      <path d="M42 12 L66 44" stroke="#26B4EA" strokeWidth="11" />
      {/* Travesaño de la A */}
      <path d="M28 40 H64" stroke="#0B5FFF" strokeWidth="9" />
      {/* M (Λ) negra interrelacionada */}
      <path d="M62 56 L78 12 L98 56" stroke="#111318" strokeWidth="12" />
    </svg>
  );
}
