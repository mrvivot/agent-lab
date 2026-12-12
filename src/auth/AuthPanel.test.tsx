// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import AuthPanel, { DURACION_EXITO_MS, MENSAJES, mensajeDeError } from "./AuthPanel";
import App from "../App";
import type { ClienteAuth } from "./supabaseClient";

// Cliente de Supabase simulado: sin red y sin claves reales.
type Sesion = { user: { email: string } };
type Oyente = (evento: string, sesion: Sesion | null) => void;

function crearMock(sesionInicial: Sesion | null = null) {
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
    emitir: (evento: string, sesion: Sesion | null) => act(() => oyente(evento, sesion)),
    cliente: { auth } as unknown as ClienteAuth,
  };
}

const sesionDe = (email: string): Sesion => ({ user: { email } });
const conSesion = (email: string) => ({ data: { session: sesionDe(email), user: { email } }, error: null });
const conError = (error: object) => ({ data: { session: null, user: null }, error });

/** Promesa que se resuelve a mano, para ver el estado "cargando". */
function diferida<T>() {
  let resolver!: (v: T) => void;
  const promesa = new Promise<T>((r) => (resolver = r));
  return { promesa, resolver };
}

/** Deja correr las promesas pendientes sin depender de timers (sirve con timers falsos). */
async function vaciar() {
  for (let i = 0; i < 5; i++) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

// El botón "Ingresar" de la barra se distingue del de enviar por aria-expanded.
const botonAbrir = () => screen.getByRole("button", { name: "Ingresar", expanded: false });
const panel = () => screen.getByRole("region", { name: "Acceso" });
const sinPanel = () => expect(screen.queryByRole("region", { name: "Acceso" })).toBeNull();
const enPanel = () => within(panel());
const pestania = (nombre: string) => screen.getByRole("tab", { name: nombre });
const botonEnviar = () =>
  enPanel().getByRole("button", { name: /^(Ingresar|Crear cuenta|Ingresando…|Creando cuenta…)$/ }) as HTMLButtonElement;
const enviar = () => fireEvent.click(botonEnviar());
const alerta = () => screen.getByRole("alert");
const estado = () => screen.getByRole("status");
const campo = (etiqueta: string) => screen.getByLabelText(etiqueta) as HTMLInputElement;
const labelDe = (etiqueta: string) => document.querySelector(`label[for="${campo(etiqueta).id}"]`)!;
const escribir = (etiqueta: string, valor: string) => fireEvent.change(campo(etiqueta), { target: { value: valor } });
const avatar = (email: string) => screen.getByRole("button", { name: `Cuenta de ${email}` });

const ENFOCABLES = 'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])';

/**
 * Clic afuera con la secuencia completa de un navegador. jsdom no ejecuta la acción por
 * defecto del mousedown (enfocar el control tocado o, si no es enfocable, sacar el foco
 * del elemento activo): se la simula a mano para que el test falle si el foco se asigna
 * en el mousedown.
 */
function clicAfuera(destino: Element = document.body) {
  fireEvent.pointerDown(destino);
  const cancelado = !fireEvent.mouseDown(destino);
  if (!cancelado) {
    const enfocable = destino.closest<HTMLElement>(ENFOCABLES);
    if (enfocable) act(() => enfocable.focus());
    else (document.activeElement as HTMLElement | null)?.blur();
  }
  fireEvent.pointerUp(destino);
  fireEvent.mouseUp(destino);
  fireEvent.click(destino);
}

/** Renderiza el panel sin sesión, espera la sesión inicial y lo abre. */
async function abrir(mock = crearMock(), modo: "Iniciar sesión" | "Crear cuenta" = "Iniciar sesión") {
  render(<AuthPanel cliente={mock.cliente} />);
  await waitFor(() => expect(mock.auth.getSession).toHaveBeenCalled());
  fireEvent.click(botonAbrir());
  if (modo === "Crear cuenta") fireEvent.click(pestania("Crear cuenta"));
  return mock;
}

/** Renderiza con sesión iniciada y espera el avatar. */
async function conSesionIniciada(email = "ana@ejemplo.com", mock = crearMock(sesionDe(email))) {
  render(<AuthPanel cliente={mock.cliente} />);
  await screen.findByRole("button", { name: `Cuenta de ${email}` });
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

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

// --- Estructura ---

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
  sinPanel();
});

test("las regiones del snackbar (alert y status) existen vacías antes de recibir texto", async () => {
  const mock = crearMock();
  render(<AuthPanel cliente={mock.cliente} />);
  await waitFor(() => expect(mock.auth.getSession).toHaveBeenCalled());
  expect(alerta().textContent).toBe("");
  expect(estado().textContent).toBe("");
});

test("en pantallas angostas la capa del snackbar tiene fondo opaco (transparente desde sm)", async () => {
  const mock = crearMock();
  render(<AuthPanel cliente={mock.cliente} />);
  await waitFor(() => expect(mock.auth.getSession).toHaveBeenCalled());
  for (const region of [alerta(), estado()]) {
    expect(region.classList.contains("bg-slate-900")).toBe(true);
    expect(region.classList.contains("sm:bg-transparent")).toBe(true);
    // flow-root: el margen de la tarjeta queda dentro del fondo.
    expect(region.classList.contains("flow-root")).toBe(true);
  }
});

test("el panel es una región no modal: role=region, sin dialog ni aria-modal", async () => {
  await abrir();
  const p = panel();
  expect(p.getAttribute("aria-label")).toBe("Acceso");
  expect(p.hasAttribute("aria-modal")).toBe(false);
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.getByRole("button", { name: "Ingresar", expanded: true }).getAttribute("aria-controls")).toBe(p.id);
});

test("al abrir el panel el foco va al primer campo", async () => {
  await abrir();
  expect(screen.getByRole("button", { name: "Ingresar", expanded: true })).not.toBeNull();
  expect(document.activeElement).toBe(campo("Email"));
});

test("se cierra con el botón Cerrar y el foco vuelve a Ingresar", async () => {
  await abrir();
  fireEvent.click(enPanel().getByRole("button", { name: "Cerrar" }));
  sinPanel();
  expect(document.activeElement).toBe(botonAbrir());
});

test("se cierra con Escape y el foco vuelve a Ingresar", async () => {
  await abrir();
  fireEvent.keyDown(campo("Email"), { key: "Escape" });
  sinPanel();
  expect(document.activeElement).toBe(botonAbrir());
});

test("clic afuera con la secuencia completa de eventos: cierra y el foco vuelve a Ingresar", async () => {
  await abrir();
  expect(document.activeElement).toBe(campo("Email"));
  clicAfuera();
  sinPanel();
  expect(document.activeElement).toBe(botonAbrir());
});

test("clic afuera sobre otro elemento de la página también devuelve el foco a Ingresar", async () => {
  const mock = crearMock();
  render(<App clienteAuth={mock.cliente} />);
  await waitFor(() => expect(mock.auth.getSession).toHaveBeenCalled());
  fireEvent.click(botonAbrir());
  clicAfuera(screen.getByRole("heading", { level: 1 }));
  sinPanel();
  expect(document.activeElement).toBe(botonAbrir());

  // Texto no interactivo del tracker: también vuelve a Ingresar.
  fireEvent.click(botonAbrir());
  clicAfuera(screen.getByText("Registrá tus entrenamientos"));
  sinPanel();
  expect(document.activeElement).toBe(botonAbrir());
});

/** Renderiza el Gym Tracker sin sesión y abre el panel de acceso. */
async function abrirEnTracker() {
  const mock = crearMock();
  render(<App clienteAuth={mock.cliente} ahora={() => new Date(2026, 10, 28, 22, 15)} />);
  await waitFor(() => expect(mock.auth.getSession).toHaveBeenCalled());
  fireEvent.click(botonAbrir());
  expect(document.activeElement).toBe(campo("Email"));
}

test("clic afuera sobre un botón del tracker: cierra el panel y el foco queda en ese botón", async () => {
  await abrirEnTracker();
  const progreso = screen.getByRole("tab", { name: "Progreso" });
  clicAfuera(progreso);
  sinPanel();
  expect(document.activeElement).toBe(progreso);
  expect(progreso.getAttribute("aria-selected")).toBe("true");
});

test("clic afuera sobre un campo del tracker: cierra el panel y el foco queda en ese campo", async () => {
  await abrirEnTracker();
  clicAfuera(campo("Ejercicio"));
  sinPanel();
  expect(document.activeElement).toBe(campo("Ejercicio"));
});

test("clic afuera sobre un link: cierra el panel y el foco queda en el link", async () => {
  const mock = crearMock();
  render(
    <>
      <AuthPanel cliente={mock.cliente} />
      <a href="#ayuda">Ayuda</a>
    </>,
  );
  await waitFor(() => expect(mock.auth.getSession).toHaveBeenCalled());
  fireEvent.click(botonAbrir());
  const link = screen.getByRole("link", { name: "Ayuda" });
  clicAfuera(link);
  sinPanel();
  expect(document.activeElement).toBe(link);
});

test("clic afuera sobre un control que el navegador no enfoca al tocarlo: igual queda con el foco", async () => {
  // Safari no enfoca botones ni links con el mouse: sin mousedown que mueva el foco.
  await abrirEnTracker();
  const registro = screen.getByRole("tab", { name: "Registro" });
  fireEvent.click(registro);
  sinPanel();
  expect(document.activeElement).toBe(registro);
});

test("un clic adentro no cierra el panel, tampoco sobre el ícono de mostrar contraseña", async () => {
  await abrir();
  clicAfuera(campo("Contraseña"));
  expect(panel()).not.toBeNull();
  // El svg se reemplaza al alternar: el clic sigue contando como adentro.
  const icono = enPanel().getByRole("button", { name: "Mostrar contraseña" }).querySelector("path")!;
  clicAfuera(icono);
  expect(panel()).not.toBeNull();
  expect(campo("Contraseña").type).toBe("text");
});

test("tocar Ingresar con el panel abierto lo cierra", async () => {
  await abrir();
  const abierto = screen.getByRole("button", { name: "Ingresar", expanded: true });
  clicAfuera(abierto);
  sinPanel();
});

test("cerrar el panel vacía la contraseña y borra los errores; conserva email y pestaña", async () => {
  await abrir(crearMock(), "Crear cuenta");
  completarRegistro("malo", "abc", "abd");
  enviar();
  expect(screen.getByText(MENSAJES.emailInvalido)).not.toBeNull();
  expect(screen.getByText(MENSAJES.contraseniaCorta)).not.toBeNull();

  fireEvent.keyDown(document.body, { key: "Escape" });
  fireEvent.click(botonAbrir());
  expect(pestania("Crear cuenta").getAttribute("aria-selected")).toBe("true");
  expect(campo("Email").value).toBe("malo");
  expect(campo("Contraseña").value).toBe("");
  expect(campo("Confirmar contraseña").value).toBe("");
  expect(screen.queryByText(MENSAJES.emailInvalido)).toBeNull();
  expect(screen.queryByText(MENSAJES.contraseniaCorta)).toBeNull();
  expect(screen.queryByText(MENSAJES.noCoinciden)).toBeNull();
  expect(campo("Email").hasAttribute("aria-invalid")).toBe(false);
});

// --- Selector de modo ---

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

test("las teclas Inicio y Fin van a la primera y a la última pestaña", async () => {
  await abrir();
  fireEvent.keyDown(pestania("Iniciar sesión"), { key: "End" });
  expect(pestania("Crear cuenta").getAttribute("aria-selected")).toBe("true");
  expect(document.activeElement).toBe(pestania("Crear cuenta"));
  fireEvent.keyDown(pestania("Crear cuenta"), { key: "End" });
  expect(pestania("Crear cuenta").getAttribute("aria-selected")).toBe("true");

  fireEvent.keyDown(pestania("Crear cuenta"), { key: "Home" });
  expect(pestania("Iniciar sesión").getAttribute("aria-selected")).toBe("true");
  expect(document.activeElement).toBe(pestania("Iniciar sesión"));
  fireEvent.keyDown(pestania("Iniciar sesión"), { key: "Home" });
  expect(pestania("Iniciar sesión").getAttribute("aria-selected")).toBe("true");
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

// --- Formulario ---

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

test("el botón principal mantiene emerald-700 con hover emerald-800", async () => {
  await abrir();
  const clases = botonEnviar().classList;
  expect(clases.contains("bg-emerald-700")).toBe(true);
  expect([...clases].some((c) => c.endsWith("hover:bg-emerald-800"))).toBe(true);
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

test("con el campo enfocado el label sube, también vacío y con error", async () => {
  await abrir();
  enviar();
  expect(campo("Email").getAttribute("aria-invalid")).toBe("true");
  expect(campo("Contraseña").getAttribute("aria-invalid")).toBe("true");
  // La validación lleva el foco al email vacío con error.
  expect(document.activeElement).toBe(campo("Email"));
  expect(labelDe("Email").classList.contains("top-1.5")).toBe(true);
  expect(labelDe("Contraseña").classList.contains("top-1/2")).toBe(true);

  act(() => campo("Contraseña").focus());
  expect(campo("Contraseña").value).toBe("");
  expect(labelDe("Contraseña").classList.contains("top-1.5")).toBe(true);
  expect(labelDe("Contraseña").classList.contains("top-1/2")).toBe(false);
  expect(labelDe("Email").classList.contains("top-1/2")).toBe(true);
});

// --- Validación ---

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

test("en el login solo se exige que la contraseña no esté vacía", async () => {
  const mock = await abrir();
  mock.auth.signInWithPassword.mockResolvedValue(conError({ code: "invalid_credentials", status: 400 }));
  completarLogin("ana@ejemplo.com", "");
  enviar();
  expectErrorEn("Contraseña", MENSAJES.contraseniaVacia);
  expect(mock.auth.signInWithPassword).not.toHaveBeenCalled();
});

test.each(["123456", "1234567"])("login con contraseña corta (%s) no se bloquea en el cliente", async (clave) => {
  const mock = crearMock();
  mock.auth.signInWithPassword.mockResolvedValue(conError({ code: "invalid_credentials", status: 400 }));
  await abrir(mock);
  completarLogin("ana@ejemplo.com", clave);
  enviar();
  expect(screen.queryByText(MENSAJES.contraseniaCorta)).toBeNull();
  expect(mock.auth.signInWithPassword).toHaveBeenCalledWith({ email: "ana@ejemplo.com", password: clave });
  await waitFor(() => expect(alerta().textContent).toContain(MENSAJES.credenciales));
});

test("Crear cuenta: email vacío, email inválido, contraseña vacía y contraseña corta", async () => {
  const mock = await abrir(crearMock(), "Crear cuenta");
  enviar();
  expectErrorEn("Email", MENSAJES.emailVacio);
  expectErrorEn("Contraseña", MENSAJES.contraseniaVacia);
  expect(document.activeElement).toBe(campo("Email"));

  completarRegistro("beto@", "1234567");
  enviar();
  expectErrorEn("Email", MENSAJES.emailInvalido);
  expectErrorEn("Contraseña", MENSAJES.contraseniaCorta);
  expect(screen.queryByText(MENSAJES.noCoinciden)).toBeNull();

  escribir("Email", "beto@ejemplo.com");
  enviar();
  expectErrorEn("Contraseña", MENSAJES.contraseniaCorta);
  expect(document.activeElement).toBe(campo("Contraseña"));
  expect(mock.auth.signUp).not.toHaveBeenCalled();
});

test("en Crear cuenta valida que las contraseñas coincidan", async () => {
  const mock = await abrir(crearMock(), "Crear cuenta");
  completarRegistro("ana@ejemplo.com", "secreta123", "secreta124");
  enviar();
  expectErrorEn("Confirmar contraseña", MENSAJES.noCoinciden);
  expect(document.activeElement).toBe(campo("Confirmar contraseña"));
  expect(screen.queryByText(MENSAJES.contraseniaCorta)).toBeNull();
  expect(mock.auth.signUp).not.toHaveBeenCalled();
});

test("los errores de validación van debajo del campo y no al snackbar", async () => {
  await abrir();
  enviar();
  expect(screen.getByText(MENSAJES.emailVacio)).not.toBeNull();
  expect(alerta().textContent).toBe("");
  expect(estado().textContent).toBe("");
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

// --- Carga ---

test("login: mientras se envía, todo queda deshabilitado, no hay doble envío y el panel no se cierra", async () => {
  const mock = crearMock();
  const pedido = diferida<unknown>();
  mock.auth.signInWithPassword.mockReturnValue(pedido.promesa);
  await abrir(mock);
  completarLogin("ana@ejemplo.com", "secreta123");
  const formulario = botonEnviar().closest("form")!;
  enviar();

  const boton = botonEnviar();
  expect(boton.textContent).toBe("Ingresando…");
  expect(boton.disabled).toBe(true);
  expect(boton.getAttribute("aria-busy")).toBe("true");
  expect(boton.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  expect(campo("Email").disabled).toBe(true);
  expect(campo("Contraseña").disabled).toBe(true);
  expect((pestania("Iniciar sesión") as HTMLButtonElement).disabled).toBe(true);
  expect((pestania("Crear cuenta") as HTMLButtonElement).disabled).toBe(true);

  fireEvent.submit(formulario);
  fireEvent.click(boton);
  expect(mock.auth.signInWithPassword).toHaveBeenCalledTimes(1);

  fireEvent.keyDown(document.body, { key: "Escape" });
  clicAfuera();
  fireEvent.click(screen.getByRole("button", { name: "Ingresar", expanded: true }));
  expect(panel()).not.toBeNull();

  await act(async () => {
    pedido.resolver(conError({ code: "invalid_credentials", status: 400 }));
  });
  expect(botonEnviar().textContent).toBe("Ingresar");
  expect(botonEnviar().disabled).toBe(false);
  expect(mock.auth.signInWithPassword).toHaveBeenCalledTimes(1);
});

test("signup: mientras se envía muestra Creando cuenta…, no hay doble envío y el panel no se cierra", async () => {
  const mock = crearMock();
  const pedido = diferida<unknown>();
  mock.auth.signUp.mockReturnValue(pedido.promesa);
  await abrir(mock, "Crear cuenta");
  completarRegistro("beto@ejemplo.com", "otraclave1");
  const formulario = botonEnviar().closest("form")!;
  enviar();

  const boton = botonEnviar();
  expect(boton.textContent).toBe("Creando cuenta…");
  expect(boton.disabled).toBe(true);
  expect(campo("Confirmar contraseña").disabled).toBe(true);
  expect((enPanel().getByRole("button", { name: "Cerrar" }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.submit(formulario);
  expect(mock.auth.signUp).toHaveBeenCalledTimes(1);

  fireEvent.keyDown(document.body, { key: "Escape" });
  clicAfuera();
  expect(panel()).not.toBeNull();

  await act(async () => {
    pedido.resolver(conError({ code: "weak_password" }));
  });
  expect(botonEnviar().textContent).toBe("Crear cuenta");
  expect(botonEnviar().disabled).toBe(false);
});

test("logout: mientras se cierra, los botones quedan deshabilitados y el desplegable no se cierra", async () => {
  const mock = crearMock(sesionDe("ana@ejemplo.com"));
  const pedido = diferida<unknown>();
  mock.auth.signOut.mockReturnValue(pedido.promesa);
  await conSesionIniciada("ana@ejemplo.com", mock);
  fireEvent.click(avatar("ana@ejemplo.com"));
  fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));
  fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));

  const confirmar = screen.getByRole("button", { name: "Cerrando sesión…" }) as HTMLButtonElement;
  expect(confirmar.disabled).toBe(true);
  expect(confirmar.getAttribute("aria-busy")).toBe("true");
  expect((screen.getByRole("button", { name: "Cancelar" }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(confirmar);
  expect(mock.auth.signOut).toHaveBeenCalledTimes(1);

  fireEvent.keyDown(document.body, { key: "Escape" });
  clicAfuera();
  fireEvent.click(avatar("ana@ejemplo.com"));
  expect(screen.getByText("¿Cerrar sesión?")).not.toBeNull();

  await act(async () => {
    pedido.resolver({ error: null });
  });
  expect(document.activeElement).toBe(botonAbrir());
  expect(mock.auth.signOut).toHaveBeenCalledTimes(1);
});

// --- Errores del servidor ---

test.each([
  ["invalid_credentials", { code: "invalid_credentials", status: 400 }, MENSAJES.credenciales],
  ["user_already_exists", { code: "user_already_exists", status: 422 }, MENSAJES.yaExiste],
  ["email_exists", { code: "email_exists", status: 422 }, MENSAJES.yaExiste],
  ["weak_password", { code: "weak_password", status: 422 }, MENSAJES.contraseniaDebil],
  ["over_request_rate_limit", { code: "over_request_rate_limit", status: 429 }, MENSAJES.demasiadosIntentos],
  ["status 429", { status: 429 }, MENSAJES.demasiadosIntentos],
  ["código desconocido", { code: "unexpected_failure", status: 500 }, MENSAJES.sinConexion],
])("error del servidor %s: snackbar con su texto y foco en el botón principal", async (_caso, error, texto) => {
  const mock = crearMock();
  mock.auth.signUp.mockResolvedValue(conError({ ...error, message: "Mensaje crudo del servidor XYZ" }));
  await abrir(mock, "Crear cuenta");
  completarRegistro("beto@ejemplo.com", "otraclave1");
  enviar();
  await waitFor(() => expect(within(alerta()).getByText(texto)).not.toBeNull());
  expect(screen.queryByText(/Mensaje crudo|XYZ/)).toBeNull();
  expect(panel().contains(alerta())).toBe(false);
  expect(within(alerta()).getByRole("button", { name: "Cerrar aviso" })).not.toBeNull();
  expect(botonEnviar().disabled).toBe(false);
  expect(document.activeElement).toBe(botonEnviar());
});

test("los textos de los errores del servidor son los del ticket", () => {
  expect(MENSAJES.credenciales).toBe("Email o contraseña incorrectos.");
  expect(MENSAJES.yaExiste).toBe("Ya hay una cuenta con ese email. Probá iniciar sesión.");
  expect(MENSAJES.contraseniaDebil).toBe("Esa contraseña es fácil de adivinar. Probá con otra.");
  expect(MENSAJES.demasiadosIntentos).toBe("Demasiados intentos. Esperá unos minutos y volvé a probar.");
  expect(MENSAJES.sinConexion).toBe("No pudimos conectarnos. Revisá tu conexión y probá de nuevo.");
  expect(MENSAJES.logoutFallido).toBe("No pudimos cerrar la sesión. Probá de nuevo.");
  expect(MENSAJES.cuentaCreada).toBe("Cuenta creada. Ya iniciaste sesión.");
});

test("el mapeo usa el código, nunca el texto del mensaje", () => {
  expect(mensajeDeError({ message: "Invalid login credentials" })).toBe(MENSAJES.sinConexion);
  expect(mensajeDeError({ message: "User already registered" })).toBe(MENSAJES.sinConexion);
  expect(mensajeDeError(null)).toBe(MENSAJES.sinConexion);
  expect(mensajeDeError("invalid_credentials")).toBe(MENSAJES.sinConexion);
});

test("un error de red muestra el texto genérico, sin el mensaje crudo, y el foco va al botón", async () => {
  const mock = crearMock();
  mock.auth.signInWithPassword.mockRejectedValue(new TypeError("Failed to fetch"));
  await abrir(mock);
  completarLogin("ana@ejemplo.com", "secreta123");
  enviar();
  await waitFor(() => expect(within(alerta()).getByText(MENSAJES.sinConexion)).not.toBeNull());
  expect(screen.queryByText(/fetch/i)).toBeNull();
  expect(document.activeElement).toBe(botonEnviar());
});

test("el snackbar de error no se cierra solo y se cierra con su botón", async () => {
  const mock = crearMock();
  mock.auth.signInWithPassword.mockResolvedValue(conError({ code: "invalid_credentials" }));
  await abrir(mock);
  completarLogin("ana@ejemplo.com", "secreta123");
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  enviar();
  await vaciar();
  expect(within(alerta()).getByText(MENSAJES.credenciales)).not.toBeNull();

  act(() => vi.advanceTimersByTime(DURACION_EXITO_MS * 10));
  expect(within(alerta()).getByText(MENSAJES.credenciales)).not.toBeNull();

  fireEvent.click(within(alerta()).getByRole("button", { name: "Cerrar aviso" }));
  expect(alerta().textContent).toBe("");
  expect(panel()).not.toBeNull();
  expect(document.activeElement).toBe(botonEnviar());
});

// --- Resultado del envío ---

test("login exitoso: llama al cliente, cierra el panel, sin snackbar y con el foco en el avatar", async () => {
  const mock = crearMock();
  mock.auth.signInWithPassword.mockResolvedValue(conSesion("ana@ejemplo.com"));
  await abrir(mock);
  completarLogin(" ana@ejemplo.com ", "secreta123");
  enviar();

  const boton = await screen.findByRole("button", { name: "Cuenta de ana@ejemplo.com" });
  expect(mock.auth.signInWithPassword).toHaveBeenCalledWith({ email: "ana@ejemplo.com", password: "secreta123" });
  expect(mock.auth.signUp).not.toHaveBeenCalled();
  sinPanel();
  await waitFor(() => expect(document.activeElement).toBe(boton));
  expect(alerta().textContent).toBe("");
  expect(estado().textContent).toBe("");
});

test("login exitoso con SIGNED_IN antes de que resuelva: mismo resultado", async () => {
  const mock = crearMock();
  const pedido = diferida<unknown>();
  mock.auth.signInWithPassword.mockReturnValue(pedido.promesa);
  await abrir(mock);
  completarLogin("ana@ejemplo.com", "secreta123");
  enviar();

  mock.emitir("SIGNED_IN", sesionDe("ana@ejemplo.com"));
  expect(avatar("ana@ejemplo.com")).not.toBeNull();
  sinPanel();

  await act(async () => {
    pedido.resolver(conSesion("ana@ejemplo.com"));
  });
  await waitFor(() => expect(document.activeElement).toBe(avatar("ana@ejemplo.com")));
  sinPanel();
  expect(alerta().textContent).toBe("");
  expect(estado().textContent).toBe("");
});

test("signup con sesión: llama al cliente, cierra el panel, muestra el snackbar de éxito y el foco va al avatar", async () => {
  const mock = crearMock();
  mock.auth.signUp.mockResolvedValue(conSesion("beto@ejemplo.com"));
  await abrir(mock, "Crear cuenta");
  completarRegistro("beto@ejemplo.com", "otraclave1");
  enviar();

  await waitFor(() => expect(within(estado()).getByText(MENSAJES.cuentaCreada)).not.toBeNull());
  expect(mock.auth.signUp).toHaveBeenCalledWith({ email: "beto@ejemplo.com", password: "otraclave1" });
  expect(mock.auth.signInWithPassword).not.toHaveBeenCalled();
  sinPanel();
  expect(avatar("beto@ejemplo.com")).not.toBeNull();
  await waitFor(() => expect(document.activeElement).toBe(avatar("beto@ejemplo.com")));
  expect(alerta().textContent).toBe("");
});

test("signup sin sesión: muestra 'Cuenta creada. Ya podés iniciar sesión.' y no 'Ya iniciaste sesión'", async () => {
  expect(MENSAJES.cuentaCreadaSinSesion).toBe("Cuenta creada. Ya podés iniciar sesión.");
  const mock = crearMock();
  mock.auth.signUp.mockResolvedValue({ data: { session: null, user: { email: "c@ejemplo.com" } }, error: null });
  await abrir(mock, "Crear cuenta");
  completarRegistro("c@ejemplo.com", "otraclave1");
  enviar();
  await waitFor(() =>
    expect(within(estado()).getByText("Cuenta creada. Ya podés iniciar sesión.")).not.toBeNull(),
  );
  await waitFor(() => expect(botonEnviar().disabled).toBe(false));
  expect(mock.auth.signUp).toHaveBeenCalledTimes(1);
  expect(screen.queryByText(/Ya iniciaste sesión/)).toBeNull();
  expect(screen.queryByRole("button", { name: /^Cuenta de/ })).toBeNull();
});

test("login sin error y sin sesión: snackbar de error genérico y foco en el botón principal", async () => {
  const mock = crearMock();
  mock.auth.signInWithPassword.mockResolvedValue({ data: { session: null, user: null }, error: null });
  await abrir(mock);
  completarLogin("ana@ejemplo.com", "secreta123");
  enviar();
  await waitFor(() => expect(within(alerta()).getByText(MENSAJES.sinConexion)).not.toBeNull());
  expect(estado().textContent).toBe("");
  expect(panel()).not.toBeNull();
  expect(screen.queryByRole("button", { name: /^Cuenta de/ })).toBeNull();
  expect(botonEnviar().disabled).toBe(false);
  await waitFor(() => expect(document.activeElement).toBe(botonEnviar()));
});

// --- Snackbars ---

test("un solo snackbar a la vez: uno nuevo reemplaza al anterior", async () => {
  const mock = crearMock();
  mock.auth.signUp
    .mockResolvedValueOnce(conError({ code: "weak_password" }))
    .mockResolvedValueOnce(conError({ status: 429 }))
    .mockResolvedValueOnce(conSesion("beto@ejemplo.com"));
  await abrir(mock, "Crear cuenta");

  completarRegistro("beto@ejemplo.com", "otraclave1");
  enviar();
  await waitFor(() => expect(within(alerta()).getByText(MENSAJES.contraseniaDebil)).not.toBeNull());

  completarRegistro("beto@ejemplo.com", "otraclave2");
  enviar();
  await waitFor(() => expect(within(alerta()).getByText(MENSAJES.demasiadosIntentos)).not.toBeNull());
  expect(screen.queryByText(MENSAJES.contraseniaDebil)).toBeNull();
  expect(screen.getAllByRole("button", { name: "Cerrar aviso" })).toHaveLength(1);

  completarRegistro("beto@ejemplo.com", "otraclave3");
  enviar();
  await waitFor(() => expect(within(estado()).getByText(MENSAJES.cuentaCreada)).not.toBeNull());
  expect(alerta().textContent).toBe("");
  expect(screen.getAllByRole("button", { name: "Cerrar aviso" })).toHaveLength(1);
});

/** Crea una cuenta con timers falsos y deja visible el snackbar de éxito. */
async function snackbarDeExito() {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const mock = crearMock();
  mock.auth.signUp.mockResolvedValue(conSesion("beto@ejemplo.com"));
  render(<AuthPanel cliente={mock.cliente} />);
  await vaciar();
  fireEvent.click(botonAbrir());
  fireEvent.click(pestania("Crear cuenta"));
  completarRegistro("beto@ejemplo.com", "otraclave1");
  enviar();
  await vaciar();
  expect(within(estado()).getByText(MENSAJES.cuentaCreada)).not.toBeNull();
}

test("el snackbar de éxito se cierra a los 4 segundos", async () => {
  await snackbarDeExito();
  act(() => vi.advanceTimersByTime(DURACION_EXITO_MS - 1));
  expect(within(estado()).getByText(MENSAJES.cuentaCreada)).not.toBeNull();
  act(() => vi.advanceTimersByTime(1));
  expect(estado().textContent).toBe("");
});

test("el snackbar de éxito no se cierra con el mouse encima", async () => {
  await snackbarDeExito();
  const tarjeta = within(estado()).getByText(MENSAJES.cuentaCreada).parentElement!;
  fireEvent.mouseEnter(tarjeta);
  act(() => vi.advanceTimersByTime(DURACION_EXITO_MS * 3));
  expect(within(estado()).getByText(MENSAJES.cuentaCreada)).not.toBeNull();
  fireEvent.mouseLeave(tarjeta);
  act(() => vi.advanceTimersByTime(DURACION_EXITO_MS));
  expect(estado().textContent).toBe("");
});

test("el snackbar de éxito no se cierra con el foco encima", async () => {
  await snackbarDeExito();
  const cerrar = within(estado()).getByRole("button", { name: "Cerrar aviso" });
  act(() => cerrar.focus());
  act(() => vi.advanceTimersByTime(DURACION_EXITO_MS * 3));
  expect(within(estado()).getByText(MENSAJES.cuentaCreada)).not.toBeNull();
  act(() => cerrar.blur());
  act(() => vi.advanceTimersByTime(DURACION_EXITO_MS));
  expect(estado().textContent).toBe("");
});

test("el snackbar de éxito se cierra con su botón", async () => {
  await snackbarDeExito();
  fireEvent.click(within(estado()).getByRole("button", { name: "Cerrar aviso" }));
  expect(estado().textContent).toBe("");
});

// --- Sesión iniciada ---

test("con sesión la barra muestra un avatar con la inicial del email en mayúscula", async () => {
  await conSesionIniciada("dora@ejemplo.com");
  const boton = avatar("dora@ejemplo.com");
  expect(boton.textContent).toBe("D");
  expect(boton.getAttribute("aria-expanded")).toBe("false");
  expect(boton.className).toContain("rounded-full");
  expect(screen.queryByRole("button", { name: "Ingresar" })).toBeNull();
  expect(screen.queryByText("dora@ejemplo.com")).toBeNull();
});

test("el desplegable del avatar muestra el email y Cerrar sesión, sin role=menu", async () => {
  await conSesionIniciada();
  fireEvent.click(avatar("ana@ejemplo.com"));
  expect(avatar("ana@ejemplo.com").getAttribute("aria-expanded")).toBe("true");
  expect(screen.getByText("ana@ejemplo.com")).not.toBeNull();
  const cerrar = screen.getByRole("button", { name: "Cerrar sesión" });
  expect(cerrar.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  expect(screen.queryByRole("menu")).toBeNull();
  expect(screen.queryByRole("menuitem")).toBeNull();
});

test("el desplegable se cierra con Escape y con clic afuera, y el foco vuelve al avatar", async () => {
  await conSesionIniciada();
  fireEvent.click(avatar("ana@ejemplo.com"));
  act(() => screen.getByRole("button", { name: "Cerrar sesión" }).focus());
  fireEvent.keyDown(document.body, { key: "Escape" });
  expect(screen.queryByRole("button", { name: "Cerrar sesión" })).toBeNull();
  expect(avatar("ana@ejemplo.com").getAttribute("aria-expanded")).toBe("false");
  expect(document.activeElement).toBe(avatar("ana@ejemplo.com"));

  fireEvent.click(avatar("ana@ejemplo.com"));
  act(() => screen.getByRole("button", { name: "Cerrar sesión" }).focus());
  clicAfuera();
  expect(screen.queryByRole("button", { name: "Cerrar sesión" })).toBeNull();
  expect(document.activeElement).toBe(avatar("ana@ejemplo.com"));
});

test("Cerrar sesión pide confirmación en el desplegable; Cancelar no cierra la sesión", async () => {
  const confirmar = vi.spyOn(window, "confirm");
  const alertar = vi.spyOn(window, "alert");
  const mock = await conSesionIniciada();
  fireEvent.click(avatar("ana@ejemplo.com"));
  fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));

  expect(screen.getByText("¿Cerrar sesión?")).not.toBeNull();
  const cancelar = screen.getByRole("button", { name: "Cancelar" });
  expect(screen.getByRole("button", { name: "Cerrar sesión" })).not.toBeNull();
  await waitFor(() => expect(document.activeElement).toBe(cancelar));
  // El clic en el paso de confirmación cuenta como adentro: el desplegable sigue abierto.
  expect(avatar("ana@ejemplo.com").getAttribute("aria-expanded")).toBe("true");

  fireEvent.click(cancelar);
  expect(screen.queryByText("¿Cerrar sesión?")).toBeNull();
  expect(mock.auth.signOut).not.toHaveBeenCalled();
  expect(avatar("ana@ejemplo.com")).not.toBeNull();
  expect(confirmar).not.toHaveBeenCalled();
  expect(alertar).not.toHaveBeenCalled();
});

test("al confirmar el cierre de sesión, vuelve Ingresar con el foco", async () => {
  const mock = await conSesionIniciada();
  fireEvent.click(avatar("ana@ejemplo.com"));
  fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));
  fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));

  await waitFor(() => expect(document.activeElement).toBe(botonAbrir()));
  expect(mock.auth.signOut).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("button", { name: /^Cuenta de/ })).toBeNull();
});

test("cerrar sesión resetea todo: email, contraseña, errores y pestaña", async () => {
  const mock = await abrir(crearMock(), "Crear cuenta");
  completarRegistro("beto@", "abc");
  enviar();
  expect(screen.getByText(MENSAJES.emailInvalido)).not.toBeNull();

  mock.emitir("SIGNED_IN", sesionDe("beto@ejemplo.com"));
  fireEvent.click(avatar("beto@ejemplo.com"));
  fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));
  fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));
  await waitFor(() => expect(document.activeElement).toBe(botonAbrir()));

  fireEvent.click(botonAbrir());
  expect(pestania("Iniciar sesión").getAttribute("aria-selected")).toBe("true");
  expect(campo("Email").value).toBe("");
  expect(campo("Contraseña").value).toBe("");
  expect(screen.queryByText(MENSAJES.emailInvalido)).toBeNull();
});

test.each([
  ["devuelve error", (m: ReturnType<typeof crearMock>) => m.auth.signOut.mockResolvedValue({ error: { status: 500 } })],
  ["rechaza", (m: ReturnType<typeof crearMock>) => m.auth.signOut.mockRejectedValue(new TypeError("Failed to fetch"))],
])("si signOut %s: snackbar de error y la sesión sigue activa", async (_caso, preparar) => {
  const mock = crearMock(sesionDe("ana@ejemplo.com"));
  preparar(mock);
  await conSesionIniciada("ana@ejemplo.com", mock);
  fireEvent.click(avatar("ana@ejemplo.com"));
  fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));
  fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));

  await waitFor(() => expect(within(alerta()).getByText(MENSAJES.logoutFallido)).not.toBeNull());
  expect(avatar("ana@ejemplo.com")).not.toBeNull();
  expect(screen.queryByRole("button", { name: "Ingresar" })).toBeNull();
  expect(screen.queryByText(/fetch/i)).toBeNull();
  const reintentar = screen.getByRole("button", { name: "Cerrar sesión" }) as HTMLButtonElement;
  expect(reintentar.disabled).toBe(false);
  await waitFor(() => expect(document.activeElement).toBe(reintentar));
});

test("recupera la sesión guardada al recargar", async () => {
  const mock = await conSesionIniciada();
  expect(mock.auth.getSession).toHaveBeenCalled();
});

test("la sesión guardada (getSession o INITIAL_SESSION) no borra lo tipeado", async () => {
  const mock = crearMock();
  const sesionGuardada = diferida<unknown>();
  mock.auth.getSession.mockReturnValue(sesionGuardada.promesa);
  render(<AuthPanel cliente={mock.cliente} />);
  fireEvent.click(botonAbrir());
  fireEvent.click(pestania("Crear cuenta"));
  completarRegistro("ana@ejemplo.com", "secreta123");

  mock.emitir("INITIAL_SESSION", null);
  await act(async () => {
    sesionGuardada.resolver({ data: { session: null }, error: null });
  });
  expect(panel()).not.toBeNull();
  expect(pestania("Crear cuenta").getAttribute("aria-selected")).toBe("true");
  expect(campo("Email").value).toBe("ana@ejemplo.com");
  expect(campo("Contraseña").value).toBe("secreta123");
  expect(campo("Confirmar contraseña").value).toBe("secreta123");
});

test("una sesión guardada que llega tarde muestra el avatar; salir después sí resetea todo", async () => {
  const mock = crearMock();
  const sesionGuardada = diferida<unknown>();
  mock.auth.getSession.mockReturnValue(sesionGuardada.promesa);
  render(<AuthPanel cliente={mock.cliente} />);
  fireEvent.click(botonAbrir());
  fireEvent.click(pestania("Crear cuenta"));
  completarRegistro("ana@ejemplo.com", "secreta123");

  await act(async () => {
    sesionGuardada.resolver({ data: { session: sesionDe("ana@ejemplo.com") }, error: null });
  });
  expect(avatar("ana@ejemplo.com")).not.toBeNull();
  sinPanel();
  // Un INITIAL_SESSION repetido del mismo usuario no cambia nada.
  mock.emitir("INITIAL_SESSION", sesionDe("ana@ejemplo.com"));
  expect(avatar("ana@ejemplo.com")).not.toBeNull();

  mock.emitir("SIGNED_OUT", null);
  expect(botonAbrir()).not.toBeNull();
  sinPanel();
  fireEvent.click(botonAbrir());
  expect(pestania("Iniciar sesión").getAttribute("aria-selected")).toBe("true");
  expect(campo("Email").value).toBe("");
  expect(campo("Contraseña").value).toBe("");
});

test("se actualiza con onAuthStateChange y se desuscribe al desmontar", async () => {
  const mock = crearMock();
  const { unmount } = render(<AuthPanel cliente={mock.cliente} />);
  await waitFor(() => expect(mock.auth.getSession).toHaveBeenCalled());

  fireEvent.click(botonAbrir());
  mock.emitir("SIGNED_IN", sesionDe("dora@ejemplo.com"));
  expect(avatar("dora@ejemplo.com")).not.toBeNull();
  sinPanel();

  mock.emitir("SIGNED_OUT", null);
  expect(screen.queryByRole("button", { name: /^Cuenta de/ })).toBeNull();
  expect(botonAbrir()).not.toBeNull();
  sinPanel();

  unmount();
  expect(mock.unsubscribe).toHaveBeenCalledTimes(1);
});

// --- Restricciones: storage y consola ---

test("no escribe datos propios en localStorage ni en sessionStorage", async () => {
  const setItem = vi.spyOn(Storage.prototype, "setItem");
  const mock = crearMock();
  mock.auth.signInWithPassword
    .mockResolvedValueOnce(conError({ code: "invalid_credentials" }))
    .mockResolvedValueOnce(conSesion("ana@ejemplo.com"));
  await abrir(mock);
  completarLogin("ana@ejemplo.com", "secreta123");
  enviar();
  await waitFor(() => expect(within(alerta()).getByText(MENSAJES.credenciales)).not.toBeNull());
  escribir("Contraseña", "secreta124");
  enviar();
  fireEvent.click(await screen.findByRole("button", { name: "Cuenta de ana@ejemplo.com" }));
  fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));
  fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));
  await waitFor(() => expect(document.activeElement).toBe(botonAbrir()));

  expect(setItem).not.toHaveBeenCalled();
  expect(localStorage.length).toBe(0);
  expect(sessionStorage.length).toBe(0);
});

test("nunca loguea el email ni la contraseña en la consola", async () => {
  const metodos = ["log", "info", "warn", "error", "debug"] as const;
  const espias = metodos.map((m) => vi.spyOn(console, m));
  const email = "secreto.usuario@ejemplo.com";
  const clave = "ClaveMuySecreta987";

  const mock = crearMock();
  mock.auth.signUp.mockResolvedValueOnce(conError({ code: "email_exists" }));
  mock.auth.signInWithPassword
    .mockRejectedValueOnce(new TypeError("Failed to fetch"))
    .mockResolvedValueOnce(conSesion(email));
  mock.auth.signOut.mockResolvedValueOnce({ error: { status: 500 } });
  await abrir(mock, "Crear cuenta");
  completarRegistro(email, clave);
  enviar();
  await waitFor(() => expect(within(alerta()).getByText(MENSAJES.yaExiste)).not.toBeNull());

  fireEvent.click(pestania("Iniciar sesión"));
  completarLogin(email, clave);
  enviar();
  await waitFor(() => expect(within(alerta()).getByText(MENSAJES.sinConexion)).not.toBeNull());
  enviar();
  fireEvent.click(await screen.findByRole("button", { name: `Cuenta de ${email}` }));
  fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));
  fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));
  await waitFor(() => expect(within(alerta()).getByText(MENSAJES.logoutFallido)).not.toBeNull());

  for (const espia of espias) {
    for (const llamada of espia.mock.calls) {
      const texto = llamada.map((a) => String(a)).join(" ");
      expect(texto).not.toContain(email);
      expect(texto).not.toContain(clave);
    }
  }
});

// --- Gym Tracker con sesión ---

test("el Gym Tracker se renderiza y funciona con sesión iniciada", async () => {
  const mock = crearMock(sesionDe("ana@ejemplo.com"));
  render(<App clienteAuth={mock.cliente} ahora={() => new Date(2026, 10, 28, 22, 15)} />);
  const barra = screen.getByRole("banner");
  expect(await within(barra).findByRole("button", { name: "Cuenta de ana@ejemplo.com" })).not.toBeNull();
  expect(within(barra).queryByRole("button", { name: "Cerrar sesión" })).toBeNull();

  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Gym Tracker");
  escribir("Ejercicio", "Press banca");
  escribir("Series", "4");
  escribir("Repeticiones", "8");
  escribir("Peso (kg)", "60");
  fireEvent.click(screen.getByRole("button", { name: "Agregar" }));
  expect(screen.getByRole("list", { name: "Registros" }).textContent).toContain("Press banca");
});
