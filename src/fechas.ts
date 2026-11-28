const dosDigitos = (n: number) => String(n).padStart(2, "0");

const FORMATO_ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Fecha local del dispositivo en formato ISO "AAAA-MM-DD". */
export function fechaLocal(ahora: Date): string {
  return `${ahora.getFullYear()}-${dosDigitos(ahora.getMonth() + 1)}-${dosDigitos(ahora.getDate())}`;
}

/** true si `valor` es una fecha ISO "AAAA-MM-DD" que existe en el calendario. */
export function esFechaValida(valor: unknown): valor is string {
  if (typeof valor !== "string") return false;
  const m = FORMATO_ISO.exec(valor);
  if (!m) return false;
  const [anio, mes, dia] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const d = new Date(anio, mes - 1, dia);
  return d.getFullYear() === anio && d.getMonth() === mes - 1 && d.getDate() === dia;
}

/** Fecha ISO del día anterior a `ahora` (hora local, sin problemas de horario de verano). */
function fechaDeAyer(ahora: Date): string {
  return fechaLocal(new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate() - 1));
}

export const SIN_FECHA = "Sin fecha";

/** Encabezado de un grupo: "Hoy", "Ayer", "dd/mm" o "Sin fecha". */
export function encabezadoDeDia(fecha: string | undefined, ahora: Date): string {
  if (!esFechaValida(fecha)) return SIN_FECHA;
  if (fecha === fechaLocal(ahora)) return "Hoy";
  if (fecha === fechaDeAyer(ahora)) return "Ayer";
  const [, mes, dia] = fecha.split("-");
  return `${dia}/${mes}`;
}

export type ConFecha = { fecha?: string };

export type GrupoDeDia<T> = {
  /** Fecha ISO del grupo, o null para el grupo "Sin fecha". */
  fecha: string | null;
  titulo: string;
  registros: T[];
};

/**
 * Agrupa los registros por día, del más reciente al más antiguo. Los que no
 * tienen fecha válida van en un grupo "Sin fecha" al final. Dentro de cada
 * grupo se respeta el orden original.
 */
export function agruparPorDia<T extends ConFecha>(
  registros: readonly T[],
  ahora: Date,
): GrupoDeDia<T>[] {
  const porFecha = new Map<string, T[]>();
  const sinFecha: T[] = [];
  for (const r of registros) {
    if (esFechaValida(r.fecha)) {
      const grupo = porFecha.get(r.fecha);
      if (grupo) grupo.push(r);
      else porFecha.set(r.fecha, [r]);
    } else {
      sinFecha.push(r);
    }
  }
  const grupos: GrupoDeDia<T>[] = [...porFecha.keys()]
    .sort((a, b) => (a < b ? 1 : a > b ? -1 : 0))
    .map((fecha) => ({
      fecha,
      titulo: encabezadoDeDia(fecha, ahora),
      registros: porFecha.get(fecha)!,
    }));
  if (sinFecha.length > 0) grupos.push({ fecha: null, titulo: SIN_FECHA, registros: sinFecha });
  return grupos;
}

/** Solo los registros cargados el día de `ahora`. */
export function registrosDeHoy<T extends ConFecha>(registros: readonly T[], ahora: Date): T[] {
  const hoy = fechaLocal(ahora);
  return registros.filter((r) => r.fecha === hoy);
}
