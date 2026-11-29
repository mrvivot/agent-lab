/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** URL del proyecto de Supabase. Si falta, el login queda deshabilitado. */
  readonly VITE_SUPABASE_URL?: string;
  /** Clave publishable de Supabase (nunca la secret ni la service_role). */
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
