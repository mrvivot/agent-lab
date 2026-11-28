type SerieConPeso = { repeticiones: number; peso: number };

/**
 * Devuelve la serie con mayor peso. Si hay empate de peso, gana la de más
 * repeticiones (y ante empate total, la primera). Sin series devuelve null.
 */
export function mejorSerie<T extends SerieConPeso>(registros: readonly T[]): T | null {
  return registros.reduce<T | null>((mejor, r) => {
    if (
      mejor === null ||
      r.peso > mejor.peso ||
      (r.peso === mejor.peso && r.repeticiones > mejor.repeticiones)
    ) {
      return r;
    }
    return mejor;
  }, null);
}

const formato = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 2 });

/** Formatea una serie como "60 kg × 5" (peso con formato es-AR). */
export function formatearSerie(serie: SerieConPeso): string {
  return `${formato.format(serie.peso)} kg × ${serie.repeticiones}`;
}
