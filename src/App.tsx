import { KeyboardEvent, useRef, useState } from "react";
import SeriesForm from "./SeriesForm";
import Progreso from "./Progreso";
import AuthPanel from "./auth/AuthPanel";
import type { ClienteAuth } from "./auth/supabaseClient";

const VISTAS = [
  { id: "registro", etiqueta: "Registro" },
  { id: "progreso", etiqueta: "Progreso" },
] as const;

type Vista = (typeof VISTAS)[number]["id"];

type Props = {
  /** Devuelve el momento actual. Se inyecta para que los tests no dependan del día. */
  ahora?: () => Date;
  /** Cliente de Supabase para el panel de acceso. Si no se pasa, se usa el de la app. */
  clienteAuth?: ClienteAuth | null;
};

export default function App({ ahora, clienteAuth }: Props) {
  const [vista, setVista] = useState<Vista>("registro");
  const pestanias = useRef<Record<Vista, HTMLButtonElement | null>>({ registro: null, progreso: null });

  const activar = (v: Vista) => {
    setVista(v);
    pestanias.current[v]?.focus();
  };

  // Patrón de pestañas WAI-ARIA: flechas, Inicio y Fin mueven y activan;
  // Enter y Espacio activan la pestaña que tiene el foco.
  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, propia: Vista) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      activar(propia);
      return;
    }
    const i = VISTAS.findIndex((v) => v.id === vista);
    let destino: number | null = null;
    if (e.key === "ArrowRight") destino = (i + 1) % VISTAS.length;
    else if (e.key === "ArrowLeft") destino = (i - 1 + VISTAS.length) % VISTAS.length;
    else if (e.key === "Home") destino = 0;
    else if (e.key === "End") destino = VISTAS.length - 1;
    if (destino === null) return;
    e.preventDefault();
    activar(VISTAS[destino].id);
  };

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100">
      {/* Barra fija. El acceso es independiente del Gym Tracker: los registros siguen en localStorage.
          El header es el bloque contenedor del panel de acceso en pantallas angostas (ancho completo). */}
      <header className="sticky top-0 z-30 border-b border-slate-700 bg-slate-900">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-2 px-4">
          <span className="min-w-0 truncate whitespace-nowrap text-lg font-bold">Gym Tracker</span>
          <AuthPanel cliente={clienteAuth} />
        </div>
      </header>
      <main className="flex flex-col items-center px-4 py-8">
        <h1 className="text-4xl font-bold">Gym Tracker</h1>
        <p className="mt-2 text-lg text-slate-400">Registrá tus entrenamientos</p>

        <div role="tablist" aria-label="Vistas" className="mt-6 flex gap-2 rounded bg-slate-800 p-1">
          {VISTAS.map((v) => (
            <button
              key={v.id}
              ref={(el) => {
                pestanias.current[v.id] = el;
              }}
              type="button"
              role="tab"
              id={`pestania-${v.id}`}
              aria-selected={vista === v.id}
              aria-controls={`panel-${v.id}`}
              tabIndex={vista === v.id ? 0 : -1}
              onClick={() => setVista(v.id)}
              onKeyDown={(e) => onKeyDown(e, v.id)}
              className={`rounded px-4 py-1 font-semibold ${
                vista === v.id ? "bg-emerald-600" : "text-slate-300 hover:bg-slate-700"
              }`}
            >
              {v.etiqueta}
            </button>
          ))}
        </div>

        {/* Los paneles no llevan clases de display: en Tailwind "flex" le gana al
            atributo hidden y el panel oculto se seguiría viendo. El layout va adentro. */}
        {/* Registro queda montado (oculto) para no perder lo que se está tipeando. */}
        <div
          role="tabpanel"
          id="panel-registro"
          aria-labelledby="pestania-registro"
          hidden={vista !== "registro"}
          className="w-full"
        >
          <div className="flex justify-center">
            <SeriesForm ahora={ahora} />
          </div>
        </div>
        {/* Progreso se monta al abrirlo, así lee lo último guardado. */}
        <div
          role="tabpanel"
          id="panel-progreso"
          aria-labelledby="pestania-progreso"
          hidden={vista !== "progreso"}
          className="w-full"
        >
          <div className="flex justify-center">{vista === "progreso" && <Progreso />}</div>
        </div>
      </main>
    </div>
  );
}
