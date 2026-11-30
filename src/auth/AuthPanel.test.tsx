// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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

// El botón "Ingresar" de la barra se distingue del de enviar por aria-expanded.
const botonAbrir = () => screen.getByRole("button", { name: "Ingresar", expanded: false });
const panel = () => screen.getByRole("dialog", { name: "Acceso" });
const enPanel = () => within(panel());
const pestania = (nombre: string) => screen.getByRole("tab", { name: nombre });
const enviar = () => fireEvent.click(enPanel().getByRole("button", { name: /^(Ingresar|Crear cuenta)$/ }));
const alerta = () => screen.getByRole("alert");
const campo = (etiqueta: string) => screen.getByLabelText(etiqueta) as HTMLInputElement;
const escribir = (etiqueta: string, valor: string) => fireEvent.change(campo(etiqueta), { target: { value: valor } });

/** Renderiza el panel sin sesión, espera la sesión inicial y lo abre. */
async function abrir(mock = crearMock(), modo: "Iniciar sesión" | "Crear cuenta" = "Iniciar sesión") {
  render(<AuthPanel cliente={mock.cliente} />);
  await waitFor(() => expect(mock.auth.getSession).toHaveBeenCalled());
  fireEvent.click(botonAbrir());
  if (modo === "Crear cuenta") fireEvent.click(pestania("Crear cuenta"));
  return mock;
}

function completarLogin(email: string, contrasenia: string) {
  escribir("Email", email);
  escribir("Contraseña", contrasenia);
}

function completarRegistro(email: string, contrasenia: string, confirmar = contrasenia) {
  completarLogin(email, contrasenia);
  escribir("Confirmar contraseña", confirmar);
}

beforeEach(() => localStorage.clear());
afterEach(cleanup);

// --- A. Estructura ---

test("sin cliente no se muestra ningún control de acceso", () => {
  const { container } = render(<AuthPanel cliente={null} />);
  expect(container.innerHTML).toBe("");
  expect(screen.queryByRole("button")).toBeNull();
});

test("sin cliente el Gym Tracker sigue funcionando y la barra no tiene control de acceso", () => {
  render(<App clienteAuth={null} ahora={() => new Date(2026, 10, 28, 22, 15)} />);
  const barra = screen.getByRole("banner");
  expect(within(barra).getByText("Gym Tracker")).not.toBeNull();
  expect(within(barra).queryByRole("button")).toBeNull();
  escribir("Ejercicio", "Sentadilla");
  escribir("Series", "3");
  escribir("Repeticiones", "10");
  escribir("Peso (kg)", "50");
  fireEvent.click(screen.getByRole("button", { name: "Agregar" }));
  expect(screen.getByRole("list", { name: "Registros" }).textContent).toContain("Sentadilla");
});

test("sin sesión la barra muestra solo el botón Ingresar, en la barra superior", async () => {
  const mock = crearMock();
  render(<App clienteAuth={mock.cliente} />);
  await waitFor(() => expect(mock.auth.getSession).toHaveBeenCalled());
  const barra = screen.getByRole("banner");
  const botones = within(barra).getAllByRole("button");
  expect(botones).toHaveLength(1);
  expect(botones[0].textContent).toBe("Ingresar");
  expect(botones[0].getAttribute("aria-expanded")).toBe("false");
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("al abrir el panel el foco va al primer campo", async () => {
  await abrir();
  expect(screen.getByRole("button", { name: "Ingresar", expanded: true })).not.toBeNull();
  expect(document.activeElement).toBe(campo("Email"));
});

test("se cierra con el botón Cerrar y el foco vuelve a Ingresar", async () => {
  await abrir();
  fireEvent.click(enPanel().getByRole("button", { name: "Cerrar" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(document.activeElement).toBe(botonAbrir());
});

test("se cierra con Escape y el foco vuelve a Ingresar", async () => {
  await abrir();
  fireEvent.keyDown(campo("Email"), { key: "Escape" });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(document.activeElement).toBe(botonAbrir());
});

test("se cierra con clic afuera y el foco vuelve a Ingresar; un clic adentro no lo cierra", async () => {
  await abrir();
  fireEvent.mouseDown(campo("Contraseña"));
  expect(screen.queryByRole("dialog")).not.toBeNull();
  fireEvent.mouseDown(document.body);
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(document.activeElement).toBe(botonAbrir());
});

test("tocar Ingresar con el panel abierto lo cierra", async () => {
  await abrir();
  const abierto = screen.getByRole("button", { name: "Ingresar", expanded: true });
  fireEvent.mouseDown(abierto);
  fireEvent.click(abierto);
  expect(screen.queryByRole("dialog")).toBeNull();
});

// --- B. Selector de modo ---

test("pestañas con roles ARIA; por defecto Iniciar sesión y solo la activa recibe Tab", async () => {
  await abrir();
  const login = pestania("Iniciar sesión");
  const registro = pestania("Crear cuenta");
  expect(screen.getByRole("tablist")).not.toBeNull();
  expect(login.getAttribute("aria-selected")).toBe("true");
  expect(registro.getAttribute("aria-selected")).toBe("false");
  expect(login.tabIndex).toBe(0);
  expect(registro.tabIndex).toBe(-1);
  const tabpanel = screen.getByRole("tabpanel");
  expect(login.getAttribute("aria-controls")).toBe(tabpanel.id);
  expect(tabpanel.getAttribute("aria-labelledby")).toBe(login.id);
  expect(document.getElementById(registro.getAttribute("aria-controls")!)).not.toBeNull();
});

test("las flechas cambian de pestaña y mueven el foco", async () => {
  await abrir();
  fireEvent.keyDown(pestania("Iniciar sesión"), { key: "ArrowRight" });
  expect(pestania("Crear cuenta").getAttribute("aria-selected")).toBe("true");
  expect(document.activeElement).toBe(pestania("Crear cuenta"));
  expect(pestania("Crear cuenta").tabIndex).toBe(0);
  expect(pestania("Iniciar sesión").tabIndex).toBe(-1);
  expect(campo("Confirmar contraseña")).not.toBeNull();

  fireEvent.keyDown(pestania("Crear cuenta"), { key: "ArrowRight" });
  expect(pestania("Iniciar sesión").getAttribute("aria-selected")).toBe("true");
  fireEvent.keyDown(pestania("Iniciar sesión"), { key: "ArrowLeft" });
  expect(pestania("Crear cuenta").getAttribute("aria-selected")).toBe("true");
  fireEvent.keyDown(pestania("Crear cuenta"), { key: "ArrowLeft" });
  expect(pestania("Iniciar sesión").getAttribute("aria-selected")).toBe("true");
  expect(document.activeElement).toBe(pestania("Iniciar sesión"));
});

test("cambiar de pestaña limpia los campos y los errores", async () => {
  await abrir();
  escribir("Email", "malo");
  enviar();
  expect(screen.getByText(MENSAJES.emailInvalido)).not.toBeNull();
  expect(screen.getByText(MENSAJES.contraseniaVacia)).not.toBeNull();
  escribir("Contraseña", "algo");

  fireEvent.click(pestania("Crear cuenta"));
  expect(campo("Email").value).toBe("");
  expect(campo("Contraseña").value).toBe("");
  expect(screen.queryByText(MENSAJES.emailInvalido)).toBeNull();
  expect(screen.queryByText(MENSAJES.contraseniaVacia)).toBeNull();

  escribir("Email", "x@y.com");
  escribir("Confirmar contraseña", "zzz");
  enviar();
  expect(screen.getByText(MENSAJES.noCoinciden)).not.toBeNull();
  fireEvent.click(pestania("Iniciar sesión"));
  expect(campo("Email").value).toBe("");
  expect(screen.queryByText(MENSAJES.noCoinciden)).toBeNull();
  expect(screen.queryByLabelText("Confirmar contraseña")).toBeNull();
});

// --- C. Formulario ---

test("campos de Iniciar sesión: labels asociados, autocomplete y sin placeholder", async () => {
  await abrir();
  const email = campo("Email");
  const contrasenia = campo("Contraseña");
  expect(email.type).toBe("email");
  expect(email.getAttribute("autocomplete")).toBe("email");
  expect(contrasenia.type).toBe("password");
  expect(contrasenia.getAttribute("autocomplete")).toBe("current-password");
  for (const c of [email, contrasenia]) expect(c.hasAttribute("placeholder")).toBe(false);
  expect(screen.queryByLabelText("Confirmar contraseña")).toBeNull();
  expect(enPanel().getByRole("button", { name: "Ingresar" }).getAttribute("type")).toBe("submit");
});

test("campos de Crear cuenta: autocomplete, ayuda de contraseña y botón principal", async () => {
  await abrir(crearMock(), "Crear cuenta");
  const email = campo("Email");
  const contrasenia = campo("Contraseña");
  const confirmar = campo("Confirmar contraseña");
  expect(email.getAttribute("autocomplete")).toBe("email");
  expect(contrasenia.getAttribute("autocomplete")).toBe("new-password");
  expect(confirmar.getAttribute("autocomplete")).toBe("new-password");
  expect(confirmar.type).toBe("password");
  for (const c of [email, contrasenia, confirmar]) expect(c.hasAttribute("placeholder")).toBe(false);

  const ayuda = screen.getByText(MENSAJES.ayudaContrasenia);
  expect(ayuda.textContent).toBe("Mínimo 8 caracteres.");
  expect(contrasenia.getAttribute("aria-describedby")?.split(" ")).toContain(ayuda.id);
  expect(enPanel().getByRole("button", { name: "Crear cuenta" }).getAttribute("type")).toBe("submit");
});

test("mostrar y ocultar la contraseña sin enviar el formulario", async () => {
  const mock = await abrir(crearMock(), "Crear cuenta");
  const [alternarContrasenia, alternarConfirmar] = enPanel().getAllByRole("button", { name: "Mostrar contraseña" });
  expect(alternarContrasenia.getAttribute("type")).toBe("button");
  expect(alternarContrasenia.getAttribute("aria-pressed")).toBe("false");

  fireEvent.click(alternarContrasenia);
  expect(campo("Contraseña").type).toBe("text");
  expect(alternarContrasenia.getAttribute("aria-pressed")).toBe("true");
  expect(alternarContrasenia.getAttribute("aria-label")).toBe("Mostrar contraseña");
  expect(campo("Confirmar contraseña").type).toBe("password");

  fireEvent.click(alternarConfirmar);
  expect(campo("Confirmar contraseña").type).toBe("text");

  fireEvent.click(alternarContrasenia);
  expect(campo("Contraseña").type).toBe("password");
  expect(alternarContrasenia.getAttribute("aria-pressed")).toBe("false");

  // No envía: no aparecen errores de validación ni se llama al cliente.
  expect(screen.queryByText(MENSAJES.emailVacio)).toBeNull();
  expect(mock.auth.signUp).not.toHaveBeenCalled();
});

test("al cerrar el panel la contraseña vuelve a quedar oculta", async () => {
  await abrir();
  escribir("Contraseña", "secreta123");
  fireEvent.click(enPanel().getByRole("button", { name: "Mostrar contraseña" }));
  expect(campo("Contraseña").type).toBe("text");

  fireEvent.keyDown(document.body, { key: "Escape" });
  fireEvent.click(botonAbrir());
  expect(campo("Contraseña").type).toBe("password");
  expect(enPanel().getByRole("button", { name: "Mostrar contraseña" }).getAttribute("aria-pressed")).toBe("false");
});

// --- D. Validación ---

function expectErrorEn(etiqueta: string, mensaje: string) {
  const input = campo(etiqueta);
  const error = screen.getByText(mensaje).closest("p")!;
  expect(input.getAttribute("aria-invalid")).toBe("true");
  expect(input.getAttribute("aria-describedby")?.split(" ")).toContain(error.id);
  expect(error.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
}

test.each([
  ["vacío", "", MENSAJES.emailVacio],
  ["sin arroba", "ana.ejemplo.com", MENSAJES.emailInvalido],
  ["sin dominio", "ana@", MENSAJES.emailInvalido],
])("valida el email (%s) al enviar", async (_caso, email, mensaje) => {
  const mock = await abrir();
  completarLogin(email, "secreta123");
  expect(screen.queryByText(mensaje)).toBeNull();
  enviar();
  expectErrorEn("Email", mensaje);
  expect(document.activeElement).toBe(campo("Email"));
  expect(mock.auth.signInWithPassword).not.toHaveBeenCalled();
});

test("los textos de validación son los del ticket", () => {
  expect(MENSAJES.emailVacio).toBe("Ingresá tu email.");
  expect(MENSAJES.emailInvalido).toBe("Revisá el formato del email (ej.: nombre@dominio.com).");
  expect(MENSAJES.contraseniaVacia).toBe("Ingresá tu contraseña.");
  expect(MENSAJES.contraseniaCorta).toBe("Usá al menos 8 caracteres.");
  expect(MENSAJES.noCoinciden).toBe("Las contraseñas no coinciden.");
});

test("valida la contraseña vacía y la corta", async () => {
  const mock = await abrir();
  completarLogin("ana@ejemplo.com", "");
  enviar();
  expectErrorEn("Contraseña", MENSAJES.contraseniaVacia);

  escribir("Contraseña", "1234567");
  enviar();
  expectErrorEn("Contraseña", MENSAJES.contraseniaCorta);
  expect(mock.auth.signInWithPassword).not.toHaveBeenCalled();
});

test("en Crear cuenta valida que las contraseñas coincidan", async () => {
  const mock = await abrir(crearMock(), "Crear cuenta");
  completarRegistro("ana@ejemplo.com", "secreta123", "secreta124");
  enviar();
  expectErrorEn("Confirmar contraseña", MENSAJES.noCoinciden);
  expect(screen.queryByText(MENSAJES.contraseniaCorta)).toBeNull();
  expect(mock.auth.signUp).not.toHaveBeenCalled();
});

test("el error de un campo se borra al escribir en ese campo, y solo en ese", async () => {
  await abrir();
  enviar();
  expect(screen.getByText(MENSAJES.emailVacio)).not.toBeNull();
  expect(screen.getByText(MENSAJES.contraseniaVacia)).not.toBeNull();

  escribir("Email", "a");
  expect(screen.queryByText(MENSAJES.emailVacio)).toBeNull();
  expect(campo("Email").hasAttribute("aria-invalid")).toBe(false);
  expect(screen.getByText(MENSAJES.contraseniaVacia)).not.toBeNull();

  escribir("Contraseña", "b");
  expect(screen.queryByText(MENSAJES.contraseniaVacia)).toBeNull();
});

// --- Envío ---

test("login válido llama al cliente con los datos correctos y el foco va al control de sesión", async () => {
  const mock = crearMock();
  mock.auth.signInWithPassword.mockResolvedValue({
    data: { session: sesionDe("ana@ejemplo.com"), user: { email: "ana@ejemplo.com" } },
    error: null,
  });
  await abrir(mock);
  completarLogin(" ana@ejemplo.com ", "secreta123");
  enviar();

  expect(await screen.findByText("ana@ejemplo.com")).not.toBeNull();
  expect(mock.auth.signInWithPassword).toHaveBeenCalledWith({ email: "ana@ejemplo.com", password: "secreta123" });
  expect(mock.auth.signUp).not.toHaveBeenCalled();
  expect(screen.getByText(/Sesión iniciada como/).closest("p")?.textContent).toBe("Sesión iniciada como ana@ejemplo.com");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Cerrar sesión" }));
});

test("signup válido llama al cliente con los datos correctos", async () => {
  const mock = crearMock();
  mock.auth.signUp.mockResolvedValue({
    data: { session: sesionDe("beto@ejemplo.com"), user: { email: "beto@ejemplo.com" } },
    error: null,
  });
  await abrir(mock, "Crear cuenta");
  completarRegistro("beto@ejemplo.com", "otraclave1");
  enviar();

  expect(await screen.findByText("beto@ejemplo.com")).not.toBeNull();
  expect(mock.auth.signUp).toHaveBeenCalledWith({ email: "beto@ejemplo.com", password: "otraclave1" });
  expect(mock.auth.signInWithPassword).not.toHaveBeenCalled();
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Cerrar sesión" }));
});

// --- Comportamiento actual que se mantiene hasta la parte 2 ---

test("registro sin sesión inmediata avisa que la cuenta se creó", async () => {
  const mock = crearMock();
  mock.auth.signUp.mockResolvedValue({ data: { session: null, user: { email: "c@ejemplo.com" } }, error: null });
  await abrir(mock, "Crear cuenta");
  completarRegistro("c@ejemplo.com", "otraclave1");
  enviar();
  expect(await enPanel().findByText(MENSAJES.cuentaCreada)).not.toBeNull();
  expect(screen.queryByText(/Sesión iniciada como/)).toBeNull();
});

test("registro con email existente muestra un error en castellano dentro del panel", async () => {
  const mock = crearMock();
  mock.auth.signUp.mockResolvedValue({
    data: { session: null, user: null },
    error: { code: "user_already_exists", message: "User already registered" },
  });
  await abrir(mock, "Crear cuenta");
  completarRegistro("c@ejemplo.com", "otraclave1");
  enviar();
  await waitFor(() => expect(alerta().textContent).toBe(MENSAJES.yaExiste));
  expect(panel().contains(alerta())).toBe(true);
});

test("credenciales incorrectas muestran un error sin detalles técnicos", async () => {
  const mock = crearMock();
  mock.auth.signInWithPassword.mockResolvedValue({
    data: { session: null, user: null },
    error: { code: "invalid_credentials", message: "Invalid login credentials", status: 400 },
  });
  await abrir(mock);
  completarLogin("ana@ejemplo.com", "equivocada");
  enviar();
  await waitFor(() => expect(alerta().textContent).toBe(MENSAJES.credenciales));
  expect(alerta().textContent).not.toMatch(/invalid|400/i);
  expect(screen.queryByText(/Sesión iniciada como/)).toBeNull();
});

test("un error inesperado muestra un mensaje genérico", async () => {
  const mock = crearMock();
  mock.auth.signInWithPassword.mockRejectedValue(new TypeError("Failed to fetch"));
  await abrir(mock);
  completarLogin("ana@ejemplo.com", "secreta123");
  enviar();
  await waitFor(() => expect(alerta().textContent).toBe(MENSAJES.generico));
  expect(alerta().textContent).not.toMatch(/fetch/i);
});

test("mientras procesa, el botón queda deshabilitado y muestra que está cargando", async () => {
  const mock = crearMock();
  const pedido = diferida<unknown>();
  mock.auth.signInWithPassword.mockReturnValue(pedido.promesa);
  await abrir(mock);
  completarLogin("ana@ejemplo.com", "secreta123");
  enviar();

  const cargando = enPanel().getByRole("button", { name: "Ingresando…" }) as HTMLButtonElement;
  expect(cargando.disabled).toBe(true);
  expect(cargando.getAttribute("aria-busy")).toBe("true");

  await act(async () => {
    pedido.resolver({ data: { session: sesionDe("ana@ejemplo.com"), user: {} }, error: null });
  });
  expect(screen.getByText("ana@ejemplo.com")).not.toBeNull();
  expect(mock.auth.signInWithPassword).toHaveBeenCalledTimes(1);
});

test("cierra sesión, vuelve a mostrar Ingresar y le da el foco", async () => {
  const mock = crearMock(sesionDe("ana@ejemplo.com"));
  render(<AuthPanel cliente={mock.cliente} />);
  expect(await screen.findByText("ana@ejemplo.com")).not.toBeNull();

  fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));
  expect(await screen.findByRole("button", { name: "Ingresar" })).not.toBeNull();
  expect(mock.auth.signOut).toHaveBeenCalledTimes(1);
  expect(screen.queryByText(/Sesión iniciada como/)).toBeNull();
  expect(document.activeElement).toBe(botonAbrir());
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

  fireEvent.click(botonAbrir());
  mock.emitir("SIGNED_IN", sesionDe("dora@ejemplo.com"));
  expect(screen.getByText("dora@ejemplo.com")).not.toBeNull();
  expect(screen.queryByRole("dialog")).toBeNull();

  mock.emitir("SIGNED_OUT", null);
  expect(screen.queryByText(/Sesión iniciada como/)).toBeNull();
  expect(botonAbrir()).not.toBeNull();
  expect(screen.queryByRole("dialog")).toBeNull();

  unmount();
  expect(mock.unsubscribe).toHaveBeenCalledTimes(1);
});

test("no guarda datos propios en localStorage ni en sessionStorage", async () => {
  sessionStorage.clear();
  const mock = crearMock();
  mock.auth.signInWithPassword.mockResolvedValue({
    data: { session: sesionDe("ana@ejemplo.com"), user: {} },
    error: null,
  });
  await abrir(mock);
  completarLogin("ana@ejemplo.com", "secreta123");
  enviar();
  expect(await screen.findByText("ana@ejemplo.com")).not.toBeNull();
  expect(localStorage.length).toBe(0);
  expect(sessionStorage.length).toBe(0);
});

// --- Gym Tracker con sesión ---

test("el Gym Tracker se renderiza y funciona con sesión iniciada", async () => {
  const mock = crearMock(sesionDe("ana@ejemplo.com"));
  render(<App clienteAuth={mock.cliente} ahora={() => new Date(2026, 10, 28, 22, 15)} />);
  const barra = screen.getByRole("banner");
  expect(await within(barra).findByText("ana@ejemplo.com")).not.toBeNull();
  expect(within(barra).getByRole("button", { name: "Cerrar sesión" })).not.toBeNull();

  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Gym Tracker");
  escribir("Ejercicio", "Press banca");
  escribir("Series", "4");
  escribir("Repeticiones", "8");
  escribir("Peso (kg)", "60");
  fireEvent.click(screen.getByRole("button", { name: "Agregar" }));
  expect(screen.getByRole("list", { name: "Registros" }).textContent).toContain("Press banca");
});
