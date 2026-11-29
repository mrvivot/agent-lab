import { FormEvent, useEffect, useState } from "react";
import { supabase, type ClienteAuth } from "./supabaseClient";

type Props = {
  /** Cliente de Supabase. Se inyecta en los tests; null = login no disponible. */
  cliente?: ClienteAuth | null;
};

type Pedido = "login" | "registro" | "logout";

const EMAIL_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LARGO_MINIMO = 8;

export const MENSAJES = {
  noDisponible: "Login no disponible en este entorno",
  emailInvalido: "Ingresá un email válido.",
  contraseniaCorta: `La contraseña debe tener al menos ${LARGO_MINIMO} caracteres.`,
  credenciales: "Email o contraseña incorrectos.",
  yaExiste: "Ya existe una cuenta con ese email.",
  generico: "No se pudo completar la operación. Probá de nuevo.",
  cuentaCreada: "Cuenta creada. Ya podés iniciar sesión.",
} as const;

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

const CAMPO =
  "rounded bg-slate-900 px-2 py-1 text-slate-100 ring-1 ring-slate-600 " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400";
const BOTON =
  "rounded px-3 py-1 font-semibold disabled:cursor-not-allowed disabled:opacity-60 " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400";

export default function AuthPanel({ cliente = supabase }: Props) {
  const [email, setEmail] = useState("");
  const [contrasenia, setContrasenia] = useState("");
  const [usuario, setUsuario] = useState<string | null>(null);
  const [pendiente, setPendiente] = useState<Pedido | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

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

  if (!cliente) {
    return (
      <section aria-label="Acceso" className="w-full max-w-xl rounded bg-slate-800 px-4 py-2 text-sm text-slate-300">
        <p>{MENSAJES.noDisponible}</p>
      </section>
    );
  }

  const validar = (): string | null => {
    if (!EMAIL_VALIDO.test(email.trim())) return MENSAJES.emailInvalido;
    if (contrasenia.length < LARGO_MINIMO) return MENSAJES.contraseniaCorta;
    return null;
  };

  const enviar = async (tipo: "login" | "registro") => {
    if (pendiente) return;
    setAviso(null);
    const invalido = validar();
    if (invalido) {
      setError(invalido);
      return;
    }
    setError(null);
    setPendiente(tipo);
    try {
      const credenciales = { email: email.trim(), password: contrasenia };
      const { data, error: err } =
        tipo === "login"
          ? await cliente.auth.signInWithPassword(credenciales)
          : await cliente.auth.signUp(credenciales);
      if (err) {
        setError(mensajeDeError(err));
        return;
      }
      setContrasenia("");
      if (data.session) setUsuario(data.session.user.email ?? null);
      else if (tipo === "registro") setAviso(MENSAJES.cuentaCreada);
    } catch {
      setError(MENSAJES.generico);
    } finally {
      setPendiente(null);
    }
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void enviar("login");
  };

  const cerrarSesion = async () => {
    if (pendiente) return;
    setError(null);
    setAviso(null);
    setPendiente("logout");
    try {
      const { error: err } = await cliente.auth.signOut();
      if (err) setError(MENSAJES.generico);
      else setUsuario(null);
    } catch {
      setError(MENSAJES.generico);
    } finally {
      setPendiente(null);
    }
  };

  return (
    <section aria-label="Acceso" className="w-full max-w-xl rounded bg-slate-800 px-4 py-3 text-sm">
      {usuario ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p>
            Sesión iniciada como <strong>{usuario}</strong>
          </p>
          <button
            type="button"
            onClick={() => void cerrarSesion()}
            disabled={pendiente !== null}
            aria-busy={pendiente === "logout"}
            className={`${BOTON} bg-slate-600 hover:bg-slate-500`}
          >
            {pendiente === "logout" ? "Cerrando sesión…" : "Cerrar sesión"}
          </button>
        </div>
      ) : (
        <form onSubmit={onSubmit} noValidate className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1">
            <span>Email</span>
            <input
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-invalid={error === MENSAJES.emailInvalido}
              className={CAMPO}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span>Contraseña</span>
            <input
              type="password"
              autoComplete="current-password"
              value={contrasenia}
              onChange={(e) => setContrasenia(e.target.value)}
              aria-invalid={error === MENSAJES.contraseniaCorta}
              className={CAMPO}
            />
          </label>
          <button
            type="submit"
            disabled={pendiente !== null}
            aria-busy={pendiente === "login"}
            className={`${BOTON} bg-emerald-600 hover:bg-emerald-500`}
          >
            {pendiente === "login" ? "Ingresando…" : "Iniciar sesión"}
          </button>
          <button
            type="button"
            onClick={() => void enviar("registro")}
            disabled={pendiente !== null}
            aria-busy={pendiente === "registro"}
            className={`${BOTON} bg-slate-600 hover:bg-slate-500`}
          >
            {pendiente === "registro" ? "Registrando…" : "Registrarse"}
          </button>
        </form>
      )}
      <div role="alert" className="mt-2 text-red-300 empty:hidden">
        {error}
      </div>
      {aviso && (
        <p role="status" className="mt-2 text-emerald-300">
          {aviso}
        </p>
      )}
    </section>
  );
}
