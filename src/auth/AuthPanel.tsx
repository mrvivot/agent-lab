import { FormEvent, KeyboardEvent, ReactNode, Ref, useEffect, useRef, useState } from "react";
import { supabase, type ClienteAuth } from "./supabaseClient";

type Props = {
  /** Cliente de Supabase. Se inyecta en los tests; null = no se muestra ningún control de acceso. */
  cliente?: ClienteAuth | null;
};

type Modo = "login" | "registro";
type Pedido = Modo | "logout";
type CampoId = "email" | "contrasenia" | "confirmar";
type Errores = Partial<Record<CampoId, string>>;

const EMAIL_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LARGO_MINIMO = 8;

export const MENSAJES = {
  emailVacio: "Ingresá tu email.",
  emailInvalido: "Revisá el formato del email (ej.: nombre@dominio.com).",
  contraseniaVacia: "Ingresá tu contraseña.",
  contraseniaCorta: `Usá al menos ${LARGO_MINIMO} caracteres.`,
  noCoinciden: "Las contraseñas no coinciden.",
  ayudaContrasenia: `Mínimo ${LARGO_MINIMO} caracteres.`,
  credenciales: "Email o contraseña incorrectos.",
  yaExiste: "Ya existe una cuenta con ese email.",
  generico: "No se pudo completar la operación. Probá de nuevo.",
  cuentaCreada: "Cuenta creada. Ya podés iniciar sesión.",
} as const;

const MODOS: { id: Modo; etiqueta: string; boton: string; cargando: string }[] = [
  { id: "login", etiqueta: "Iniciar sesión", boton: "Ingresar", cargando: "Ingresando…" },
  { id: "registro", etiqueta: "Crear cuenta", boton: "Crear cuenta", cargando: "Registrando…" },
];

/** Traduce un error de Supabase a un mensaje en castellano, sin detalles técnicos. */
function mensajeDeError(error: unknown): string {
  const e = (error ?? {}) as { code?: string; message?: string };
  if (e.code === "invalid_credentials" || /invalid login credentials/i.test(e.message ?? "")) {
    return MENSAJES.credenciales;
  }
  if (e.code === "user_already_exists" || /already registered/i.test(e.message ?? "")) {
    return MENSAJES.yaExiste;
  }
  return MENSAJES.generico;
}

/** Validación del lado del cliente. Devuelve un error por campo. */
export function validar(modo: Modo, email: string, contrasenia: string, confirmar: string): Errores {
  const errores: Errores = {};
  const e = email.trim();
  if (e === "") errores.email = MENSAJES.emailVacio;
  else if (!EMAIL_VALIDO.test(e)) errores.email = MENSAJES.emailInvalido;
  if (contrasenia === "") errores.contrasenia = MENSAJES.contraseniaVacia;
  else if (contrasenia.length < LARGO_MINIMO) errores.contrasenia = MENSAJES.contraseniaCorta;
  if (modo === "registro" && confirmar !== contrasenia) errores.confirmar = MENSAJES.noCoinciden;
  return errores;
}

// Paleta existente de la app (slate, emerald, sky, red). Contrastes sobre slate-800/900:
// texto slate-100/300/400 y red-400 ≥ 4.5:1; bordes slate-400 e íconos slate-300 ≥ 3:1;
// texto slate-100 sobre emerald-700 ≈ 5:1 (emerald-600 no llega a 4.5:1).
const FOCO = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400";
const BOTON_BASE =
  "inline-flex min-h-11 min-w-11 items-center justify-center rounded px-4 font-semibold " +
  "disabled:cursor-not-allowed disabled:opacity-60 " +
  FOCO;
const BOTON_PRIMARIO = `${BOTON_BASE} bg-emerald-700 text-slate-100 hover:bg-emerald-800`;
const BOTON_SECUNDARIO = `${BOTON_BASE} text-slate-100 ring-1 ring-inset ring-slate-400 hover:bg-slate-800`;
const BOTON_ICONO =
  "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded text-slate-300 " +
  "hover:bg-slate-700 hover:text-slate-100 " +
  FOCO;

/** Base de los íconos: decorativos, el nombre lo da el control. */
function Icono({ children, tamanio = 20 }: { children: ReactNode; tamanio?: number }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 24 24"
      width={tamanio}
      height={tamanio}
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

const IconoCerrar = () => (
  <Icono>
    <path d="M6 6l12 12M18 6L6 18" />
  </Icono>
);

const IconoOjo = () => (
  <Icono>
    <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
    <circle cx="12" cy="12" r="3" />
  </Icono>
);

const IconoOjoTachado = () => (
  <Icono>
    <path d="M10.6 5.1A10.4 10.4 0 0 1 12 5c6.5 0 10 7 10 7a17.6 17.6 0 0 1-2.6 3.5" />
    <path d="M6.6 6.6C3.7 8.4 2 12 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6" />
    <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
    <path d="M3 3l18 18" />
  </Icono>
);

const IconoError = () => (
  <Icono tamanio={16}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 8v5M12 16h.01" />
  </Icono>
);

type CampoProps = {
  id: string;
  etiqueta: string;
  type: "email" | "password" | "text";
  autoComplete: string;
  value: string;
  onChange: (valor: string) => void;
  error?: string;
  ayuda?: string;
  inputRef?: Ref<HTMLInputElement>;
  /** Solo en contraseñas: estado del botón para mostrarla u ocultarla. */
  visible?: { valor: boolean; alternar: () => void };
};

/** Campo con label flotante: se ve dentro del campo vacío y sube al enfocarlo o completarlo. */
function Campo({ id, etiqueta, type, autoComplete, value, onChange, error, ayuda, inputRef, visible }: CampoProps) {
  const idAyuda = ayuda ? `${id}-ayuda` : undefined;
  const idError = error ? `${id}-error` : undefined;
  const describedBy = [idAyuda, idError].filter(Boolean).join(" ") || undefined;
  const flotado = value !== "";
  const tipo = visible ? (visible.valor ? "text" : "password") : type;

  return (
    <div className="flex w-full flex-col gap-1">
      <div className="relative">
        <input
          ref={inputRef}
          id={id}
          type={tipo}
          autoComplete={autoComplete}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={
            "peer block h-14 w-full rounded bg-slate-900 px-3 pb-1 pt-5 text-base text-slate-100 ring-1 ring-inset " +
            (error ? "ring-red-400 " : "ring-slate-400 ") +
            (visible ? "pr-12 " : "") +
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
          }
        />
        <label
          htmlFor={id}
          className={
            "pointer-events-none absolute left-3 text-slate-400 transition-all motion-reduce:transition-none " +
            "peer-focus:top-1.5 peer-focus:translate-y-0 peer-focus:text-xs " +
            "peer-autofill:top-1.5 peer-autofill:translate-y-0 peer-autofill:text-xs " +
            (flotado ? "top-1.5 text-xs" : "top-1/2 -translate-y-1/2 text-base")
          }
        >
          {etiqueta}
        </label>
        {visible && (
          <button
            type="button"
            aria-label="Mostrar contraseña"
            aria-pressed={visible.valor}
            onClick={visible.alternar}
            className={`${BOTON_ICONO} absolute right-1 top-1/2 -translate-y-1/2`}
          >
            {visible.valor ? <IconoOjoTachado /> : <IconoOjo />}
          </button>
        )}
      </div>
      {ayuda && (
        <p id={idAyuda} className="text-sm text-slate-400">
          {ayuda}
        </p>
      )}
      {error && (
        <p id={idError} className="flex items-center gap-1 text-sm text-red-400">
          <IconoError />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}

const SIN_VISIBLES = { contrasenia: false, confirmar: false };

export default function AuthPanel({ cliente = supabase }: Props) {
  const [usuario, setUsuario] = useState<string | null>(null);
  const [abierto, setAbierto] = useState(false);
  const [modo, setModo] = useState<Modo>("login");
  const [email, setEmail] = useState("");
  const [contrasenia, setContrasenia] = useState("");
  const [confirmar, setConfirmar] = useState("");
  const [visibles, setVisibles] = useState(SIN_VISIBLES);
  const [errores, setErrores] = useState<Errores>({});
  const [pendiente, setPendiente] = useState<Pedido | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const botonAbrir = useRef<HTMLButtonElement>(null);
  const botonSesion = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const campos = useRef<Partial<Record<CampoId, HTMLInputElement | null>>>({});
  const pestanias = useRef<Partial<Record<Modo, HTMLButtonElement | null>>>({});
  /** Control que recibe el foco después del próximo render (cuando ya existe en el DOM). */
  const enfocarLuego = useRef<"abrir" | "sesion" | null>(null);

  useEffect(() => {
    if (enfocarLuego.current === "abrir") botonAbrir.current?.focus();
    else if (enfocarLuego.current === "sesion") botonSesion.current?.focus();
    enfocarLuego.current = null;
  });

  // Sesión guardada por Supabase (persiste al recargar) y cambios posteriores.
  useEffect(() => {
    if (!cliente) return;
    let activo = true;
    cliente.auth
      .getSession()
      .then(({ data }) => {
        if (activo) setUsuario(data.session?.user.email ?? null);
      })
      .catch(() => {
        // Sin sesión recuperable: se queda deslogueado.
      });
    const { data } = cliente.auth.onAuthStateChange((_evento, sesion) => {
      if (activo) setUsuario(sesion?.user.email ?? null);
    });
    return () => {
      activo = false;
      data.subscription.unsubscribe();
    };
  }, [cliente]);

  // Con sesión iniciada el panel no tiene sentido: se cierra y las contraseñas vuelven a ocultarse.
  useEffect(() => {
    if (usuario) {
      setAbierto(false);
      setVisibles(SIN_VISIBLES);
    }
  }, [usuario]);

  // Al abrir el panel, el foco va al primer campo.
  useEffect(() => {
    if (abierto) campos.current.email?.focus();
  }, [abierto]);

  const cerrar = () => {
    setAbierto(false);
    setVisibles(SIN_VISIBLES);
    botonAbrir.current?.focus();
  };

  // Escape o clic afuera cierran el panel.
  useEffect(() => {
    if (!abierto) return;
    const onMouseDown = (e: MouseEvent) => {
      const destino = e.target as Node;
      if (panel.current?.contains(destino) || botonAbrir.current?.contains(destino)) return;
      cerrar();
    };
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") cerrar();
    };
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [abierto]);

  if (!cliente) return null;

  const cambiarModo = (nuevo: Modo) => {
    pestanias.current[nuevo]?.focus();
    if (nuevo === modo) return;
    setModo(nuevo);
    setEmail("");
    setContrasenia("");
    setConfirmar("");
    setVisibles(SIN_VISIBLES);
    setErrores({});
    setError(null);
    setAviso(null);
  };

  const onKeyDownPestania = (e: KeyboardEvent<HTMLButtonElement>) => {
    const i = MODOS.findIndex((m) => m.id === modo);
    let destino: number | null = null;
    if (e.key === "ArrowRight") destino = (i + 1) % MODOS.length;
    else if (e.key === "ArrowLeft") destino = (i - 1 + MODOS.length) % MODOS.length;
    else if (e.key === "Home") destino = 0;
    else if (e.key === "End") destino = MODOS.length - 1;
    if (destino === null) return;
    e.preventDefault();
    cambiarModo(MODOS[destino].id);
  };

  /** Cambia el valor de un campo y borra su error. */
  const escribir = (campo: CampoId, setter: (v: string) => void) => (valor: string) => {
    setter(valor);
    if (errores[campo]) setErrores((prev) => ({ ...prev, [campo]: undefined }));
  };

  const alternarVisible = (campo: "contrasenia" | "confirmar") => () =>
    setVisibles((prev) => ({ ...prev, [campo]: !prev[campo] }));

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (pendiente) return;
    setAviso(null);
    setError(null);
    const nuevos = validar(modo, email, contrasenia, confirmar);
    const invalidos = (["email", "contrasenia", "confirmar"] as CampoId[]).filter((c) => nuevos[c]);
    setErrores(nuevos);
    if (invalidos.length > 0) {
      campos.current[invalidos[0]]?.focus();
      return;
    }
    setPendiente(modo);
    try {
      const credenciales = { email: email.trim(), password: contrasenia };
      const { data, error: err } =
        modo === "login"
          ? await cliente.auth.signInWithPassword(credenciales)
          : await cliente.auth.signUp(credenciales);
      if (err) {
        setError(mensajeDeError(err));
        return;
      }
      setContrasenia("");
      setConfirmar("");
      if (data.session) {
        enfocarLuego.current = "sesion";
        setUsuario(data.session.user.email ?? null);
      } else if (modo === "registro") {
        setAviso(MENSAJES.cuentaCreada);
      }
    } catch {
      setError(MENSAJES.generico);
    } finally {
      setPendiente(null);
    }
  };

  const cerrarSesion = async () => {
    if (pendiente) return;
    setError(null);
    setAviso(null);
    setPendiente("logout");
    try {
      const { error: err } = await cliente.auth.signOut();
      if (err) setError(MENSAJES.generico);
      else {
        enfocarLuego.current = "abrir";
        setUsuario(null);
      }
    } catch {
      setError(MENSAJES.generico);
    } finally {
      setPendiente(null);
    }
  };

  if (usuario) {
    return (
      <div className="flex min-w-0 items-center gap-2 text-sm">
        <p className="min-w-0">
          <span className="sr-only sm:not-sr-only">Sesión iniciada como </span>
          <strong title={usuario} className="inline-block max-w-[9rem] truncate align-bottom sm:max-w-[16rem]">
            {usuario}
          </strong>
        </p>
        <button
          ref={botonSesion}
          type="button"
          onClick={() => void cerrarSesion()}
          disabled={pendiente !== null}
          aria-busy={pendiente === "logout"}
          className={BOTON_SECUNDARIO}
        >
          {pendiente === "logout" ? "Cerrando sesión…" : "Cerrar sesión"}
        </button>
        <div
          role="alert"
          className="absolute right-4 top-full mt-1 rounded bg-slate-800 px-3 py-2 text-red-400 empty:hidden"
        >
          {error}
        </div>
      </div>
    );
  }

  const actual = MODOS.find((m) => m.id === modo)!;

  const formulario = (
    <form onSubmit={(e) => void onSubmit(e)} noValidate className="flex flex-col gap-3">
      <Campo
        id={`${modo}-email`}
        etiqueta="Email"
        type="email"
        autoComplete="email"
        value={email}
        onChange={escribir("email", setEmail)}
        error={errores.email}
        inputRef={(el) => {
          campos.current.email = el;
        }}
      />
      <Campo
        id={`${modo}-contrasenia`}
        etiqueta="Contraseña"
        type="password"
        autoComplete={modo === "login" ? "current-password" : "new-password"}
        value={contrasenia}
        onChange={escribir("contrasenia", setContrasenia)}
        error={errores.contrasenia}
        ayuda={modo === "registro" ? MENSAJES.ayudaContrasenia : undefined}
        inputRef={(el) => {
          campos.current.contrasenia = el;
        }}
        visible={{ valor: visibles.contrasenia, alternar: alternarVisible("contrasenia") }}
      />
      {modo === "registro" && (
        <Campo
          id="registro-confirmar"
          etiqueta="Confirmar contraseña"
          type="password"
          autoComplete="new-password"
          value={confirmar}
          onChange={escribir("confirmar", setConfirmar)}
          error={errores.confirmar}
          inputRef={(el) => {
            campos.current.confirmar = el;
          }}
          visible={{ valor: visibles.confirmar, alternar: alternarVisible("confirmar") }}
        />
      )}
      <button
        type="submit"
        disabled={pendiente !== null}
        aria-busy={pendiente === modo}
        className={`${BOTON_PRIMARIO} mt-1 w-full`}
      >
        {pendiente === modo ? actual.cargando : actual.boton}
      </button>
    </form>
  );

  return (
    <div className="sm:relative">
      <button
        ref={botonAbrir}
        type="button"
        aria-expanded={abierto}
        aria-controls="panel-acceso"
        onClick={() => (abierto ? cerrar() : setAbierto(true))}
        className={BOTON_SECUNDARIO}
      >
        Ingresar
      </button>
      {abierto && (
        <div
          ref={panel}
          id="panel-acceso"
          role="dialog"
          aria-label="Acceso"
          className={
            "absolute inset-x-0 top-full z-30 max-h-[calc(100vh-4rem)] overflow-y-auto border-b border-slate-700 " +
            "bg-slate-800 p-4 text-sm shadow-lg " +
            "sm:left-auto sm:right-0 sm:mt-2 sm:w-96 sm:rounded sm:border"
          }
        >
          <div className="flex items-start justify-between gap-2">
            <div role="tablist" aria-label="Modo de acceso" className="flex gap-1">
              {MODOS.map((m) => (
                <button
                  key={m.id}
                  ref={(el) => {
                    pestanias.current[m.id] = el;
                  }}
                  type="button"
                  role="tab"
                  id={`pestania-${m.id}`}
                  aria-selected={modo === m.id}
                  aria-controls={`panel-modo-${m.id}`}
                  tabIndex={modo === m.id ? 0 : -1}
                  onClick={() => cambiarModo(m.id)}
                  onKeyDown={onKeyDownPestania}
                  className={
                    "min-h-11 border-b-2 px-3 font-semibold " +
                    (modo === m.id
                      ? "border-emerald-400 text-slate-100"
                      : "border-transparent text-slate-300 hover:text-slate-100") +
                    " rounded-t " +
                    FOCO
                  }
                >
                  {m.etiqueta}
                </button>
              ))}
            </div>
            <button type="button" aria-label="Cerrar" onClick={cerrar} className={BOTON_ICONO}>
              <IconoCerrar />
            </button>
          </div>
          {MODOS.map((m) => (
            <div
              key={m.id}
              role="tabpanel"
              id={`panel-modo-${m.id}`}
              aria-labelledby={`pestania-${m.id}`}
              hidden={modo !== m.id}
              className="mt-4"
            >
              {modo === m.id && formulario}
            </div>
          ))}
          <div role="alert" className="mt-3 text-red-400 empty:hidden">
            {error}
          </div>
          {aviso && (
            <p role="status" className="mt-3 text-emerald-300">
              {aviso}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
