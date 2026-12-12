import { FormEvent, KeyboardEvent, ReactNode, Ref, useCallback, useEffect, useRef, useState } from "react";
import { supabase, type ClienteAuth } from "./supabaseClient";

type Props = {
  /** Cliente de Supabase. Se inyecta en los tests; null = no se muestra ningún control de acceso. */
  cliente?: ClienteAuth | null;
};

type Modo = "login" | "registro";
type Pedido = Modo | "logout";
type CampoId = "email" | "contrasenia" | "confirmar";
type Errores = Partial<Record<CampoId, string>>;
type Aviso = { id: number; tipo: "error" | "exito"; texto: string };
/** Controles que pueden recibir el foco después de un render. */
type DestinoFoco = "abrir" | "avatar" | "enviar" | "cerrarSesion" | "cancelar" | "confirmar";

const EMAIL_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LARGO_MINIMO = 8;
/** Tiempo que queda visible el snackbar de éxito (sin el mouse ni el foco encima). */
export const DURACION_EXITO_MS = 4000;

export const MENSAJES = {
  emailVacio: "Ingresá tu email.",
  emailInvalido: "Revisá el formato del email (ej.: nombre@dominio.com).",
  contraseniaVacia: "Ingresá tu contraseña.",
  contraseniaCorta: `Usá al menos ${LARGO_MINIMO} caracteres.`,
  noCoinciden: "Las contraseñas no coinciden.",
  ayudaContrasenia: `Mínimo ${LARGO_MINIMO} caracteres.`,
  // Errores del servidor (snackbar). Nunca se muestra el mensaje crudo.
  credenciales: "Email o contraseña incorrectos.",
  yaExiste: "Ya hay una cuenta con ese email. Probá iniciar sesión.",
  contraseniaDebil: "Esa contraseña es fácil de adivinar. Probá con otra.",
  demasiadosIntentos: "Demasiados intentos. Esperá unos minutos y volvé a probar.",
  sinConexion: "No pudimos conectarnos. Revisá tu conexión y probá de nuevo.",
  logoutFallido: "No pudimos cerrar la sesión. Probá de nuevo.",
  // Éxito.
  cuentaCreada: "Cuenta creada. Ya iniciaste sesión.",
  cuentaCreadaSinSesion: "Cuenta creada. Ya podés iniciar sesión.",
} as const;

const MODOS: { id: Modo; etiqueta: string; boton: string; cargando: string }[] = [
  { id: "login", etiqueta: "Iniciar sesión", boton: "Ingresar", cargando: "Ingresando…" },
  { id: "registro", etiqueta: "Crear cuenta", boton: "Crear cuenta", cargando: "Creando cuenta…" },
];

/**
 * Traduce un error de Supabase a un mensaje en castellano.
 * Decide solo por error.code o status, nunca por el texto del mensaje.
 */
export function mensajeDeError(error: unknown): string {
  const { code, status } = (typeof error === "object" && error !== null ? error : {}) as {
    code?: unknown;
    status?: unknown;
  };
  switch (code) {
    case "invalid_credentials":
      return MENSAJES.credenciales;
    case "user_already_exists":
    case "email_exists":
      return MENSAJES.yaExiste;
    case "weak_password":
      return MENSAJES.contraseniaDebil;
    case "over_request_rate_limit":
      return MENSAJES.demasiadosIntentos;
  }
  if (status === 429) return MENSAJES.demasiadosIntentos;
  return MENSAJES.sinConexion;
}

/** Validación del lado del cliente. Devuelve un error por campo. El largo mínimo se exige solo al crear cuenta. */
export function validar(modo: Modo, email: string, contrasenia: string, confirmar: string): Errores {
  const errores: Errores = {};
  const e = email.trim();
  if (e === "") errores.email = MENSAJES.emailVacio;
  else if (!EMAIL_VALIDO.test(e)) errores.email = MENSAJES.emailInvalido;
  if (contrasenia === "") errores.contrasenia = MENSAJES.contraseniaVacia;
  else if (modo === "registro" && contrasenia.length < LARGO_MINIMO) errores.contrasenia = MENSAJES.contraseniaCorta;
  if (modo === "registro" && confirmar !== contrasenia) errores.confirmar = MENSAJES.noCoinciden;
  return errores;
}

// Paleta existente de la app (slate, emerald, sky, red). Contrastes sobre slate-800/900:
// texto slate-100/300/400 y red-400 ≥ 4.5:1; bordes slate-400 e íconos slate-300 ≥ 3:1.
// Excepción decidida: el botón principal y el avatar usan emerald-700 (hover emerald-800),
// porque texto slate-100 sobre emerald-700 da 5,01:1 (emerald-600 no llega a 4.5:1).
const FOCO = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400";
const BOTON_BASE =
  "inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded px-4 font-semibold " +
  "disabled:cursor-not-allowed disabled:opacity-60 " +
  FOCO;
const BOTON_PRIMARIO = `${BOTON_BASE} bg-emerald-700 text-slate-100 enabled:hover:bg-emerald-800`;
const BOTON_SECUNDARIO = `${BOTON_BASE} text-slate-100 ring-1 ring-inset ring-slate-400 enabled:hover:bg-slate-700`;
const BOTON_ICONO =
  "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded text-slate-300 " +
  "enabled:hover:bg-slate-700 enabled:hover:text-slate-100 disabled:cursor-not-allowed disabled:opacity-60 " +
  FOCO;
const SUPERFICIE = "border-y border-slate-700 bg-slate-800 p-4 text-sm shadow-lg sm:rounded sm:border";
/**
 * Regiones del snackbar. En pantallas angostas ocupan todo el ancho debajo de la barra:
 * fondo opaco para que no se vea el contenido de atrás alrededor de la tarjeta.
 * flow-root evita que el margen de la tarjeta se escape del fondo. Vacías no ocupan lugar.
 */
const REGION_AVISO = "flow-root bg-slate-900 sm:bg-transparent";

/** Controles que reciben el foco con un clic (además de los labels, que lo pasan a su campo). */
const INTERACTIVOS =
  'a[href], button, input, select, textarea, summary, [tabindex]:not([tabindex="-1"]), ' +
  '[contenteditable="true"], [contenteditable=""]';

/**
 * Busca, en el camino del evento, el control interactivo tocado (o el campo de un label).
 * Devuelve null si el clic fue en una zona no interactiva o si el control ya no está.
 */
function controlTocado(camino: EventTarget[]): HTMLElement | null {
  for (const nodo of camino) {
    if (!(nodo instanceof HTMLElement)) continue;
    const control = nodo instanceof HTMLLabelElement ? nodo.control : nodo.matches(INTERACTIVOS) ? nodo : null;
    if (!control) continue;
    return control.isConnected && !control.matches(":disabled") ? control : null;
  }
  return null;
}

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

const IconoError = ({ tamanio = 16 }: { tamanio?: number }) => (
  <Icono tamanio={tamanio}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 8v5M12 16h.01" />
  </Icono>
);

const IconoExito = () => (
  <Icono>
    <circle cx="12" cy="12" r="9" />
    <path d="M8 12.5l2.5 2.5L16 9.5" />
  </Icono>
);

const IconoSalir = () => (
  <Icono>
    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
    <path d="M16 17l5-5-5-5M21 12H9" />
  </Icono>
);

const Spinner = () => (
  <svg
    aria-hidden="true"
    focusable="false"
    viewBox="0 0 24 24"
    width={18}
    height={18}
    fill="none"
    className="animate-spin motion-reduce:animate-none"
  >
    <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth={3} className="opacity-25" />
    <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth={3} strokeLinecap="round" />
  </svg>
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
  disabled?: boolean;
  inputRef?: Ref<HTMLInputElement>;
  /** Solo en contraseñas: estado del botón para mostrarla u ocultarla. */
  visible?: { valor: boolean; alternar: () => void };
};

/**
 * Campo con label flotante: se ve dentro del campo vacío y sube al enfocarlo o completarlo.
 * El foco se sigue con estado (no solo con :focus de CSS) para que el label suba siempre,
 * también con el campo vacío y con error.
 */
function Campo(props: CampoProps) {
  const { id, etiqueta, type, autoComplete, value, onChange, error, ayuda, disabled, inputRef, visible } = props;
  const [enfocado, setEnfocado] = useState(false);
  const idAyuda = ayuda ? `${id}-ayuda` : undefined;
  const idError = error ? `${id}-error` : undefined;
  const describedBy = [idAyuda, idError].filter(Boolean).join(" ") || undefined;
  const flotado = enfocado || value !== "";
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
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => setEnfocado(true)}
          onBlur={() => setEnfocado(false)}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={
            "peer block h-14 w-full rounded bg-slate-900 px-3 pb-1 pt-5 text-base text-slate-100 ring-1 ring-inset " +
            "disabled:cursor-not-allowed disabled:opacity-60 " +
            (error ? "ring-red-400 " : "ring-slate-400 ") +
            (visible ? "pr-12 " : "") +
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
          }
        />
        <label
          htmlFor={id}
          className={
            "pointer-events-none absolute left-3 text-slate-400 transition-all motion-reduce:transition-none " +
            "peer-autofill:top-1.5 peer-autofill:translate-y-0 peer-autofill:text-xs " +
            (flotado ? "top-1.5 translate-y-0 text-xs" : "top-1/2 -translate-y-1/2 text-base")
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
            disabled={disabled}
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

type TarjetaProps = {
  aviso: Aviso;
  /** Cierre con el botón (mueve el foco a un lugar útil). */
  onCerrar: () => void;
  /** Cierre automático del aviso de éxito. Tiene que ser estable entre renders. */
  onExpirar: () => void;
};

/** Contenido visible del snackbar. El de éxito se cierra solo, salvo con el mouse o el foco encima. */
function Tarjeta({ aviso, onCerrar, onExpirar }: TarjetaProps) {
  const [mouse, setMouse] = useState(false);
  const [foco, setFoco] = useState(false);
  const exito = aviso.tipo === "exito";

  useEffect(() => {
    if (!exito || mouse || foco) return;
    const temporizador = setTimeout(onExpirar, DURACION_EXITO_MS);
    return () => clearTimeout(temporizador);
  }, [exito, mouse, foco, onExpirar]);

  return (
    <div
      onMouseEnter={() => setMouse(true)}
      onMouseLeave={() => setMouse(false)}
      onFocus={() => setFoco(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFoco(false);
      }}
      className={
        "mx-4 my-2 flex items-center gap-2 rounded border bg-slate-800 py-1 pl-3 pr-1 text-sm text-slate-100 shadow-lg sm:mx-0 sm:mb-0 " +
        (exito ? "border-emerald-400" : "border-red-400")
      }
    >
      <span className={exito ? "text-emerald-300" : "text-red-400"}>
        {exito ? <IconoExito /> : <IconoError tamanio={20} />}
      </span>
      <p className="min-w-0 flex-1 py-2">{aviso.texto}</p>
      <button type="button" aria-label="Cerrar aviso" onClick={onCerrar} className={BOTON_ICONO}>
        <IconoCerrar />
      </button>
    </div>
  );
}

const SIN_VISIBLES = { contrasenia: false, confirmar: false };

export default function AuthPanel({ cliente = supabase }: Props) {
  const [usuario, setUsuario] = useState<string | null>(null);
  const [abierto, setAbierto] = useState(false);
  const [menuAbierto, setMenuAbierto] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const [modo, setModo] = useState<Modo>("login");
  const [email, setEmail] = useState("");
  const [contrasenia, setContrasenia] = useState("");
  const [confirmar, setConfirmar] = useState("");
  const [visibles, setVisibles] = useState(SIN_VISIBLES);
  const [errores, setErrores] = useState<Errores>({});
  const [pendiente, setPendiente] = useState<Pedido | null>(null);
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const [foco, setFoco] = useState<{ destino: DestinoFoco } | null>(null);

  /** Evita el doble envío aunque lleguen dos eventos antes del próximo render. */
  const enviando = useRef(false);
  /** Usuario actual, para comparar sin esperar al render (los eventos de auth pueden repetirse). */
  const usuarioActual = useRef<string | null>(null);
  const ultimoAviso = useRef(0);
  /** Contenedor del snackbar, el panel y el desplegable: un clic adentro no es "afuera". */
  const capa = useRef<HTMLDivElement>(null);
  const controles = useRef<Partial<Record<DestinoFoco, HTMLButtonElement | null>>>({});
  const campos = useRef<Partial<Record<CampoId, HTMLInputElement | null>>>({});
  const pestanias = useRef<Partial<Record<Modo, HTMLButtonElement | null>>>({});

  const registrar = (destino: DestinoFoco) => (el: HTMLButtonElement | null) => {
    controles.current[destino] = el;
  };
  /** Pide el foco para un control que puede no existir todavía o estar deshabilitado por la carga. */
  const pedirFoco = (destino: DestinoFoco) => setFoco({ destino });

  useEffect(() => {
    if (!foco || pendiente) return;
    controles.current[foco.destino]?.focus();
    setFoco(null);
  }, [foco, pendiente]);

  const cerrarAviso = useCallback(() => setAviso(null), []);
  const mostrarAviso = (tipo: Aviso["tipo"], texto: string) => {
    ultimoAviso.current += 1;
    setAviso({ id: ultimoAviso.current, tipo, texto });
  };

  /**
   * Al entrar o salir de la sesión se resetea todo: panel y desplegable cerrados,
   * email, contraseñas y errores vacíos, y la pestaña vuelve a "Iniciar sesión".
   */
  const resetear = () => {
    setAbierto(false);
    setMenuAbierto(false);
    setConfirmando(false);
    setModo("login");
    setEmail("");
    setContrasenia("");
    setConfirmar("");
    setVisibles(SIN_VISIBLES);
    setErrores({});
  };

  /**
   * Cambia el usuario. Resetea el formulario solo al entrar o salir de la sesión
   * (limpiar = true): no al montar ni al recuperar una sesión guardada, así no se borra
   * lo que se estaba tipeando. Si el usuario no cambia, no hace nada.
   */
  const cambiarUsuario = (nuevo: string | null, limpiar: boolean) => {
    if (nuevo === usuarioActual.current) return;
    usuarioActual.current = nuevo;
    setUsuario(nuevo);
    if (limpiar) resetear();
  };

  // Sesión guardada por Supabase (persiste al recargar) y cambios posteriores.
  useEffect(() => {
    if (!cliente) return;
    let activo = true;
    cliente.auth
      .getSession()
      .then(({ data }) => {
        if (activo) cambiarUsuario(data.session?.user.email ?? null, false);
      })
      .catch(() => {
        // Sin sesión recuperable: se queda deslogueado.
      });
    const { data } = cliente.auth.onAuthStateChange((evento, sesion) => {
      // INITIAL_SESSION trae la sesión guardada: no es entrar ni salir.
      if (activo) cambiarUsuario(sesion?.user.email ?? null, evento !== "INITIAL_SESSION");
    });
    return () => {
      activo = false;
      data.subscription.unsubscribe();
    };
    // cambiarUsuario solo usa setters y refs: no hace falta resuscribir por ella.
  }, [cliente]);

  // Al abrir el panel, el foco va al primer campo.
  useEffect(() => {
    if (abierto) campos.current.email?.focus();
  }, [abierto]);

  /**
   * Cierra el panel: vacía las contraseñas y los errores, conserva el email y la pestaña.
   * El foco vuelve a "Ingresar", salvo que se indique otro destino (el control tocado afuera).
   */
  const cerrarPanel = (destino?: HTMLElement | null) => {
    setAbierto(false);
    setContrasenia("");
    setConfirmar("");
    setVisibles(SIN_VISIBLES);
    setErrores({});
    (destino ?? controles.current.abrir)?.focus();
  };

  const cerrarMenu = () => {
    setMenuAbierto(false);
    setConfirmando(false);
    controles.current.avatar?.focus();
  };

  // Escape o clic afuera cierran el panel o el desplegable, salvo durante un envío.
  // El clic afuera se escucha en "click" (no en "mousedown"): el navegador mueve el foco
  // como acción por defecto del mousedown, y si se lo asignara ahí se lo volvería a sacar.
  const panelVisible = abierto && !usuario;
  useEffect(() => {
    if ((!panelVisible && !menuAbierto) || pendiente) return;
    const disparador = panelVisible ? controles.current.abrir : controles.current.avatar;
    const onClick = (e: MouseEvent) => {
      // composedPath se calcula al despachar el evento: sigue sirviendo si React ya
      // desmontó el elemento tocado (por ejemplo, el ícono del botón de mostrar contraseña).
      const camino = e.composedPath();
      if ((capa.current && camino.includes(capa.current)) || (disparador && camino.includes(disparador))) return;
      // Si se tocó un control del tracker (botón, link, campo), el foco queda en ese control;
      // si se tocó una zona no interactiva, vuelve a "Ingresar".
      if (panelVisible) cerrarPanel(controlTocado(camino));
      else cerrarMenu();
    };
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (panelVisible) cerrarPanel();
      else cerrarMenu();
    };
    document.addEventListener("click", onClick);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("click", onClick);
      document.removeEventListener("keydown", onKeyDown);
    };
    // cerrarPanel y cerrarMenu solo usan setters y refs: no hace falta resuscribir por ellas.
  }, [panelVisible, menuAbierto, pendiente]);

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
    if (enviando.current) return;
    const nuevos = validar(modo, email, contrasenia, confirmar);
    const invalidos = (["email", "contrasenia", "confirmar"] as CampoId[]).filter((c) => nuevos[c]);
    setErrores(nuevos);
    if (invalidos.length > 0) {
      campos.current[invalidos[0]]?.focus();
      return;
    }
    const pedido = modo;
    enviando.current = true;
    setAviso(null);
    setPendiente(pedido);
    try {
      const credenciales = { email: email.trim(), password: contrasenia };
      const { data, error } =
        pedido === "login"
          ? await cliente.auth.signInWithPassword(credenciales)
          : await cliente.auth.signUp(credenciales);
      if (error) {
        mostrarAviso("error", mensajeDeError(error));
        pedirFoco("enviar");
      } else if (data.session) {
        // Puede que SIGNED_IN ya haya actualizado el usuario: el resultado es el mismo.
        cambiarUsuario(data.session.user.email ?? null, true);
        if (pedido === "registro") mostrarAviso("exito", MENSAJES.cuentaCreada);
        pedirFoco("avatar");
      } else if (pedido === "registro") {
        setContrasenia("");
        setConfirmar("");
        mostrarAviso("exito", MENSAJES.cuentaCreadaSinSesion);
      } else {
        // Login sin error y sin sesión: respuesta inesperada, error genérico (D15).
        mostrarAviso("error", MENSAJES.sinConexion);
        pedirFoco("enviar");
      }
    } catch {
      mostrarAviso("error", MENSAJES.sinConexion);
      pedirFoco("enviar");
    } finally {
      enviando.current = false;
      setPendiente(null);
    }
  };

  const confirmarCierre = async () => {
    if (enviando.current) return;
    enviando.current = true;
    setAviso(null);
    setPendiente("logout");
    try {
      const { error } = await cliente.auth.signOut();
      if (error) {
        mostrarAviso("error", MENSAJES.logoutFallido);
        pedirFoco("confirmar");
      } else {
        cambiarUsuario(null, true);
        pedirFoco("abrir");
      }
    } catch {
      mostrarAviso("error", MENSAJES.logoutFallido);
      pedirFoco("confirmar");
    } finally {
      enviando.current = false;
      setPendiente(null);
    }
  };

  /** Al cerrar el snackbar con su botón, el foco va al control principal visible. */
  const cerrarAvisoConBoton = () => {
    setAviso(null);
    if (usuario) pedirFoco(menuAbierto ? (confirmando ? "cancelar" : "cerrarSesion") : "avatar");
    else pedirFoco(abierto ? "enviar" : "abrir");
  };

  const cargando = pendiente !== null;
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
        disabled={cargando}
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
        disabled={cargando}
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
          disabled={cargando}
          inputRef={(el) => {
            campos.current.confirmar = el;
          }}
          visible={{ valor: visibles.confirmar, alternar: alternarVisible("confirmar") }}
        />
      )}
      <button
        ref={registrar("enviar")}
        type="submit"
        disabled={cargando}
        aria-busy={pendiente === modo}
        className={`${BOTON_PRIMARIO} mt-1 w-full`}
      >
        {pendiente === modo && <Spinner />}
        {pendiente === modo ? actual.cargando : actual.boton}
      </button>
    </form>
  );

  const panel = (
    <div
      id="panel-acceso"
      role="region"
      aria-label="Acceso"
      className={`${SUPERFICIE} border-t-0 sm:mt-2`}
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
              disabled={cargando}
              onClick={() => cambiarModo(m.id)}
              onKeyDown={onKeyDownPestania}
              className={
                "min-h-11 rounded-t border-b-2 px-3 font-semibold disabled:cursor-not-allowed disabled:opacity-60 " +
                (modo === m.id
                  ? "border-emerald-400 text-slate-100"
                  : "border-transparent text-slate-300 enabled:hover:text-slate-100") +
                " " +
                FOCO
              }
            >
              {m.etiqueta}
            </button>
          ))}
        </div>
        <button type="button" aria-label="Cerrar" onClick={() => cerrarPanel()} disabled={cargando} className={BOTON_ICONO}>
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
    </div>
  );

  const menu = usuario && (
    <div id="menu-cuenta" className={`${SUPERFICIE} border-t-0 sm:mt-2`}>
      <p className="text-slate-400">Sesión iniciada como</p>
      <p title={usuario} className="truncate font-semibold text-slate-100">
        {usuario}
      </p>
      {confirmando ? (
        <div className="mt-3 border-t border-slate-700 pt-3">
          <p className="font-semibold text-slate-100">¿Cerrar sesión?</p>
          <div className="mt-3 flex justify-end gap-2">
            <button
              ref={registrar("cancelar")}
              type="button"
              disabled={cargando}
              onClick={() => {
                setConfirmando(false);
                pedirFoco("cerrarSesion");
              }}
              className={BOTON_SECUNDARIO}
            >
              Cancelar
            </button>
            <button
              ref={registrar("confirmar")}
              type="button"
              disabled={cargando}
              aria-busy={pendiente === "logout"}
              onClick={() => void confirmarCierre()}
              className={BOTON_PRIMARIO}
            >
              {pendiente === "logout" ? <Spinner /> : <IconoSalir />}
              {pendiente === "logout" ? "Cerrando sesión…" : "Cerrar sesión"}
            </button>
          </div>
        </div>
      ) : (
        <button
          ref={registrar("cerrarSesion")}
          type="button"
          onClick={() => {
            setConfirmando(true);
            pedirFoco("cancelar");
          }}
          className={`${BOTON_SECUNDARIO} mt-3 w-full`}
        >
          <IconoSalir />
          Cerrar sesión
        </button>
      )}
    </div>
  );

  return (
    <div className="flex shrink-0 items-center sm:relative">
      {usuario ? (
        <button
          ref={registrar("avatar")}
          type="button"
          aria-label={`Cuenta de ${usuario}`}
          aria-expanded={menuAbierto}
          aria-controls="menu-cuenta"
          onClick={() => {
            if (enviando.current) return;
            if (menuAbierto) cerrarMenu();
            else setMenuAbierto(true);
          }}
          className={
            "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-emerald-700 " +
            "text-lg font-semibold text-slate-100 hover:bg-emerald-800 " +
            FOCO
          }
        >
          <span aria-hidden="true">{usuario.trim().charAt(0).toUpperCase()}</span>
        </button>
      ) : (
        <button
          ref={registrar("abrir")}
          type="button"
          aria-expanded={abierto}
          aria-controls="panel-acceso"
          onClick={() => {
            if (enviando.current) return;
            if (abierto) cerrarPanel();
            else setAbierto(true);
          }}
          className={`${BOTON_SECUNDARIO} whitespace-nowrap`}
        >
          Ingresar
        </button>
      )}
      {/* Debajo de la barra: primero el snackbar y después el panel o el desplegable,
          apilados, así en pantallas angostas el snackbar queda arriba sin tapar los botones.
          Las regiones vivas existen siempre, antes de recibir el texto. */}
      <div
        ref={capa}
        className={
          "absolute inset-x-0 top-full z-40 max-h-[calc(100dvh-4rem)] overflow-y-auto " +
          "sm:left-auto sm:right-0 sm:w-96"
        }
      >
        <div role="alert" className={REGION_AVISO}>
          {aviso?.tipo === "error" && (
            <Tarjeta key={aviso.id} aviso={aviso} onCerrar={cerrarAvisoConBoton} onExpirar={cerrarAviso} />
          )}
        </div>
        <div role="status" className={REGION_AVISO}>
          {aviso?.tipo === "exito" && (
            <Tarjeta key={aviso.id} aviso={aviso} onCerrar={cerrarAvisoConBoton} onExpirar={cerrarAviso} />
          )}
        </div>
        {!usuario && abierto && panel}
        {menuAbierto && menu}
      </div>
    </div>
  );
}
