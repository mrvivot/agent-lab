import { FormEvent, Fragment, ReactNode, useState } from "react";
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

/** Segunda línea de cada fila: "3 series · 10 reps · 50 kg". */
function datosSerie(r: Pick<Registro, "series" | "repeticiones" | "peso">): string {
  return `${r.series} series · ${r.repeticiones} reps · ${r.peso} kg`;
}

// Anchos compartidos por los títulos de columna y las filas, para que queden alineados.
// Acciones: dos botones de 40 px + 4 px de separación = 84 px, igual en celular (~375 px).
const COL_EJERCICIO = "min-w-0 flex-1";
const COL_VOLUMEN = "w-24 shrink-0 whitespace-nowrap";
const COL_ACCIONES = "w-[84px] shrink-0";

// Botón de ícono: 40 × 40 px de área táctil y foco visible al navegar con teclado.
const BOTON_ICONO =
  "inline-flex h-10 w-10 shrink-0 items-center justify-center rounded hover:bg-slate-700 " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400";

/** Base común de los íconos: mismo tamaño y trazo. Es decorativo; el nombre lo da el botón. */
function Icono({ children }: { children: ReactNode }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  );
}

/** Copiar: dos rectángulos superpuestos. */
const IconoDuplicar = () => (
  <Icono>
    <rect x="9" y="9" width="11" height="11" rx="2" />
    <path d="M15 9V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h3" />
  </Icono>
);

/** Tacho de basura: tapa, manija, cuerpo y dos ranuras. */
const IconoEliminar = () => (
  <Icono>
    <path d="M4 7h16" />
    <path d="M9 7V4h6v3" />
    <path d="M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12" />
    <path d="M10 11v6M14 11v6" />
  </Icono>
);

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

      {grupos.length > 0 && (
        // Títulos de columna solo visuales: cada fila trae su propio texto para lectores de pantalla.
        <div
          aria-hidden="true"
          data-testid="encabezados-registros"
          className="mt-6 flex items-end gap-2 px-3 text-xs font-medium text-slate-500"
        >
          <span className={COL_EJERCICIO}>Ejercicio</span>
          <span className={`${COL_VOLUMEN} text-right`}>Volumen</span>
          <span className={COL_ACCIONES} />
        </div>
      )}
      <ul aria-label="Registros" className="mt-2 flex flex-col gap-2">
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
                className="flex items-center gap-2 rounded bg-slate-800 px-3 py-2"
              >
                <div className={COL_EJERCICIO}>
                  <p className="break-words font-semibold text-slate-100">{r.ejercicio}</p>
                  <p className="break-words text-sm text-slate-400">{datosSerie(r)}</p>
                </div>
                <p className={`${COL_VOLUMEN} text-right text-slate-300 tabular-nums`}>
                  <span className="sr-only">Volumen: </span>
                  <span>{formatearVolumen(volumenTotal([r]))}</span>
                </p>
                <div className={`${COL_ACCIONES} flex justify-end gap-1`}>
                  <button
                    type="button"
                    onClick={() => duplicar(r)}
                    aria-label={`Duplicar ${r.ejercicio}: ${datosSerie(r)}`}
                    title="Duplicar"
                    className={`${BOTON_ICONO} text-emerald-300`}
                  >
                    <IconoDuplicar />
                  </button>
                  <button
                    type="button"
                    onClick={() => eliminar(r.id)}
                    aria-label={`Eliminar ${r.ejercicio}: ${datosSerie(r)}`}
                    title="Eliminar"
                    className={`${BOTON_ICONO} text-red-300`}
                  >
                    <IconoEliminar />
                  </button>
                </div>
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
