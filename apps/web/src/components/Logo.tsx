import React from 'react';

/**
 * Logotipo de Inmobiliaria Segoviano (recreado en vector fiel al diseño
 * aportado por el cliente): monograma AM entrelazado — trazo morado-azul,
 * cian y gris, con el texto SEGGAR en contorno debajo.
 * Debe montarse sobre recuadro blanco para conservar sus colores.
 */
export function Logo({ height = 34, className }: { height?: number; className?: string }) {
  return (
    <svg
      viewBox="0 0 176 96"
      style={{ height, width: 'auto' }}
      className={className}
      role="img"
      aria-label="Inmobiliaria Segoviano"
      fill="none"
    >
      {/* M gris (pico derecho), detrás del resto */}
      <path
        d="M92 74 L116 18 Q121 10 127 18 L152 64"
        stroke="#7F7F7F"
        strokeWidth="13"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* A cian: pico central y bajada derecha sobre la M */}
      <path
        d="M44 52 L68 16 Q73 8 79 16 L98 74"
        stroke="#6BD3F5"
        strokeWidth="13"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Trazo morado-azul: pie izquierdo, subida y travesaño sobre la A */}
      <path
        d="M10 78 H36 L54 44 H82"
        stroke="#7478F2"
        strokeWidth="13"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Texto del logotipo en contorno */}
      <text
        x="54"
        y="93"
        fontFamily="'Segoe Script', 'Brush Script MT', cursive"
        fontSize="20"
        fontStyle="italic"
        fontWeight="600"
        letterSpacing="1"
        fill="#FFFFFF"
        stroke="#7F7F7F"
        strokeWidth="1.1"
      >
        SEGGAR
      </text>
    </svg>
  );
}
