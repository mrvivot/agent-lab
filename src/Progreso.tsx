import { useId, useState } from "react";
import { cargarRegistros } from "./registrosPersistencia";
import { formatearSerie } from "./mejorSerie";
import { formatearVolumen } from "./volumen";
import {
  type DiaDeEjercicio,
  type ProgresoDeEjercicio,
  type Tendencia,
  TEXTO_TENDENCIA,
  formatearFecha,
  progresoPorEjercicio,
} from "./progreso";
import type { Registro } from "./SeriesForm";

const formatoKg = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 2 });

const SIMBOLO_TENDENCIA: Record<Tendencia, string> = { subio: "↑", bajo: "↓", igual: "=" };

const COLOR_TENDENCIA: Record<Tendencia, string> = {
  subio: "text-emerald-400",
  bajo: "text-red-400",
  igual: "text-slate-400",
};

function plural(n: number, singular: string, pluralTexto: string) {
  return `${n} ${n === 1 ? singular : pluralTexto}`;
}

type GraficoProps = {
  dias: readonly DiaDeEjercicio<Registro>[];
  titulo: string;
  /** id de la tabla que funciona como alternativa textual del gráfico. */
  idTabla: string;
};

const ANCHO = 320;
const ALTO = 160;
const MARGEN = { arriba: 16, derecha: 16, abajo: 24, izquierda: 44 };

/** Evolución del peso de la mejor serie por día, en orden cronológico. */
function GraficoProgreso({ dias, titulo, idTabla }: GraficoProps) {
  const idTitulo = useId();
  const cronologico = [...dias].reverse();
  const pesos = cronologico.map((d) => d.mejor.peso);
  const min = Math.min(...pesos);
  const max = Math.max(...pesos);
  const ancho = ANCHO - MARGEN.izquierda - MARGEN.derecha;
  const alto = ALTO - MARGEN.arriba - MARGEN.abajo;

  const x = (i: number) =>
    MARGEN.izquierda + (cronologico.length === 1 ? ancho / 2 : (i * ancho) / (cronologico.length - 1));
  const y = (peso: number) =>
    MARGEN.arriba + (max === min ? alto / 2 : ((max - peso) * alto) / (max - min));

  const puntos = cronologico.map((d, i) => `${x(i)},${y(d.mejor.peso)}`).join(" ");
  const primero = cronologico[0];
  const ultimo = cronologico[cronologico.length - 1];

  return (
    <svg
      role="img"
      aria-labelledby={idTitulo}
      aria-describedby={idTabla}
      viewBox={`0 0 ${ANCHO} ${ALTO}`}
      className="mt-4 w-full rounded bg-slate-800"
    >
      <title id={idTitulo}>{titulo}</title>
      <line
        x1={MARGEN.izquierda}
        y1={MARGEN.arriba + alto}
        x2={MARGEN.izquierda + ancho}
        y2={MARGEN.arriba + alto}
        className="stroke-slate-600"
      />
      <text x={MARGEN.izquierda - 6} y={y(max) + 4} textAnchor="end" className="fill-slate-400 text-[10px]">
        {formatoKg.format(max)} kg
      </text>
      {max !== min && (
        <text x={MARGEN.izquierda - 6} y={y(min) + 4} textAnchor="end" className="fill-slate-400 text-[10px]">
          {formatoKg.format(min)} kg
        </text>
      )}
      <text x={x(0)} y={ALTO - 6} textAnchor={cronologico.length === 1 ? "middle" : "start"} className="fill-slate-400 text-[10px]">
        {formatearFecha(primero.fecha)}
      </text>
      {cronologico.length > 1 && (
        <text x={x(cronologico.length - 1)} y={ALTO - 6} textAnchor="end" className="fill-slate-400 text-[10px]">
          {formatearFecha(ultimo.fecha)}
        </text>
      )}
      {cronologico.length > 1 && (
        <polyline points={puntos} fill="none" strokeWidth={2} className="stroke-emerald-400" />
      )}
      {cronologico.map((d, i) => (
        <circle key={d.fecha} cx={x(i)} cy={y(d.mejor.peso)} r={3.5} className="fill-emerald-400" />
      ))}
    </svg>
  );
}

function TextoTendencia({ tendencia }: { tendencia: Tendencia | null }) {
  if (tendencia === null) return null;
  return (
    <span className={`text-sm ${COLOR_TENDENCIA[tendencia]}`}>
      <span aria-hidden="true">{SIMBOLO_TENDENCIA[tendencia]} </span>
      {TEXTO_TENDENCIA[tendencia]}
    </span>
  );
}

function Detalle({ ejercicio }: { ejercicio: ProgresoDeEjercicio<Registro> }) {
  const idTabla = useId();
  return (
    <section aria-labelledby={`${idTabla}-titulo`} className="mt-6">
      <h2 id={`${idTabla}-titulo`} className="text-xl font-semibold">
        {ejercicio.nombre}
      </h2>
      {ejercicio.sinFecha > 0 && (
        <p role="note" className="mt-1 text-sm text-amber-300">
          {plural(ejercicio.sinFecha, "registro sin fecha no se incluye", "registros sin fecha no se incluyen")}{" "}
          en el progreso.
        </p>
      )}
      <GraficoProgreso
        dias={ejercicio.dias}
        titulo={`Evolución del peso de la mejor serie de ${ejercicio.nombre}`}
        idTabla={idTabla}
      />
      <table id={idTabla} className="mt-4 w-full text-left text-sm">
        <caption className="mb-2 text-left text-slate-400">
          Historial de {ejercicio.nombre}, del día más reciente al más antiguo
        </caption>
        <thead>
          <tr className="text-slate-400">
            <th scope="col" className="py-1">Fecha</th>
            <th scope="col" className="py-1">Mejor serie</th>
            <th scope="col" className="py-1">Volumen</th>
          </tr>
        </thead>
        <tbody>
          {ejercicio.dias.map((d) => (
            <tr key={d.fecha} className="border-t border-slate-700">
              <td className="py-1">{formatearFecha(d.fecha)}</td>
              <td className="py-1">{formatearSerie(d.mejor)}</td>
              <td className="py-1">{formatearVolumen(d.volumen)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export default function Progreso() {
  const [registros] = useState<Registro[]>(cargarRegistros);
  const [elegido, setElegido] = useState<string | null>(null);

  const todos = progresoPorEjercicio(registros);
  const conDias = todos.filter((e) => e.dias.length > 0);
  const totalSinFecha = todos.reduce((n, e) => n + e.sinFecha, 0);
  const detalle = conDias.find((e) => e.clave === elegido) ?? null;

  const notaSinFecha = totalSinFecha > 0 && (
    <p role="note" className="mt-4 text-sm text-amber-300">
      {plural(totalSinFecha, "registro sin fecha queda", "registros sin fecha quedan")} fuera del progreso.
    </p>
  );

  if (conDias.length === 0) {
    return (
      <section className="mt-8 w-full max-w-md">
        <p role="status" className="text-slate-400">
          Todavía no hay series con fecha para ver tu progreso. ¡Cargá la primera en Registro!
        </p>
        {notaSinFecha}
      </section>
    );
  }

  return (
    <section className="mt-8 w-full max-w-md">
      <ul aria-label="Ejercicios" className="flex flex-col gap-2">
        {conDias.map((e) => (
          <li key={e.clave}>
            <button
              type="button"
              aria-pressed={e.clave === elegido}
              onClick={() => setElegido(e.clave)}
              className={`flex w-full items-center justify-between gap-2 rounded px-3 py-2 text-left hover:bg-slate-700 ${
                e.clave === elegido ? "bg-slate-700 ring-2 ring-emerald-500" : "bg-slate-800"
              }`}
            >
              <span>{e.nombre}</span>
              <TextoTendencia tendencia={e.tendencia} />
            </button>
          </li>
        ))}
      </ul>
      {notaSinFecha}
      {detalle ? (
        <Detalle ejercicio={detalle} />
      ) : (
        <p className="mt-6 text-slate-400">Elegí un ejercicio para ver su evolución.</p>
      )}
    </section>
  );
}
