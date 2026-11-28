// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import SeriesForm from "./SeriesForm";

beforeEach(() => localStorage.clear());
afterEach(cleanup);

function completar(valores: {
  ejercicio?: string;
  series?: string;
  repeticiones?: string;
  peso?: string;
}) {
  const campos: Array<[string, string | undefined]> = [
    ["Ejercicio", valores.ejercicio],
    ["Series", valores.series],
    ["Repeticiones", valores.repeticiones],
    ["Peso (kg)", valores.peso],
  ];
  for (const [label, valor] of campos) {
    if (valor !== undefined) {
      fireEvent.change(screen.getByLabelText(label), { target: { value: valor } });
    }
  }
}

const agregar = () => fireEvent.click(screen.getByRole("button", { name: "Agregar" }));
const lista = () => screen.getByRole("list", { name: "Registros" });
const mensajeVacio = () => screen.queryByText(/agregá la primera/i);

function esperarEstadoVacio() {
  expect(mensajeVacio()).not.toBeNull();
  expect(mensajeVacio()?.textContent?.trim()).toBe("Todavía no cargaste ninguna serie. ¡Agregá la primera!");
  expect(within(lista()).queryAllByRole("listitem")).toHaveLength(0);
  expect(screen.queryByLabelText("Volumen total")).toBeNull();
  expect(screen.queryByLabelText("Mejor serie")).toBeNull();
}

test("agrega un registro válido a la lista con todos sus datos", () => {
  render(<SeriesForm />);
  completar({ ejercicio: "Sentadilla", series: "4", repeticiones: "8", peso: "82.5" });
  agregar();

  const items = within(lista()).getAllByRole("listitem");
  expect(items).toHaveLength(1);
  expect(items[0].textContent).toContain("Sentadilla");
  expect(items[0].textContent).toContain("4 series");
  expect(items[0].textContent).toContain("8 reps");
  expect(items[0].textContent).toContain("82.5 kg");
  expect(screen.queryByRole("alert")).toBeNull();
});

test("acepta 0 como valor válido", () => {
  render(<SeriesForm />);
  completar({ ejercicio: "Dominadas", series: "3", repeticiones: "10", peso: "0" });
  agregar();
  expect(within(lista()).getAllByRole("listitem")).toHaveLength(1);
});

test("muestra error y no agrega si el ejercicio está vacío", () => {
  render(<SeriesForm />);
  completar({ ejercicio: "   ", series: "3", repeticiones: "10", peso: "50" });
  agregar();
  expect(screen.getByRole("alert").textContent).toMatch(/ejercicio/i);
  esperarEstadoVacio();
});

test.each([
  ["series vacío", { series: "", repeticiones: "10", peso: "50" }],
  ["series negativo", { series: "-1", repeticiones: "10", peso: "50" }],
  ["series no entero", { series: "2.5", repeticiones: "10", peso: "50" }],
  ["repeticiones no entero", { series: "3", repeticiones: "1.5", peso: "50" }],
  ["peso negativo", { series: "3", repeticiones: "10", peso: "-5" }],
  ["peso vacío", { series: "3", repeticiones: "10", peso: "" }],
])("muestra error y no agrega con %s", (_, valores) => {
  render(<SeriesForm />);
  completar({ ejercicio: "Press banca", ...valores });
  agregar();
  expect(screen.getByRole("alert")).toBeTruthy();
  esperarEstadoVacio();
});

test("limpia el formulario después de agregar", () => {
  render(<SeriesForm />);
  completar({ ejercicio: "Peso muerto", series: "5", repeticiones: "5", peso: "100" });
  agregar();

  for (const label of ["Ejercicio", "Series", "Repeticiones", "Peso (kg)"]) {
    expect((screen.getByLabelText(label) as HTMLInputElement).value).toBe("");
  }
});

test("el error desaparece tras un alta correcta", () => {
  render(<SeriesForm />);
  agregar();
  expect(screen.getByRole("alert")).toBeTruthy();
  completar({ ejercicio: "Remo", series: "3", repeticiones: "12", peso: "40" });
  agregar();
  expect(screen.queryByRole("alert")).toBeNull();
  expect(within(lista()).getAllByRole("listitem")).toHaveLength(1);
});

const volumen = () => screen.getByLabelText("Volumen total");

test("muestra el volumen total debajo de la lista (3 × 10 × 50 kg = 1.500 kg)", () => {
  render(<SeriesForm />);
  completar({ ejercicio: "Sentadilla", series: "3", repeticiones: "10", peso: "50" });
  agregar();
  expect(volumen().textContent).toContain("1.500 kg");
});

test("el volumen total se actualiza al agregar una serie", () => {
  render(<SeriesForm />);
  completar({ ejercicio: "Sentadilla", series: "3", repeticiones: "10", peso: "50" });
  agregar();
  completar({ ejercicio: "Press banca", series: "2", repeticiones: "5", peso: "60" });
  agregar();
  expect(volumen().textContent).toContain("2.100 kg");
});

test("sin series muestra el mensaje de estado vacío, sin registros ni volumen", () => {
  render(<SeriesForm />);
  esperarEstadoVacio();
});

test("al agregar la primera serie desaparece el mensaje y aparecen lista y volumen", () => {
  render(<SeriesForm />);
  esperarEstadoVacio();
  completar({ ejercicio: "Sentadilla", series: "3", repeticiones: "10", peso: "50" });
  agregar();
  expect(mensajeVacio()).toBeNull();
  expect(within(lista()).getAllByRole("listitem")).toHaveLength(1);
  expect(volumen().textContent).toContain("1.500 kg");
});

test("con series guardadas no muestra el mensaje de estado vacío", () => {
  render(<SeriesForm />);
  completar({ ejercicio: "Remo", series: "3", repeticiones: "12", peso: "40" });
  agregar();
  cleanup();
  render(<SeriesForm />);
  expect(mensajeVacio()).toBeNull();
  expect(within(lista()).getAllByRole("listitem")).toHaveLength(1);
  expect(volumen()).toBeTruthy();
});

function errorDelCampo(label: string): string | null {
  const input = screen.getByLabelText(label);
  if (input.getAttribute("aria-invalid") !== "true") return null;
  const id = input.getAttribute("aria-describedby");
  return id ? (document.getElementById(id)?.textContent ?? null) : null;
}

test("con repeticiones en 0 no guarda y muestra el error junto al campo", () => {
  render(<SeriesForm />);
  completar({ ejercicio: "Sentadilla", series: "3", repeticiones: "0", peso: "50" });
  agregar();
  expect(errorDelCampo("Repeticiones")).toMatch(/repeticiones.*≥ 1/i);
  expect(errorDelCampo("Peso (kg)")).toBeNull();
  expect(errorDelCampo("Series")).toBeNull();
  expect(screen.getByRole("alert").textContent).toContain("Repeticiones");
  esperarEstadoVacio();
});

test("con peso negativo no guarda y muestra el error junto al campo", () => {
  render(<SeriesForm />);
  completar({ ejercicio: "Sentadilla", series: "3", repeticiones: "10", peso: "-5" });
  agregar();
  expect(errorDelCampo("Peso (kg)")).toMatch(/peso.*≥ 0/i);
  expect(errorDelCampo("Repeticiones")).toBeNull();
  expect(screen.getByRole("alert").textContent).toContain("Peso (kg)");
  esperarEstadoVacio();
});

test("muestra un error por cada campo inválido a la vez", () => {
  render(<SeriesForm />);
  completar({ ejercicio: "Sentadilla", series: "3", repeticiones: "0", peso: "-1" });
  agregar();
  expect(errorDelCampo("Repeticiones")).not.toBeNull();
  expect(errorDelCampo("Peso (kg)")).not.toBeNull();
  expect(errorDelCampo("Ejercicio")).toBeNull();
  esperarEstadoVacio();
});

test("con 1 repetición y peso 0 se guarda como antes", () => {
  render(<SeriesForm />);
  completar({ ejercicio: "Dominadas", series: "1", repeticiones: "1", peso: "0" });
  agregar();
  expect(within(lista()).getAllByRole("listitem")).toHaveLength(1);
  expect(errorDelCampo("Repeticiones")).toBeNull();
  expect(errorDelCampo("Peso (kg)")).toBeNull();
  expect(screen.queryByRole("alert")).toBeNull();
});

test("los errores por campo desaparecen tras un alta correcta", () => {
  render(<SeriesForm />);
  completar({ ejercicio: "Remo", series: "3", repeticiones: "0", peso: "40" });
  agregar();
  expect(errorDelCampo("Repeticiones")).not.toBeNull();
  completar({ repeticiones: "12" });
  agregar();
  expect(errorDelCampo("Repeticiones")).toBeNull();
  expect(document.getElementById("error-repeticiones")).toBeNull();
  expect(within(lista()).getAllByRole("listitem")).toHaveLength(1);
});

const botonEliminar = (nombre: RegExp) =>
  within(lista()).getByRole("button", { name: nombre });

function cargarDos() {
  completar({ ejercicio: "Sentadilla", series: "3", repeticiones: "10", peso: "50" });
  agregar();
  completar({ ejercicio: "Press banca", series: "2", repeticiones: "5", peso: "60" });
  agregar();
}

test("cada serie tiene un botón de eliminar con nombre accesible que la identifica", () => {
  render(<SeriesForm />);
  cargarDos();
  expect(botonEliminar(/eliminar sentadilla/i)).toBeTruthy();
  expect(botonEliminar(/eliminar press banca/i)).toBeTruthy();
});

test("con 2 series, eliminar una deja 1 y recalcula el volumen", () => {
  render(<SeriesForm />);
  cargarDos();
  expect(volumen().textContent).toContain("2.100 kg");
  fireEvent.click(botonEliminar(/eliminar sentadilla/i));
  const items = within(lista()).getAllByRole("listitem");
  expect(items).toHaveLength(1);
  expect(items[0].textContent).toContain("Press banca");
  expect(volumen().textContent).toContain("600 kg");
});

test("eliminar la última serie muestra el estado vacío", () => {
  render(<SeriesForm />);
  completar({ ejercicio: "Remo", series: "3", repeticiones: "12", peso: "40" });
  agregar();
  fireEvent.click(botonEliminar(/eliminar remo/i));
  esperarEstadoVacio();
});

test("después de recargar, la serie eliminada no aparece", () => {
  render(<SeriesForm />);
  cargarDos();
  fireEvent.click(botonEliminar(/eliminar sentadilla/i));
  cleanup();
  render(<SeriesForm />);
  const items = within(lista()).getAllByRole("listitem");
  expect(items).toHaveLength(1);
  expect(items[0].textContent).toContain("Press banca");
  expect(lista().textContent).not.toContain("Sentadilla");
});

test("eliminar todas y recargar mantiene el estado vacío", () => {
  render(<SeriesForm />);
  completar({ ejercicio: "Remo", series: "3", repeticiones: "12", peso: "40" });
  agregar();
  fireEvent.click(botonEliminar(/eliminar remo/i));
  cleanup();
  render(<SeriesForm />);
  esperarEstadoVacio();
});

const mejor = () => screen.getByLabelText("Mejor serie");

function cargar(ejercicio: string, repeticiones: string, peso: string) {
  completar({ ejercicio, series: "1", repeticiones, peso });
  agregar();
}

test("con 50 kg × 10 y 60 kg × 5 muestra «Mejor serie: 60 kg × 5» debajo del volumen", () => {
  render(<SeriesForm />);
  cargar("Sentadilla", "10", "50");
  cargar("Sentadilla", "5", "60");
  expect(mejor().textContent).toBe("Mejor serie: 60 kg × 5");
  expect(
    volumen().compareDocumentPosition(mejor()) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
});

test("con empate de peso muestra la de más repeticiones (60 kg × 8)", () => {
  render(<SeriesForm />);
  cargar("Press banca", "5", "60");
  cargar("Press banca", "8", "60");
  expect(mejor().textContent).toBe("Mejor serie: 60 kg × 8");
});

test("la mejor serie se actualiza al agregar y al eliminar", () => {
  render(<SeriesForm />);
  cargar("Sentadilla", "10", "50");
  expect(mejor().textContent).toBe("Mejor serie: 50 kg × 10");
  cargar("Peso muerto", "5", "60");
  expect(mejor().textContent).toBe("Mejor serie: 60 kg × 5");
  fireEvent.click(botonEliminar(/eliminar peso muerto/i));
  expect(mejor().textContent).toBe("Mejor serie: 50 kg × 10");
  fireEvent.click(botonEliminar(/eliminar sentadilla/i));
  esperarEstadoVacio();
});
