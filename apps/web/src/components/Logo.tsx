import React from 'react';

/**
 * Logotipo «AM» de Inmobiliaria Segoviano (recreado en vector desde el
 * diseño aportado por el cliente): la A en azul/cian y la M en el color
 * del texto del tema, para que se lea sobre fondos claros y oscuros.
 */
export function Logo({ height = 34, className }: { height?: number; className?: string }) {
  return (
    <svg
      viewBox="0 0 112 68"
      style={{ height, width: 'auto' }}
      className={className}
      role="img"
      aria-label="Inmobiliaria Segoviano"
      fill="none"
    >
      {/* Base de la A */}
      <path d="M4 60 H22" stroke="#0B5FFF" strokeWidth="11" />
      {/* Lado izquierdo de la A */}
      <path d="M16 60 L36 14" stroke="#0B5FFF" strokeWidth="11" />
      {/* Lado derecho de la A (cian) */}
      <path d="M36 14 L56 48" stroke="#26B4EA" strokeWidth="11" />
      {/* Travesaño de la A */}
      <path d="M24 42 H54" stroke="#0B5FFF" strokeWidth="10" />
      {/* M (Λ) en color del tema */}
      <path d="M64 60 L84 14 L104 60" strokeWidth="12" style={{ stroke: 'rgb(var(--c-ink))' }} />
    </svg>
  );
}
