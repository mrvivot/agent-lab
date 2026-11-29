import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/** Lo mínimo del cliente que usa el panel de acceso. Facilita simularlo en los tests. */
export type ClienteAuth = {
  auth: Pick<
    SupabaseClient["auth"],
    "signUp" | "signInWithPassword" | "signOut" | "getSession" | "onAuthStateChange"
  >;
};

type Entorno = {
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_PUBLISHABLE_KEY?: string;
};

/**
 * Crea el cliente de Supabase con la URL y la clave publishable.
 * Devuelve null si falta alguna de las dos o si no se puede crear,
 * así la app sigue funcionando sin login.
 */
export function crearClienteSupabase(entorno: Entorno): ClienteAuth | null {
  const url = entorno.VITE_SUPABASE_URL?.trim();
  const clave = entorno.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!url || !clave) return null;
  try {
    return createClient(url, clave);
  } catch {
    return null;
  }
}

/** Cliente de la app. Es null cuando el entorno no tiene configurado Supabase. */
export const supabase = crearClienteSupabase(import.meta.env);
