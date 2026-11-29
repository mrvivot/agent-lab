// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import AuthPanel, { MENSAJES } from "./AuthPanel";
import App from "../App";
import type { ClienteAuth } from "./supabaseClient";

// Cliente de Supabase simulado: sin red y sin claves reales.
type Oyente = (evento: string, sesion: { user: { email: string } } | null) => void;

function crearMock(sesionInicial: { user: { email: string } } | null = null) {
  let oyente: Oyente = () => {};
  const unsubscribe = vi.fn();
  const auth = {
    getSession: vi.fn().mockResolvedValue({ data: { session: sesionInicial }, error: null }),
    onAuthStateChange: vi.fn((cb: Oyente) => {
      oyente = cb;
      return { data: { subscription: { unsubscribe } } };
    }),
    signInWithPassword: vi.fn(),
    signUp: vi.fn(),
    signOut: vi.fn().mockResolvedValue({ error: null }),
  };
  return {
    auth,
    unsubscribe,
    emitir: (evento: string, sesion: { user: { email: string } } | null) => act(() => oyente(evento, sesion)),
    cliente: { auth } as unknown as ClienteAuth,
  };
}

const sesionDe = (email: string) => ({ user: { email } });

/** Promesa que se resuelve a mano, para ver el estado "cargando". */
function diferida<T>() {
  let resolver!: (v: T) => void;
  const promesa = new Promise<T>((r) => (resolver = r));
  return { promesa, resolver };
}

function completar(email: string, contrasenia: string) {
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: email } });
  fireEvent.change(screen.getByLabelText("Contraseña"), { target: { value: contrasenia } });
}

const boton = (nombre: string | RegExp) => screen.getByRole("button", { name: nombre });
const alerta = () => screen.getByRole("alert");

beforeEach(() => localStorage.clear());
afterEach(cleanup);

test("sin variables de entorno muestra que el login no está disponible", () => {
  render(<AuthPanel cliente={null} />);
  expect(screen.getByText(MENSAJES.noDisponible)).not.toBeNull();
  expect(screen.queryByLabelText("Email")).toBeNull();
});

test("sin variables de entorno el Gym Tracker sigue funcionando", () => {
  render(<App clienteAuth={null} ahora={() => new Date(2026, 10, 28, 22, 15)} />);
  expect(screen.getByText(MENSAJES.noDisponible)).not.toBeNull();
  fireEvent.change(screen.getByLabelText("Ejercicio"), { target: { value: "Sentadilla" } });
  fireEvent.change(screen.getByLabelText("Series"), { target: { value: "3" } });
  fireEvent.change(screen.getByLabelText("Repeticiones"), { target: { value: "10" } });
  fireEvent.change(screen.getByLabelText("Peso (kg)"), { target: { value: "50" } });
  fireEvent.click(boton("Agregar"));
  expect(screen.getByRole("list", { name: "Registros" }).textContent).toContain("Sentadilla");
});

test("todos los campos tienen label", () => {
  const { cliente } = crearMock();
  render(<AuthPanel cliente={cliente} />);
  expect(screen.getByLabelText("Email").getAttribute("type")).toBe("email");
  expect(screen.getByLabelText("Contraseña").getAttribute("type")).toBe("password");
});

test("inicia sesión y muestra el email del usuario", async () => {
  const mock = crearMock();
  mock.auth.signInWithPassword.mockResolvedValue({
    data: { session: sesionDe("ana@ejemplo.com"), user: { email: "ana@ejemplo.com" } },
    error: null,
  });
  render(<AuthPanel cliente={mock.cliente} />);
  completar(" ana@ejemplo.com ", "secreta123");
  fireEvent.click(boton("Iniciar sesión"));

  expect(await screen.findByText("ana@ejemplo.com")).not.toBeNull();
  expect(screen.getByText(/Sesión iniciada como/).textContent).toBe("Sesión iniciada como ana@ejemplo.com");
  expect(mock.auth.signInWithPassword).toHaveBeenCalledWith({
    email: "ana@ejemplo.com",
    password: "secreta123",
  });
});

test("se registra con email y contraseña", async () => {
  const mock = crearMock();
  mock.auth.signUp.mockResolvedValue({
    data: { session: sesionDe("beto@ejemplo.com"), user: { email: "beto@ejemplo.com" } },
    error: null,
  });
  render(<AuthPanel cliente={mock.cliente} />);
  completar("beto@ejemplo.com", "otraclave1");
  fireEvent.click(boton("Registrarse"));

  expect(await screen.findByText("beto@ejemplo.com")).not.toBeNull();
  expect(mock.auth.signUp).toHaveBeenCalledWith({ email: "beto@ejemplo.com", password: "otraclave1" });
  expect(mock.auth.signInWithPassword).not.toHaveBeenCalled();
});

test("registro sin sesión inmediata avisa que la cuenta se creó", async () => {
  const mock = crearMock();
  mock.auth.signUp.mockResolvedValue({ data: { session: null, user: { email: "c@ejemplo.com" } }, error: null });
  render(<AuthPanel cliente={mock.cliente} />);
  completar("c@ejemplo.com", "otraclave1");
  fireEvent.click(boton("Registrarse"));
  expect(await screen.findByText(MENSAJES.cuentaCreada)).not.toBeNull();
  expect(screen.queryByText(/Sesión iniciada como/)).toBeNull();
});

test("registro con email existente muestra un error en castellano", async () => {
  const mock = crearMock();
  mock.auth.signUp.mockResolvedValue({
    data: { session: null, user: null },
    error: { code: "user_already_exists", message: "User already registered" },
  });
  render(<AuthPanel cliente={mock.cliente} />);
  completar("c@ejemplo.com", "otraclave1");
  fireEvent.click(boton("Registrarse"));
  await waitFor(() => expect(alerta().textContent).toBe(MENSAJES.yaExiste));
});

test("cierra sesión y vuelve al formulario", async () => {
  const mock = crearMock(sesionDe("ana@ejemplo.com"));
  render(<AuthPanel cliente={mock.cliente} />);
  expect(await screen.findByText("ana@ejemplo.com")).not.toBeNull();

  fireEvent.click(boton("Cerrar sesión"));
  expect(await screen.findByLabelText("Email")).not.toBeNull();
  expect(mock.auth.signOut).toHaveBeenCalledTimes(1);
  expect(screen.queryByText(/Sesión iniciada como/)).toBeNull();
});

test("credenciales incorrectas muestran un error sin detalles técnicos", async () => {
  const mock = crearMock();
  mock.auth.signInWithPassword.mockResolvedValue({
    data: { session: null, user: null },
    error: { code: "invalid_credentials", message: "Invalid login credentials", status: 400 },
  });
  render(<AuthPanel cliente={mock.cliente} />);
  completar("ana@ejemplo.com", "equivocada");
  fireEvent.click(boton("Iniciar sesión"));

  await waitFor(() => expect(alerta().textContent).toBe(MENSAJES.credenciales));
  expect(alerta().textContent).not.toMatch(/invalid|400/i);
  expect(screen.queryByText(/Sesión iniciada como/)).toBeNull();
});

test("un error inesperado muestra un mensaje genérico", async () => {
  const mock = crearMock();
  mock.auth.signInWithPassword.mockRejectedValue(new TypeError("Failed to fetch"));
  render(<AuthPanel cliente={mock.cliente} />);
  completar("ana@ejemplo.com", "secreta123");
  fireEvent.click(boton("Iniciar sesión"));
  await waitFor(() => expect(alerta().textContent).toBe(MENSAJES.generico));
  expect(alerta().textContent).not.toMatch(/fetch/i);
});

test.each([
  ["sin arroba", "ana.ejemplo.com"],
  ["sin dominio", "ana@"],
  ["vacío", ""],
])("valida el email (%s) antes de enviar", (_caso, email) => {
  const mock = crearMock();
  render(<AuthPanel cliente={mock.cliente} />);
  completar(email, "secreta123");
  fireEvent.click(boton("Iniciar sesión"));
  expect(alerta().textContent).toBe(MENSAJES.emailInvalido);
  fireEvent.click(boton("Registrarse"));
  expect(alerta().textContent).toBe(MENSAJES.emailInvalido);
  expect(mock.auth.signInWithPassword).not.toHaveBeenCalled();
  expect(mock.auth.signUp).not.toHaveBeenCalled();
});

test("exige una contraseña de al menos 8 caracteres", () => {
  const mock = crearMock();
  render(<AuthPanel cliente={mock.cliente} />);
  completar("ana@ejemplo.com", "1234567");
  fireEvent.click(boton("Iniciar sesión"));
  expect(alerta().textContent).toBe(MENSAJES.contraseniaCorta);
  fireEvent.click(boton("Registrarse"));
  expect(alerta().textContent).toBe(MENSAJES.contraseniaCorta);
  expect(mock.auth.signInWithPassword).not.toHaveBeenCalled();
  expect(mock.auth.signUp).not.toHaveBeenCalled();
});

test("mientras procesa, los botones quedan deshabilitados y muestran que está cargando", async () => {
  const mock = crearMock();
  const pedido = diferida<unknown>();
  mock.auth.signInWithPassword.mockReturnValue(pedido.promesa);
  render(<AuthPanel cliente={mock.cliente} />);
  completar("ana@ejemplo.com", "secreta123");
  fireEvent.click(boton("Iniciar sesión"));

  const cargando = boton("Ingresando…") as HTMLButtonElement;
  expect(cargando.disabled).toBe(true);
  expect(cargando.getAttribute("aria-busy")).toBe("true");
  expect((boton("Registrarse") as HTMLButtonElement).disabled).toBe(true);

  await act(async () => {
    pedido.resolver({ data: { session: sesionDe("ana@ejemplo.com"), user: {} }, error: null });
  });
  expect(screen.getByText("ana@ejemplo.com")).not.toBeNull();
  expect(mock.auth.signInWithPassword).toHaveBeenCalledTimes(1);
});

test("recupera la sesión guardada al recargar", async () => {
  const mock = crearMock(sesionDe("ana@ejemplo.com"));
  render(<AuthPanel cliente={mock.cliente} />);
  expect(await screen.findByText("ana@ejemplo.com")).not.toBeNull();
  expect(mock.auth.getSession).toHaveBeenCalled();
});

test("se actualiza con onAuthStateChange y se desuscribe al desmontar", async () => {
  const mock = crearMock();
  const { unmount } = render(<AuthPanel cliente={mock.cliente} />);
  await waitFor(() => expect(mock.auth.getSession).toHaveBeenCalled());

  mock.emitir("SIGNED_IN", sesionDe("dora@ejemplo.com"));
  expect(screen.getByText("dora@ejemplo.com")).not.toBeNull();

  mock.emitir("SIGNED_OUT", null);
  expect(screen.queryByText(/Sesión iniciada como/)).toBeNull();
  expect(screen.getByLabelText("Email")).not.toBeNull();

  unmount();
  expect(mock.unsubscribe).toHaveBeenCalledTimes(1);
});
