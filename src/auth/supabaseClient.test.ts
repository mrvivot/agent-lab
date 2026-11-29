import { beforeEach, expect, test, vi } from "vitest";
import { crearClienteSupabase, supabase } from "./supabaseClient";

// Se simula el SDK: ningún test crea un cliente real ni sale a la red.
const { createClient } = vi.hoisted(() => ({
  createClient: vi.fn((_url: string, _clave: string): unknown => ({ auth: {} })),
}));
vi.mock("@supabase/supabase-js", () => ({ createClient }));

// Valores ficticios: no corresponden a ningún proyecto.
const URL_FALSA = "https://proyecto-falso.invalid";
const CLAVE_FALSA = "clave-publishable-falsa";

beforeEach(() => createClient.mockClear());

test("crea el cliente con la URL y la clave publishable", () => {
  const cliente = crearClienteSupabase({
    VITE_SUPABASE_URL: URL_FALSA,
    VITE_SUPABASE_PUBLISHABLE_KEY: CLAVE_FALSA,
  });
  expect(cliente).not.toBeNull();
  expect(createClient).toHaveBeenCalledWith(URL_FALSA, CLAVE_FALSA);
});

test.each([
  ["falta la URL", { VITE_SUPABASE_PUBLISHABLE_KEY: CLAVE_FALSA }],
  ["falta la clave", { VITE_SUPABASE_URL: URL_FALSA }],
  ["faltan las dos", {}],
  ["están vacías", { VITE_SUPABASE_URL: " ", VITE_SUPABASE_PUBLISHABLE_KEY: "" }],
])("devuelve null si %s", (_caso, entorno) => {
  expect(crearClienteSupabase(entorno)).toBeNull();
  expect(createClient).not.toHaveBeenCalled();
});

test("devuelve null si el SDK no puede crear el cliente", () => {
  createClient.mockImplementationOnce(() => {
    throw new Error("URL inválida");
  });
  expect(
    crearClienteSupabase({ VITE_SUPABASE_URL: "no-es-url", VITE_SUPABASE_PUBLISHABLE_KEY: CLAVE_FALSA }),
  ).toBeNull();
});

test("en los tests el cliente por defecto es null, aunque haya un .env.local", () => {
  expect(import.meta.env.MODE).toBe("test");
  expect(supabase).toBeNull();
});
