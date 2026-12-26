import { useState } from "react";
import { barberInitials } from "../../booking";

const TEST_BARBER_PHOTOS = [
  "/images/barbers/barbero-1.jpg",
  "/images/barbers/barbero-2.jpg",
  "/images/barbers/barbero-3.jpg",
] as const;

const NAMED_TEST_PHOTOS: Record<string, string> = {
  "barbero uno": TEST_BARBER_PHOTOS[0],
  "barbero 1": TEST_BARBER_PHOTOS[0],
  "barbero dos": TEST_BARBER_PHOTOS[1],
  "barbero 2": TEST_BARBER_PHOTOS[1],
  "barbero tres": TEST_BARBER_PHOTOS[2],
  "barbero 3": TEST_BARBER_PHOTOS[2],
};

function normalizeBarberName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/**
 * Resuelve la imagen de prueba local (`client/public/images/barbers/`) de un barbero.
 * Prioriza los nombres del seed y, si no coincide, usa el índice en la lista activa
 * para mantener la misma foto entre pasos y vistas (con respaldo automático a monograma).
 */
export function resolveBarberPhoto(name: string, index?: number): string | null {
  const byName = NAMED_TEST_PHOTOS[normalizeBarberName(name)];
  if (byName) {
    return byName;
  }
  if (typeof index === "number" && index >= 0) {
    return TEST_BARBER_PHOTOS[index % TEST_BARBER_PHOTOS.length] ?? null;
  }
  return null;
}

const failedBarberPhotos = new Set<string>();

/** Limpia la caché de URLs fallidas (útil en pruebas unitarias). */
export function clearFailedBarberPhotosCache(): void {
  failedBarberPhotos.clear();
}

export interface BarberAvatarProps {
  name: string;
  /** Índice 0-based del barbero en el listado activo para asignar foto de prueba consistente. */
  index?: number;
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
  index,
  className = "size-12 rounded-xl",
  fallbackClassName = "bg-brand-ink text-sm font-black italic text-brand-white",
  alt = "",
  loading = "lazy",
  width = 320,
  height = 320,
}: BarberAvatarProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const src = resolveBarberPhoto(name, index);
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
