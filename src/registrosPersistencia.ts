import type { Registro } from "./SeriesForm";
import { esFechaValida } from "./fechas";

export const CLAVE_REGISTROS = "gym-tracker:registros";

function esNumeroValido(valor: unknown): valor is number {
  return typeof valor === "number" && Number.isFinite(valor) && valor >= 0;
}

/** Valida los campos obligatorios. `fecha` es opcional: los datos viejos no la tienen. */
function esRegistro(valor: unknown): valor is Registro {
  if (typeof valor !== "object" || valor === null) return false;
  const r = valor as Record<string, unknown>;
  return (
    esNumeroValido(r.id) &&
    Number.isInteger(r.id) &&
    typeof r.ejercicio === "string" &&
    r.ejercicio.trim() !== "" &&
    esNumeroValido(r.series) &&
    Number.isInteger(r.series) &&
    esNumeroValido(r.repeticiones) &&
    Number.isInteger(r.repeticiones) &&
    esNumeroValido(r.peso)
  );
}

/**
 * Migración: los registros sin `fecha` (o con una fecha inválida) se conservan
 * sin fecha, sin inventarles una; la lista los muestra en "Sin fecha".
 */
function migrarRegistro(r: Registro): Registro {
  const { id, ejercicio, series, repeticiones, peso, fecha } = r;
  const base = { id, ejercicio, series, repeticiones, peso };
  return esFechaValida(fecha) ? { ...base, fecha } : base;
}

/**
 * Lee los registros guardados. Si no hay nada, el JSON no se puede parsear
 * o no es una lista, devuelve una lista vacía. Los elementos con formato
 * inválido se descartan uno por uno y se conservan los demás.
 */
export function cargarRegistros(): Registro[] {
  try {
    const crudo = window.localStorage.getItem(CLAVE_REGISTROS);
    if (crudo === null) return [];
    const datos: unknown = JSON.parse(crudo);
    if (!Array.isArray(datos)) return [];
    return datos.filter(esRegistro).map(migrarRegistro);
  } catch {
    return [];
  }
}

/** Guarda la lista completa de registros. Los errores de escritura se ignoran. */
export function guardarRegistros(registros: Registro[]): void {
  try {
    window.localStorage.setItem(CLAVE_REGISTROS, JSON.stringify(registros));
  } catch {
    // localStorage no disponible o lleno: la app sigue funcionando en memoria.
  }
}
