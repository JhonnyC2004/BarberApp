import { useState } from "react";
import { barberInitials } from "../../booking";

const TEST_BARBER_PHOTOS = [
  "/images/barbers/barbero-1.jpg",
  "/images/barbers/barbero-2.jpg",
  "/images/barbers/barbero-3.jpg",
] as const;

/** Hash FNV-1a de 32 bits para asignar una foto estable por `barberId` (DC-4). */
export function hashBarberId(barberId: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < barberId.length; i += 1) {
    hash ^= barberId.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Política DC-4: fotos locales de prueba solo en desarrollo y bajo bandera
 * explícita `VITE_ENABLE_DEMO_BARBER_PHOTOS=true`. En producción usa monograma.
 */
export function areDemoBarberPhotosEnabled(
  env: Partial<Record<string, string | boolean | undefined>> = import.meta.env,
): boolean {
  if (!env.DEV) {
    return false;
  }
  return (
    String(env.VITE_ENABLE_DEMO_BARBER_PHOTOS ?? "")
      .trim()
      .toLowerCase() === "true"
  );
}

/**
 * Resuelve la foto de prueba local de un barbero usando hash estable de `barberId`
 * (sin `index % 3` ni coincidencia por nombre). Devuelve `null` por defecto en prod.
 */
export function resolveBarberPhoto(
  barberId?: string,
  env?: Partial<Record<string, string | boolean | undefined>>,
): string | null {
  const normalizedId = barberId?.trim();
  if (!normalizedId || !areDemoBarberPhotosEnabled(env)) {
    return null;
  }
  const slot = hashBarberId(normalizedId) % TEST_BARBER_PHOTOS.length;
  return TEST_BARBER_PHOTOS[slot] ?? null;
}

const failedBarberPhotos = new Set<string>();

/** Limpia la caché de URLs fallidas (útil en pruebas unitarias). */
export function clearFailedBarberPhotosCache(): void {
  failedBarberPhotos.clear();
}

export interface BarberAvatarProps {
  name: string;
  /** ID estable del barbero para asignar foto de prueba (solo dev con bandera DC-4). */
  barberId?: string;
  /** Clases de tamaño, forma y borde del contenedor (`<img>` o monograma de respaldo). */
  className?: string;
  /** Clases aplicadas al monograma cuando no hay foto o falla su carga. */
  fallbackClassName?: string;
  /** Texto alternativo; omitir cuando el nombre del barbero ya aparece junto al avatar. */
  alt?: string;
  /** Prioridad de carga del navegador (`eager` para avatares visibles en el primer pantallazo). */
  loading?: "lazy" | "eager";
  /** Dimensiones intrínsecas de la imagen para evitar saltos de layout (CLS). */
  width?: number;
  height?: number;
}

export function BarberAvatar({
  name,
  barberId,
  className = "size-12 rounded-xl",
  fallbackClassName = "bg-brand-ink text-sm font-black italic text-brand-white",
  alt = "",
  loading = "lazy",
  width = 320,
  height = 320,
}: BarberAvatarProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const src = resolveBarberPhoto(barberId);
  const showImage = src !== null && !failedBarberPhotos.has(src) && failedSrc !== src;
  const decorative = alt === "";

  if (!showImage) {
    return (
      <span
        aria-hidden="true"
        className={`grid shrink-0 place-items-center ${className} ${fallbackClassName}`}
      >
        {barberInitials(name)}
      </span>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      width={width}
      height={height}
      aria-hidden={decorative ? true : undefined}
      loading={loading}
      decoding="async"
      onError={() => {
        failedBarberPhotos.add(src);
        setFailedSrc(src);
      }}
      className={`shrink-0 bg-brand-surface object-cover object-top ${className}`}
    />
  );
}
