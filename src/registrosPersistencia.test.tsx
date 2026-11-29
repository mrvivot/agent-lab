// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import SeriesForm, { type Registro } from "./SeriesForm";
import App from "./App";
import { CLAVE_REGISTROS, cargarRegistros } from "./registrosPersistencia";

beforeEach(() => localStorage.clear());
afterEach(cleanup);

const lista = () => screen.getByRole("list", { name: "Registros" });

function agregarRegistro(ejercicio: string, series: string, repeticiones: string, peso: string) {
  fireEvent.change(screen.getByLabelText("Ejercicio"), { target: { value: ejercicio } });
  fireEvent.change(screen.getByLabelText("Series"), { target: { value: series } });
  fireEvent.change(screen.getByLabelText("Repeticiones"), { target: { value: repeticiones } });
  fireEvent.change(screen.getByLabelText("Peso (kg)"), { target: { value: peso } });
  fireEvent.click(screen.getByRole("button", { name: "Agregar" }));
}

const guardados = (): Registro[] => JSON.parse(localStorage.getItem(CLAVE_REGISTROS) ?? "null");

// Sábado 28/11/2026 a las 22:15, hora local.
const AHORA = () => new Date(2026, 10, 28, 22, 15);

test("guarda la lista completa en localStorage cada vez que se agrega un registro", () => {
  render(<SeriesForm ahora={AHORA} />);

  agregarRegistro("Sentadilla", "4", "8", "82.5");
  expect(guardados()).toEqual([
    { id: 1, ejercicio: "Sentadilla", series: 4, repeticiones: 8, peso: 82.5, fecha: "2026-11-28" },
  ]);

  agregarRegistro("Remo", "3", "12", "40");
  expect(guardados()).toEqual([
    { id: 1, ejercicio: "Sentadilla", series: 4, repeticiones: 8, peso: 82.5, fecha: "2026-11-28" },
    { id: 2, ejercicio: "Remo", series: 3, repeticiones: 12, peso: 40, fecha: "2026-11-28" },
  ]);
});

test("no guarda nada si el registro es inválido", () => {
  render(<SeriesForm ahora={AHORA} />);
  agregarRegistro("", "3", "10", "50");
  expect(localStorage.getItem(CLAVE_REGISTROS)).toBeNull();
});

test("al montar carga y muestra los registros guardados en localStorage", () => {
  const previos: Registro[] = [
    { id: 1, ejercicio: "Press banca", series: 3, repeticiones: 10, peso: 60 },
    { id: 2, ejercicio: "Dominadas", series: 4, repeticiones: 6, peso: 0 },
  ];
  localStorage.setItem(CLAVE_REGISTROS, JSON.stringify(previos));

  render(<App ahora={AHORA} />);

  const items = within(lista()).getAllByRole("listitem");
  expect(items).toHaveLength(2);
  expect(items[0].textContent).toContain("Press banca");
  expect(items[0].textContent).toContain("60 kg");
  expect(items[1].textContent).toContain("Dominadas");
});

test("los registros sobreviven a desmontar y volver a montar (recarga)", () => {
  const { unmount } = render(<App ahora={AHORA} />);
  agregarRegistro("Peso muerto", "5", "5", "100");
  unmount();

  render(<App ahora={AHORA} />);
  const items = within(lista()).getAllByRole("listitem");
  expect(items).toHaveLength(1);
  expect(items[0].textContent).toContain("Peso muerto");
});

test("tras cargar registros, los nuevos no repiten id y se agregan al final", () => {
  localStorage.setItem(
    CLAVE_REGISTROS,
    JSON.stringify([{ id: 7, ejercicio: "Curl", series: 3, repeticiones: 12, peso: 15 }]),
  );
  render(<SeriesForm ahora={AHORA} />);
  agregarRegistro("Fondos", "3", "10", "0");

  expect(guardados().map((r) => r.id)).toEqual([7, 8]);
  expect(within(lista()).getAllByRole("listitem")).toHaveLength(2);
});

test("con localStorage vacío arranca con la lista vacía", () => {
  render(<App ahora={AHORA} />);
  expect(within(lista()).queryAllByRole("listitem")).toHaveLength(0);
});

test.each([
  ["JSON inválido", "{esto no es json"],
  ["un objeto en vez de lista", JSON.stringify({ id: 1 })],
  ["null", "null"],
  ["elementos con formato incorrecto", JSON.stringify([{ id: 1, ejercicio: 42 }])],
  [
    "valores numéricos inválidos",
    JSON.stringify([{ id: 1, ejercicio: "Sentadilla", series: -3, repeticiones: 8, peso: 50 }]),
  ],
])("con datos corruptos (%s) arranca con la lista vacía sin romperse", (_, crudo) => {
  localStorage.setItem(CLAVE_REGISTROS, crudo);
  render(<App ahora={AHORA} />);

  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Gym Tracker");
  expect(within(lista()).queryAllByRole("listitem")).toHaveLength(0);

  agregarRegistro("Sentadilla", "4", "8", "80");
  expect(within(lista()).getAllByRole("listitem")).toHaveLength(1);
  expect(guardados()).toHaveLength(1);
});

test("con registros válidos y uno inválido descarta solo el inválido y conserva los demás", () => {
  const validos = [
    { id: 1, ejercicio: "Press banca", series: 3, repeticiones: 10, peso: 60 },
    { id: 3, ejercicio: "Remo", series: 3, repeticiones: 12, peso: 40, fecha: "2026-11-27" },
  ];
  const invalido = { id: 2, ejercicio: "Dominadas", series: -4, repeticiones: 6, peso: 0 };
  localStorage.setItem(CLAVE_REGISTROS, JSON.stringify([validos[0], invalido, validos[1]]));

  expect(cargarRegistros()).toEqual(validos);

  render(<SeriesForm ahora={AHORA} />);
  const items = within(lista()).getAllByRole("listitem");
  expect(items).toHaveLength(2);
  expect(items.some((li) => li.textContent?.includes("Dominadas"))).toBe(false);
});

describe("migración de registros sin fecha", () => {
  const viejos = [
    { id: 1, ejercicio: "Press banca", series: 3, repeticiones: 10, peso: 60 },
    { id: 2, ejercicio: "Dominadas", series: 4, repeticiones: 6, peso: 0 },
  ];

  test("cargarRegistros conserva los registros sin fecha tal cual, sin inventarles una", () => {
    localStorage.setItem(CLAVE_REGISTROS, JSON.stringify(viejos));
    expect(cargarRegistros()).toEqual(viejos);
    expect(cargarRegistros().every((r) => !("fecha" in r))).toBe(true);
  });

  test("mezcla de registros con y sin fecha carga todos", () => {
    const mezcla = [...viejos, { id: 3, ejercicio: "Remo", series: 3, repeticiones: 12, peso: 40, fecha: "2026-11-27" }];
    localStorage.setItem(CLAVE_REGISTROS, JSON.stringify(mezcla));
    expect(cargarRegistros()).toEqual(mezcla);
  });

  test.each([
    ["formato incorrecto", "28/11/2026"],
    ["día inexistente", "2026-02-30"],
    ["no es string", 20261128],
    ["null", null],
  ])("una fecha inválida (%s) se descarta y el registro se conserva sin fecha", (_, fecha) => {
    localStorage.setItem(
      CLAVE_REGISTROS,
      JSON.stringify([{ id: 1, ejercicio: "Curl", series: 3, repeticiones: 12, peso: 15, fecha }]),
    );
    expect(cargarRegistros()).toEqual([
      { id: 1, ejercicio: "Curl", series: 3, repeticiones: 12, peso: 15 },
    ]);
  });

  test("los datos viejos se muestran en 'Sin fecha' y las series nuevas en 'Hoy'", () => {
    localStorage.setItem(CLAVE_REGISTROS, JSON.stringify(viejos));
    render(<SeriesForm ahora={AHORA} />);
    agregarRegistro("Sentadilla", "4", "8", "80");

    const titulos = within(lista()).getAllByRole("heading").map((h) => h.textContent);
    expect(titulos).toEqual(["Hoy", "Sin fecha"]);
    expect(guardados()).toEqual([
      ...viejos,
      { id: 3, ejercicio: "Sentadilla", series: 4, repeticiones: 8, peso: 80, fecha: "2026-11-28" },
    ]);
  });

  test("guardar después de migrar no les agrega fecha a los registros viejos", () => {
    localStorage.setItem(CLAVE_REGISTROS, JSON.stringify(viejos));
    render(<SeriesForm ahora={AHORA} />);
    fireEvent.click(within(lista()).getByRole("button", { name: /eliminar dominadas/i }));
    expect(guardados()).toEqual([viejos[0]]);
  });
});
