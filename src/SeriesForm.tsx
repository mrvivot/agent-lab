import { FormEvent, Fragment, useState } from "react";
import { agruparPorDia, fechaLocal, registrosDeHoy } from "./fechas";
import { cargarRegistros, guardarRegistros } from "./registrosPersistencia";
import { formatearSerie, mejorSerie } from "./mejorSerie";
import { formatearVolumen, volumenTotal } from "./volumen";

export type Registro = {
  id: number;
  ejercicio: string;
  series: number;
  repeticiones: number;
  peso: number;
  /** Día en que se cargó la serie (ISO "AAAA-MM-DD", hora local). Ausente en datos viejos. */
  fecha?: string;
};

const camposVacios = { ejercicio: "", series: "", repeticiones: "", peso: "" };

type Campo = keyof typeof camposVacios;
type Errores = Partial<Record<Campo, string>>;

const etiquetas: Record<Campo, string> = {
  ejercicio: "Ejercicio",
  series: "Series",
  repeticiones: "Repeticiones",
  peso: "Peso (kg)",
};

function parseNumero(valor: string, entero: boolean, minimo: number): number | null {
  if (valor.trim() === "") return null;
  const n = Number(valor);
  if (!Number.isFinite(n) || n < minimo) return null;
  if (entero && !Number.isInteger(n)) return null;
  return n;
}

type Props = {
  /** Devuelve el momento actual. Se inyecta para que los tests no dependan del día. */
  ahora?: () => Date;
};

const ahoraReal = () => new Date();

export default function SeriesForm({ ahora = ahoraReal }: Props) {
  const [campos, setCampos] = useState(camposVacios);
  const [registros, setRegistros] = useState<Registro[]>(cargarRegistros);
  const [errores, setErrores] = useState<Errores>({});
  const [siguienteId, setSiguienteId] = useState(
    () => registros.reduce((max, r) => Math.max(max, r.id), 0) + 1,
  );

  const actualizar = (campo: Campo) => (valor: string) =>
    setCampos((prev) => ({ ...prev, [campo]: valor }));

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const ejercicio = campos.ejercicio.trim();
    const series = parseNumero(campos.series, true, 0);
    const repeticiones = parseNumero(campos.repeticiones, true, 1);
    const peso = parseNumero(campos.peso, false, 0);

    const nuevosErrores: Errores = {};
    if (ejercicio === "") nuevosErrores.ejercicio = "El ejercicio no puede estar vacío.";
    if (series === null) nuevosErrores.series = "Las series deben ser un número entero ≥ 0.";
    if (repeticiones === null)
      nuevosErrores.repeticiones = "Las repeticiones deben ser un número entero ≥ 1.";
    if (peso === null) nuevosErrores.peso = "El peso debe ser un número ≥ 0.";

    if (series === null || repeticiones === null || peso === null || ejercicio === "") {
      setErrores(nuevosErrores);
      return;
    }

    agregarRegistro({ ejercicio, series, repeticiones, peso });
    setCampos(camposVacios);
    setErrores({});
  };

  /** Agrega una serie nueva con la fecha de hoy y la guarda. */
  const agregarRegistro = (datos: Omit<Registro, "id" | "fecha">) => {
    const nuevos = [
      ...registros,
      { ...datos, id: siguienteId, fecha: fechaLocal(ahora()) },
    ];
    setRegistros(nuevos);
    guardarRegistros(nuevos);
    setSiguienteId((id) => id + 1);
  };

  const duplicar = (r: Registro) =>
    agregarRegistro({
      ejercicio: r.ejercicio,
      series: r.series,
      repeticiones: r.repeticiones,
      peso: r.peso,
    });

  const eliminar = (id: number) => {
    const nuevos = registros.filter((r) => r.id !== id);
    setRegistros(nuevos);
    guardarRegistros(nuevos);
  };

  const momento = ahora();
  const grupos = agruparPorDia(registros, momento);
  const deHoy = registrosDeHoy(registros, momento);
  const mejor = mejorSerie(deHoy);

  const camposConError = (Object.keys(etiquetas) as Campo[]).filter((c) => errores[c]);

  const propsError = (campo: Campo) =>
    errores[campo]
      ? { "aria-invalid": true, "aria-describedby": `error-${campo}` }
      : {};

  const mensajeError = (campo: Campo) =>
    errores[campo] && (
      <p id={`error-${campo}`} className="text-sm text-red-400">
        {errores[campo]}
      </p>
    );

  const inputClass =
    "rounded bg-slate-800 border border-slate-600 px-2 py-1 text-slate-100";

  return (
    <section className="mt-8 w-full max-w-md">
      <form
        onSubmit={handleSubmit}
        noValidate
        aria-label="Registrar serie"
        className="flex flex-col gap-3"
      >
        <div className="flex flex-col gap-1">
          <label className="flex flex-col gap-1">
            Ejercicio
            <input
              type="text"
              value={campos.ejercicio}
              {...propsError("ejercicio")}
              onChange={(e) => actualizar("ejercicio")(e.target.value)}
              className={inputClass}
            />
          </label>
          {mensajeError("ejercicio")}
        </div>
        <div className="flex flex-col gap-1">
          <label className="flex flex-col gap-1">
            Series
            <input
              type="number"
              min={0}
              step={1}
              value={campos.series}
              {...propsError("series")}
              onChange={(e) => actualizar("series")(e.target.value)}
              className={inputClass}
            />
          </label>
          {mensajeError("series")}
        </div>
        <div className="flex flex-col gap-1">
          <label className="flex flex-col gap-1">
            Repeticiones
            <input
              type="number"
              min={1}
              step={1}
              value={campos.repeticiones}
              {...propsError("repeticiones")}
              onChange={(e) => actualizar("repeticiones")(e.target.value)}
              className={inputClass}
            />
          </label>
          {mensajeError("repeticiones")}
        </div>
        <div className="flex flex-col gap-1">
          <label className="flex flex-col gap-1">
            Peso (kg)
            <input
              type="number"
              min={0}
              step="any"
              value={campos.peso}
              {...propsError("peso")}
              onChange={(e) => actualizar("peso")(e.target.value)}
              className={inputClass}
            />
          </label>
          {mensajeError("peso")}
        </div>
        {camposConError.length > 0 && (
          <p role="alert" className="text-red-400">
            Revisá los campos marcados:{" "}
            {camposConError.map((c) => etiquetas[c]).join(", ")}.
          </p>
        )}
        <button
          type="submit"
          className="rounded bg-emerald-600 px-4 py-2 font-semibold hover:bg-emerald-500"
        >
          Agregar
        </button>
      </form>

      <ul aria-label="Registros" className="mt-6 flex flex-col gap-2">
        {grupos.map((grupo) => (
          <Fragment key={grupo.fecha ?? "sin-fecha"}>
            <li role="presentation" className="mt-2 first:mt-0">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-400">
                {grupo.titulo}
              </h2>
            </li>
            {grupo.registros.map((r) => (
              <li
                key={r.id}
                className="flex items-center justify-between gap-2 rounded bg-slate-800 px-3 py-2"
              >
                <span className="flex-1">
                  {r.ejercicio} — {r.series} series × {r.repeticiones} reps — {r.peso} kg
                </span>
                <span className="whitespace-nowrap text-slate-300 tabular-nums">
                  {formatearVolumen(volumenTotal([r]))}
                </span>
                <span className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => duplicar(r)}
                    aria-label={`Duplicar ${r.ejercicio}: ${r.series} series × ${r.repeticiones} reps — ${r.peso} kg`}
                    className="rounded px-2 py-1 text-sm text-emerald-300 hover:bg-slate-700"
                  >
                    Duplicar
                  </button>
                  <button
                    type="button"
                    onClick={() => eliminar(r.id)}
                    aria-label={`Eliminar ${r.ejercicio}: ${r.series} series × ${r.repeticiones} reps — ${r.peso} kg`}
                    className="rounded px-2 py-1 text-sm text-red-300 hover:bg-slate-700"
                  >
                    Eliminar
                  </button>
                </span>
              </li>
            ))}
          </Fragment>
        ))}
      </ul>
      {deHoy.length === 0 ? (
        <p role="status" className="mt-6 text-slate-400">
          {registros.length === 0
            ? "Todavía no cargaste ninguna serie. ¡Agregá la primera!"
            : "Hoy todavía no cargaste ninguna serie. ¡Agregá la primera!"}
        </p>
      ) : (
        <>
          <p aria-label="Volumen total" className="mt-4 font-semibold">
            Volumen total: {formatearVolumen(volumenTotal(deHoy))}
          </p>
          {mejor && (
            <p aria-label="Mejor serie" className="mt-1 text-slate-300">
              Mejor serie: {formatearSerie(mejor)}
            </p>
          )}
        </>
      )}
    </section>
  );
}
