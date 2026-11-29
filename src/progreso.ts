import { esFechaValida } from "./fechas";
import { mejorSerie } from "./mejorSerie";
import { volumenTotal } from "./volumen";

type SerieDeEjercicio = {
  ejercicio: string;
  series: number;
  repeticiones: number;
  peso: number;
  fecha?: string;
};

/**
 * Clave para agrupar ejercicios: sin espacios al principio ni al final, con
 * los espacios internos colapsados a uno y sin distinguir mayúsculas.
 * "Press banca" y "  press   BANCA " dan la misma clave.
 */
export function normalizarEjercicio(nombre: string): string {
  return nombre.trim().replace(/\s+/g, " ").toLocaleLowerCase("es");
}

export type DiaDeEjercicio<T> = {
  /** Fecha ISO "AAAA-MM-DD". */
  fecha: string;
  /** Mejor serie del día (mayor peso; ante empate, más repeticiones). */
  mejor: T;
  /** Volumen del día en kg (series × repeticiones × peso). */
  volumen: number;
};

export type Tendencia = "subio" | "bajo" | "igual";

export type ProgresoDeEjercicio<T> = {
  /** Nombre normalizado, sirve como identificador. */
  clave: string;
  /** Nombre tal como se cargó la última vez. */
  nombre: string;
  /** Días con series de este ejercicio, del más reciente al más antiguo. */
  dias: DiaDeEjercicio<T>[];
  /** Cantidad de registros de este ejercicio sin fecha (no entran en el progreso). */
  sinFecha: number;
  /** Comparación del último día contra el anterior; null si hay menos de dos días. */
  tendencia: Tendencia | null;
};

/**
 * Compara dos series con el mismo criterio que `mejorSerie`: primero el peso
 * y, a igual peso, las repeticiones.
 */
function compararSeries(a: { peso: number; repeticiones: number }, b: { peso: number; repeticiones: number }): number {
  if (a.peso !== b.peso) return a.peso - b.peso;
  return a.repeticiones - b.repeticiones;
}

/**
 * Tendencia de la mejor serie del último día respecto del día anterior.
 * `dias` va del más reciente al más antiguo. Con menos de dos días es null.
 */
export function calcularTendencia<T extends { peso: number; repeticiones: number }>(
  dias: readonly DiaDeEjercicio<T>[],
): Tendencia | null {
  if (dias.length < 2) return null;
  const diferencia = compararSeries(dias[0].mejor, dias[1].mejor);
  if (diferencia > 0) return "subio";
  if (diferencia < 0) return "bajo";
  return "igual";
}

/**
 * Agrupa los registros por ejercicio (normalizado) y, dentro de cada uno, por
 * día. Los registros sin fecha válida no entran en los días: solo se cuentan.
 * Los ejercicios se ordenan por su día más reciente (descendente) y, a igual
 * día, alfabéticamente. Los ejercicios que solo tienen registros sin fecha se
 * incluyen con `dias` vacío.
 */
export function progresoPorEjercicio<T extends SerieDeEjercicio>(
  registros: readonly T[],
): ProgresoDeEjercicio<T>[] {
  type Acumulado = { nombre: string; porFecha: Map<string, T[]>; sinFecha: number };
  const porClave = new Map<string, Acumulado>();

  for (const r of registros) {
    const clave = normalizarEjercicio(r.ejercicio);
    let acc = porClave.get(clave);
    if (!acc) {
      acc = { nombre: "", porFecha: new Map(), sinFecha: 0 };
      porClave.set(clave, acc);
    }
    // Los registros se guardan en orden de carga: el último pisa el nombre.
    acc.nombre = r.ejercicio.trim().replace(/\s+/g, " ");
    if (esFechaValida(r.fecha)) {
      const delDia = acc.porFecha.get(r.fecha);
      if (delDia) delDia.push(r);
      else acc.porFecha.set(r.fecha, [r]);
    } else {
      acc.sinFecha += 1;
    }
  }

  const resultado: ProgresoDeEjercicio<T>[] = [...porClave].map(([clave, acc]) => {
    const dias = [...acc.porFecha.keys()]
      .sort((a, b) => (a < b ? 1 : a > b ? -1 : 0))
      .map((fecha) => {
        const delDia = acc.porFecha.get(fecha)!;
        return { fecha, mejor: mejorSerie(delDia)!, volumen: volumenTotal(delDia) };
      });
    return { clave, nombre: acc.nombre, dias, sinFecha: acc.sinFecha, tendencia: calcularTendencia(dias) };
  });

  return resultado.sort((a, b) => {
    const fa = a.dias[0]?.fecha ?? "";
    const fb = b.dias[0]?.fecha ?? "";
    if (fa !== fb) return fa < fb ? 1 : -1;
    return a.clave.localeCompare(b.clave, "es");
  });
}

/** "2026-11-28" → "28/11/2026". */
export function formatearFecha(fecha: string): string {
  const [anio, mes, dia] = fecha.split("-");
  return `${dia}/${mes}/${anio}`;
}

export const TEXTO_TENDENCIA: Record<Tendencia, string> = {
  subio: "Subió",
  bajo: "Bajó",
  igual: "Igual",
};
