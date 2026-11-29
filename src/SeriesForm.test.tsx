// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import SeriesForm, { type Registro } from "./SeriesForm";
import { CLAVE_REGISTROS } from "./registrosPersistencia";

beforeEach(() => localStorage.clear());
afterEach(cleanup);

// Sábado 28/11/2026 a las 22:15, hora local. Ningún test depende del reloj real.
const AHORA = () => new Date(2026, 10, 28, 22, 15);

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
  expect(screen.queryByTestId("encabezados-registros")).toBeNull();
  expect(screen.queryByLabelText("Volumen total")).toBeNull();
  expect(screen.queryByLabelText("Mejor serie")).toBeNull();
}

test("agrega un registro válido a la lista con todos sus datos", () => {
  render(<SeriesForm ahora={AHORA} />);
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
  render(<SeriesForm ahora={AHORA} />);
  completar({ ejercicio: "Dominadas", series: "3", repeticiones: "10", peso: "0" });
  agregar();
  expect(within(lista()).getAllByRole("listitem")).toHaveLength(1);
});

test("muestra error y no agrega si el ejercicio está vacío", () => {
  render(<SeriesForm ahora={AHORA} />);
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
  render(<SeriesForm ahora={AHORA} />);
  completar({ ejercicio: "Press banca", ...valores });
  agregar();
  expect(screen.getByRole("alert")).toBeTruthy();
  esperarEstadoVacio();
});

test("limpia el formulario después de agregar", () => {
  render(<SeriesForm ahora={AHORA} />);
  completar({ ejercicio: "Peso muerto", series: "5", repeticiones: "5", peso: "100" });
  agregar();

  for (const label of ["Ejercicio", "Series", "Repeticiones", "Peso (kg)"]) {
    expect((screen.getByLabelText(label) as HTMLInputElement).value).toBe("");
  }
});

test("el error desaparece tras un alta correcta", () => {
  render(<SeriesForm ahora={AHORA} />);
  agregar();
  expect(screen.getByRole("alert")).toBeTruthy();
  completar({ ejercicio: "Remo", series: "3", repeticiones: "12", peso: "40" });
  agregar();
  expect(screen.queryByRole("alert")).toBeNull();
  expect(within(lista()).getAllByRole("listitem")).toHaveLength(1);
});

const volumen = () => screen.getByLabelText("Volumen total");

test("muestra el volumen total debajo de la lista (3 × 10 × 50 kg = 1.500 kg)", () => {
  render(<SeriesForm ahora={AHORA} />);
  completar({ ejercicio: "Sentadilla", series: "3", repeticiones: "10", peso: "50" });
  agregar();
  expect(volumen().textContent).toContain("1.500 kg");
});

test("el volumen total se actualiza al agregar una serie", () => {
  render(<SeriesForm ahora={AHORA} />);
  completar({ ejercicio: "Sentadilla", series: "3", repeticiones: "10", peso: "50" });
  agregar();
  completar({ ejercicio: "Press banca", series: "2", repeticiones: "5", peso: "60" });
  agregar();
  expect(volumen().textContent).toContain("2.100 kg");
});

test("sin series muestra el mensaje de estado vacío, sin registros ni volumen", () => {
  render(<SeriesForm ahora={AHORA} />);
  esperarEstadoVacio();
});

test("al agregar la primera serie desaparece el mensaje y aparecen lista y volumen", () => {
  render(<SeriesForm ahora={AHORA} />);
  esperarEstadoVacio();
  completar({ ejercicio: "Sentadilla", series: "3", repeticiones: "10", peso: "50" });
  agregar();
  expect(mensajeVacio()).toBeNull();
  expect(within(lista()).getAllByRole("listitem")).toHaveLength(1);
  expect(volumen().textContent).toContain("1.500 kg");
});

test("con series guardadas no muestra el mensaje de estado vacío", () => {
  render(<SeriesForm ahora={AHORA} />);
  completar({ ejercicio: "Remo", series: "3", repeticiones: "12", peso: "40" });
  agregar();
  cleanup();
  render(<SeriesForm ahora={AHORA} />);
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
  render(<SeriesForm ahora={AHORA} />);
  completar({ ejercicio: "Sentadilla", series: "3", repeticiones: "0", peso: "50" });
  agregar();
  expect(errorDelCampo("Repeticiones")).toMatch(/repeticiones.*≥ 1/i);
  expect(errorDelCampo("Peso (kg)")).toBeNull();
  expect(errorDelCampo("Series")).toBeNull();
  expect(screen.getByRole("alert").textContent).toContain("Repeticiones");
  esperarEstadoVacio();
});

test("con peso negativo no guarda y muestra el error junto al campo", () => {
  render(<SeriesForm ahora={AHORA} />);
  completar({ ejercicio: "Sentadilla", series: "3", repeticiones: "10", peso: "-5" });
  agregar();
  expect(errorDelCampo("Peso (kg)")).toMatch(/peso.*≥ 0/i);
  expect(errorDelCampo("Repeticiones")).toBeNull();
  expect(screen.getByRole("alert").textContent).toContain("Peso (kg)");
  esperarEstadoVacio();
});

test("muestra un error por cada campo inválido a la vez", () => {
  render(<SeriesForm ahora={AHORA} />);
  completar({ ejercicio: "Sentadilla", series: "3", repeticiones: "0", peso: "-1" });
  agregar();
  expect(errorDelCampo("Repeticiones")).not.toBeNull();
  expect(errorDelCampo("Peso (kg)")).not.toBeNull();
  expect(errorDelCampo("Ejercicio")).toBeNull();
  esperarEstadoVacio();
});

test("con 1 repetición y peso 0 se guarda como antes", () => {
  render(<SeriesForm ahora={AHORA} />);
  completar({ ejercicio: "Dominadas", series: "1", repeticiones: "1", peso: "0" });
  agregar();
  expect(within(lista()).getAllByRole("listitem")).toHaveLength(1);
  expect(errorDelCampo("Repeticiones")).toBeNull();
  expect(errorDelCampo("Peso (kg)")).toBeNull();
  expect(screen.queryByRole("alert")).toBeNull();
});

test("los errores por campo desaparecen tras un alta correcta", () => {
  render(<SeriesForm ahora={AHORA} />);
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
  render(<SeriesForm ahora={AHORA} />);
  cargarDos();
  expect(botonEliminar(/eliminar sentadilla/i)).toBeTruthy();
  expect(botonEliminar(/eliminar press banca/i)).toBeTruthy();
});

test("con 2 series, eliminar una deja 1 y recalcula el volumen", () => {
  render(<SeriesForm ahora={AHORA} />);
  cargarDos();
  expect(volumen().textContent).toContain("2.100 kg");
  fireEvent.click(botonEliminar(/eliminar sentadilla/i));
  const items = within(lista()).getAllByRole("listitem");
  expect(items).toHaveLength(1);
  expect(items[0].textContent).toContain("Press banca");
  expect(volumen().textContent).toContain("600 kg");
});

test("eliminar la última serie muestra el estado vacío", () => {
  render(<SeriesForm ahora={AHORA} />);
  completar({ ejercicio: "Remo", series: "3", repeticiones: "12", peso: "40" });
  agregar();
  fireEvent.click(botonEliminar(/eliminar remo/i));
  esperarEstadoVacio();
});

test("después de recargar, la serie eliminada no aparece", () => {
  render(<SeriesForm ahora={AHORA} />);
  cargarDos();
  fireEvent.click(botonEliminar(/eliminar sentadilla/i));
  cleanup();
  render(<SeriesForm ahora={AHORA} />);
  const items = within(lista()).getAllByRole("listitem");
  expect(items).toHaveLength(1);
  expect(items[0].textContent).toContain("Press banca");
  expect(lista().textContent).not.toContain("Sentadilla");
});

test("eliminar todas y recargar mantiene el estado vacío", () => {
  render(<SeriesForm ahora={AHORA} />);
  completar({ ejercicio: "Remo", series: "3", repeticiones: "12", peso: "40" });
  agregar();
  fireEvent.click(botonEliminar(/eliminar remo/i));
  cleanup();
  render(<SeriesForm ahora={AHORA} />);
  esperarEstadoVacio();
});

const mejor = () => screen.getByLabelText("Mejor serie");

function cargar(ejercicio: string, repeticiones: string, peso: string) {
  completar({ ejercicio, series: "1", repeticiones, peso });
  agregar();
}

test("con 50 kg × 10 y 60 kg × 5 muestra «Mejor serie: 60 kg × 5» debajo del volumen", () => {
  render(<SeriesForm ahora={AHORA} />);
  cargar("Sentadilla", "10", "50");
  cargar("Sentadilla", "5", "60");
  expect(mejor().textContent).toBe("Mejor serie: 60 kg × 5");
  expect(
    volumen().compareDocumentPosition(mejor()) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
});

test("con empate de peso muestra la de más repeticiones (60 kg × 8)", () => {
  render(<SeriesForm ahora={AHORA} />);
  cargar("Press banca", "5", "60");
  cargar("Press banca", "8", "60");
  expect(mejor().textContent).toBe("Mejor serie: 60 kg × 8");
});

test("la mejor serie se actualiza al agregar y al eliminar", () => {
  render(<SeriesForm ahora={AHORA} />);
  cargar("Sentadilla", "10", "50");
  expect(mejor().textContent).toBe("Mejor serie: 50 kg × 10");
  cargar("Peso muerto", "5", "60");
  expect(mejor().textContent).toBe("Mejor serie: 60 kg × 5");
  fireEvent.click(botonEliminar(/eliminar peso muerto/i));
  expect(mejor().textContent).toBe("Mejor serie: 50 kg × 10");
  fireEvent.click(botonEliminar(/eliminar sentadilla/i));
  esperarEstadoVacio();
});

describe("volumen por serie", () => {
  // Sábado 28/11/2026 a las 22:15, hora local.
  const AHORA = () => new Date(2026, 10, 28, 22, 15);

  const filas = () => within(lista()).getAllByRole("listitem");

  test("cada fila muestra su propio volumen con formato es-AR (3 × 10 × 50 kg = 1.500 kg)", () => {
    render(<SeriesForm ahora={AHORA} />);
    completar({ ejercicio: "Sentadilla", series: "3", repeticiones: "10", peso: "50" });
    agregar();
    expect(within(filas()[0]).getByText("1.500 kg")).toBeTruthy();
  });

  test("con dos series cada fila muestra el suyo y el total sigue igual", () => {
    render(<SeriesForm ahora={AHORA} />);
    cargarDos();
    const [sentadilla, press] = filas();
    expect(within(sentadilla).getByText("1.500 kg")).toBeTruthy();
    expect(within(press).getByText("600 kg")).toBeTruthy();
    expect(within(press).queryByText("1.500 kg")).toBeNull();
    expect(volumen().textContent).toBe("Volumen total: 2.100 kg");
  });

  test("usa coma decimal y punto de miles (3 × 10 × 82,5 kg = 2.475 kg; 1 × 1 × 2,5 kg = 2,5 kg)", () => {
    render(<SeriesForm ahora={AHORA} />);
    completar({ ejercicio: "Sentadilla", series: "3", repeticiones: "10", peso: "82.5" });
    agregar();
    completar({ ejercicio: "Curl", series: "1", repeticiones: "1", peso: "2.5" });
    agregar();
    const [sentadilla, curl] = filas();
    expect(within(sentadilla).getByText("2.475 kg")).toBeTruthy();
    expect(within(curl).getByText("2,5 kg")).toBeTruthy();
  });

  test("con peso 0 o 0 series la fila muestra 0 kg", () => {
    render(<SeriesForm ahora={AHORA} />);
    completar({ ejercicio: "Dominadas", series: "3", repeticiones: "10", peso: "0" });
    agregar();
    completar({ ejercicio: "Remo", series: "0", repeticiones: "10", peso: "40" });
    agregar();
    const [dominadas, remo] = filas();
    expect(within(dominadas).getByText("0 kg")).toBeTruthy();
    expect(within(remo).getByText("0 kg")).toBeTruthy();
  });

  test("las series de otros días también muestran su volumen, sin sumar al total de hoy", () => {
    localStorage.setItem(
      CLAVE_REGISTROS,
      JSON.stringify([
        { id: 1, ejercicio: "Peso muerto", series: 2, repeticiones: 5, peso: 200, fecha: "2026-11-27" },
        { id: 2, ejercicio: "Remo", series: 3, repeticiones: 12, peso: 40, fecha: "2026-11-28" },
      ]),
    );
    render(<SeriesForm ahora={AHORA} />);
    const [remo, pesoMuerto] = filas();
    expect(within(remo).getByText("1.440 kg")).toBeTruthy();
    expect(within(pesoMuerto).getByText("2.000 kg")).toBeTruthy();
    expect(volumen().textContent).toBe("Volumen total: 1.440 kg");
  });
});

describe("estructura de la fila", () => {
  // Sábado 28/11/2026 a las 22:15, hora local.
  const AHORA = () => new Date(2026, 10, 28, 22, 15);

  const filas = () => within(lista()).getAllByRole("listitem");
  const lineas = (fila: HTMLElement) => Array.from(fila.querySelectorAll("p"));
  const encabezados = () => screen.getByTestId("encabezados-registros");
  /** Clases de layout (ancho/flex) de un elemento, para comparar columnas. */
  const layout = (el: Element) =>
    Array.from(el.classList).filter((c) => /^(sm:)?(w-|min-w-|flex-1$|shrink)/.test(c)).sort();
  const GUIONES = /[-‐‑‒–—―×]/;

  test("la segunda línea muestra los datos separados por « · », sin guiones ni rayas", () => {
    render(<SeriesForm ahora={AHORA} />);
    completar({ ejercicio: "Sentadilla", series: "3", repeticiones: "10", peso: "50" });
    agregar();
    completar({ ejercicio: "Press banca", series: "4", repeticiones: "8", peso: "82.5" });
    agregar();
    const [sentadilla, press] = filas();

    expect(lineas(sentadilla)[1].textContent).toBe("3 series · 10 reps · 50 kg");
    expect(lineas(press)[1].textContent).toBe("4 series · 8 reps · 82.5 kg");
    for (const fila of [sentadilla, press]) {
      expect(lineas(fila)[1].textContent).not.toMatch(GUIONES);
      expect(fila.textContent).not.toMatch(GUIONES);
    }
  });

  test("la primera línea es solo el nombre, en font-semibold; la segunda, peso normal y color más suave", () => {
    render(<SeriesForm ahora={AHORA} />);
    completar({ ejercicio: "Sentadilla", series: "3", repeticiones: "10", peso: "50" });
    agregar();
    const [nombre, datos] = lineas(filas()[0]);

    expect(nombre.textContent).toBe("Sentadilla");
    expect(Array.from(nombre.classList)).toContain("font-semibold");
    expect(Array.from(datos.classList)).not.toContain("font-semibold");
    expect(Array.from(datos.classList)).toContain("text-slate-400");
    expect(Array.from(nombre.classList)).not.toContain("text-slate-400");
  });

  test("orden de la fila: nombre y datos, volumen, Duplicar y Eliminar", () => {
    render(<SeriesForm ahora={AHORA} />);
    completar({ ejercicio: "Sentadilla", series: "3", repeticiones: "10", peso: "50" });
    agregar();
    const fila = filas()[0];
    const [, datos] = lineas(fila);
    const valor = within(fila).getByText("1.500 kg");
    const duplicar = within(fila).getByRole("button", { name: /duplicar sentadilla/i });
    const eliminar = within(fila).getByRole("button", { name: /eliminar sentadilla/i });

    const sigue = (a: Node, b: Node) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(sigue(datos, valor)).toBe(true);
    expect(sigue(valor, duplicar)).toBe(true);
    expect(sigue(duplicar, eliminar)).toBe(true);
  });

  test("Duplicar y Eliminar son botones de ícono: nombre accesible, title, SVG oculto, 40 × 40 px y foco visible", () => {
    render(<SeriesForm ahora={AHORA} />);
    completar({ ejercicio: "Sentadilla", series: "3", repeticiones: "10", peso: "50" });
    agregar();
    const fila = filas()[0];
    const duplicar = within(fila).getByRole("button", {
      name: "Duplicar Sentadilla: 3 series · 10 reps · 50 kg",
    });
    const eliminar = within(fila).getByRole("button", {
      name: "Eliminar Sentadilla: 3 series · 10 reps · 50 kg",
    });

    // Ya no hay texto visible "Duplicar" / "Eliminar" en la fila.
    expect(within(fila).queryByText("Duplicar")).toBeNull();
    expect(within(fila).queryByText("Eliminar")).toBeNull();

    const clases = (el: Element) => Array.from(el.classList);
    for (const [boton, titulo] of [
      [duplicar, "Duplicar"],
      [eliminar, "Eliminar"],
    ] as const) {
      expect(boton.getAttribute("title")).toBe(titulo);
      expect(boton.textContent).toBe("");
      const svgs = boton.querySelectorAll("svg");
      expect(svgs).toHaveLength(1);
      expect(svgs[0].getAttribute("aria-hidden")).toBe("true");
      // Área táctil de 40 × 40 px (h-10 / w-10 en Tailwind) que no se achica.
      expect(clases(boton)).toEqual(expect.arrayContaining(["h-10", "w-10", "shrink-0"]));
      // Foco visible con teclado.
      expect(clases(boton)).toEqual(
        expect.arrayContaining(["focus-visible:ring-2", "focus-visible:ring-sky-400"]),
      );
    }

    // Mismo estilo y tamaño entre sí: solo cambia el color.
    const sinColor = (el: Element) => clases(el).filter((c) => !/^text-/.test(c)).sort();
    expect(sinColor(duplicar)).toEqual(sinColor(eliminar));
    const [svgDuplicar, svgEliminar] = [duplicar, eliminar].map((b) => b.querySelector("svg")!);
    for (const attr of ["viewBox", "width", "height", "stroke", "stroke-width", "fill"]) {
      expect(svgDuplicar.getAttribute(attr)).toBe(svgEliminar.getAttribute(attr));
    }
    expect(svgDuplicar.getAttribute("width")).toBe("20");
    // Duplicar: dos rectángulos superpuestos; Eliminar: un ícono distinto.
    expect(svgDuplicar.innerHTML).not.toBe(svgEliminar.innerHTML);

    // Los botones siguen funcionando con su nombre accesible.
    fireEvent.click(duplicar);
    expect(filas()).toHaveLength(2);
    fireEvent.click(within(filas()[1]).getByRole("button", { name: /^eliminar sentadilla/i }));
    expect(filas()).toHaveLength(1);
  });

  test("cada fila tiene «Volumen:» solo para lectores de pantalla, antes del valor", () => {
    render(<SeriesForm ahora={AHORA} />);
    cargarDos();
    for (const [fila, valor] of [
      [filas()[0], "1.500 kg"],
      [filas()[1], "600 kg"],
    ] as const) {
      const etiqueta = within(fila).getByText("Volumen:");
      expect(Array.from(etiqueta.classList)).toContain("sr-only");
      expect(etiqueta.nextElementSibling?.textContent).toBe(valor);
      expect(etiqueta.parentElement?.textContent).toBe(`Volumen: ${valor}`);
    }
  });

  test("los títulos «Ejercicio» y «Volumen» aparecen una sola vez, arriba de la lista y alineados con las columnas", () => {
    localStorage.setItem(
      CLAVE_REGISTROS,
      JSON.stringify([
        { id: 1, ejercicio: "Peso muerto", series: 2, repeticiones: 5, peso: 200, fecha: "2026-11-27" },
        { id: 2, ejercicio: "Remo", series: 3, repeticiones: 12, peso: 40, fecha: "2026-11-28" },
      ]),
    );
    render(<SeriesForm ahora={AHORA} />);

    expect(screen.getAllByTestId("encabezados-registros")).toHaveLength(1);
    const columnas = Array.from(encabezados().children);
    expect(columnas.map((c) => c.textContent)).toEqual(["Ejercicio", "Volumen", ""]);
    // Solo visuales: los lectores de pantalla usan el texto de cada fila.
    expect(encabezados().getAttribute("aria-hidden")).toBe("true");
    expect(
      encabezados().compareDocumentPosition(lista()) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    // Los encabezados de día siguen dentro de la lista, como antes.
    expect(within(lista()).getAllByRole("heading").map((h) => h.textContent)).toEqual(["Hoy", "Ayer"]);

    for (const fila of filas()) {
      const [nombre] = lineas(fila);
      const volumenFila = within(fila).getByText("Volumen:").parentElement!;
      const botones = within(fila).getByRole("button", { name: /^duplicar/i }).parentElement!;
      expect(layout(nombre.parentElement!)).toEqual(layout(columnas[0]));
      expect(layout(volumenFila)).toEqual(layout(columnas[1]));
      expect(layout(botones)).toEqual(layout(columnas[2]));
      expect(layout(columnas[1]).length).toBeGreaterThan(0);
    }
  });
});

describe("historial por día", () => {
  // Sábado 28/11/2026 a las 22:15, hora local.
  const AHORA = () => new Date(2026, 10, 28, 22, 15);

  const reg = (id: number, ejercicio: string, peso: number, fecha?: string): Registro => ({
    id,
    ejercicio,
    series: 1,
    repeticiones: 10,
    peso,
    ...(fecha ? { fecha } : {}),
  });

  const sembrar = (registros: Registro[]) =>
    localStorage.setItem(CLAVE_REGISTROS, JSON.stringify(registros));

  const titulos = () => within(lista()).getAllByRole("heading").map((h) => h.textContent);

  /** Ejercicios agrupados bajo cada encabezado, en el orden en que se muestran. */
  function gruposMostrados(): Record<string, string[]> {
    const grupos: Record<string, string[]> = {};
    let actual = "";
    for (const li of Array.from(lista().children)) {
      const h = li.querySelector("h2");
      if (h) {
        actual = h.textContent ?? "";
        grupos[actual] = [];
      } else {
        // La primera línea de cada fila es solo el nombre del ejercicio.
        grupos[actual].push(li.querySelector("p")?.textContent ?? "");
      }
    }
    return grupos;
  }

  test("una serie nueva aparece bajo 'Hoy'", () => {
    render(<SeriesForm ahora={AHORA} />);
    cargar("Sentadilla", "10", "50");
    expect(titulos()).toEqual(["Hoy"]);
    expect(gruposMostrados()).toEqual({ Hoy: ["Sentadilla"] });
  });

  test("encabezados Hoy / Ayer / dd/mm en orden descendente y Sin fecha al final", () => {
    sembrar([
      reg(1, "Viejo", 10),
      reg(2, "Martes", 20, "2026-11-24"),
      reg(3, "Ayer", 30, "2026-11-27"),
      reg(4, "Miércoles", 40, "2026-11-25"),
      reg(5, "Hoy", 50, "2026-11-28"),
    ]);
    render(<SeriesForm ahora={AHORA} />);
    expect(titulos()).toEqual(["Hoy", "Ayer", "25/11", "24/11", "Sin fecha"]);
    expect(gruposMostrados()).toEqual({
      Hoy: ["Hoy"],
      Ayer: ["Ayer"],
      "25/11": ["Miércoles"],
      "24/11": ["Martes"],
      "Sin fecha": ["Viejo"],
    });
    // Los encabezados no cuentan como series.
    expect(within(lista()).getAllByRole("listitem")).toHaveLength(5);
  });

  test("datos viejos sin fecha cargan sin romper y aparecen en 'Sin fecha'", () => {
    sembrar([reg(1, "Press banca", 60), reg(2, "Remo", 40)]);
    render(<SeriesForm ahora={AHORA} />);
    expect(titulos()).toEqual(["Sin fecha"]);
    expect(gruposMostrados()).toEqual({ "Sin fecha": ["Press banca", "Remo"] });
  });

  test("volumen y mejor serie consideran solo las series de hoy", () => {
    sembrar([
      reg(1, "Peso muerto", 200, "2026-11-27"),
      reg(2, "Sentadilla", 100),
      reg(3, "Press banca", 60, "2026-11-28"),
      reg(4, "Remo", 40, "2026-11-28"),
    ]);
    render(<SeriesForm ahora={AHORA} />);
    // Hoy: 1 × 10 × 60 + 1 × 10 × 40 = 1.000 kg; mejor serie de hoy: 60 kg × 10.
    expect(volumen().textContent).toContain("1.000 kg");
    expect(mejor().textContent).toBe("Mejor serie: 60 kg × 10");
  });

  test("si hoy no hay series no muestra métricas aunque haya historial", () => {
    sembrar([reg(1, "Peso muerto", 200, "2026-11-27"), reg(2, "Sentadilla", 100)]);
    render(<SeriesForm ahora={AHORA} />);
    expect(screen.queryByLabelText("Volumen total")).toBeNull();
    expect(screen.queryByLabelText("Mejor serie")).toBeNull();
    expect(screen.getByRole("status").textContent).toMatch(/hoy todavía no cargaste/i);
    expect(within(lista()).getAllByRole("listitem")).toHaveLength(2);

    cargar("Remo", "12", "40");
    expect(volumen().textContent).toContain("480 kg");
    expect(mejor().textContent).toBe("Mejor serie: 40 kg × 12");
  });

  test("las series de ayer no cuentan cuando el 'ahora' avanza un día", () => {
    sembrar([reg(1, "Sentadilla", 100, "2026-11-28")]);
    render(<SeriesForm ahora={() => new Date(2026, 10, 29, 9, 0)} />);
    expect(titulos()).toEqual(["Ayer"]);
    expect(screen.queryByLabelText("Volumen total")).toBeNull();
  });

  test.each([
    ["Hoy", /eliminar hoy/i],
    ["25/11", /eliminar miércoles/i],
    ["Sin fecha", /eliminar viejo/i],
  ])("eliminar funciona dentro del grupo %s", (grupo, boton) => {
    sembrar([reg(1, "Viejo", 10), reg(2, "Miércoles", 40, "2026-11-25"), reg(3, "Hoy", 50, "2026-11-28"), reg(4, "Otro hoy", 20, "2026-11-28")]);
    render(<SeriesForm ahora={AHORA} />);
    fireEvent.click(botonEliminar(boton));
    expect(within(lista()).getAllByRole("listitem")).toHaveLength(3);
    const restantes = JSON.parse(localStorage.getItem(CLAVE_REGISTROS) ?? "[]") as Registro[];
    expect(restantes).toHaveLength(3);
    if (grupo !== "Hoy") expect(titulos()).not.toContain(grupo);
  });

  describe("duplicar", () => {
    const botonDuplicar = (nombre: RegExp) =>
      within(lista()).getByRole("button", { name: nombre });
    const guardados = () =>
      JSON.parse(localStorage.getItem(CLAVE_REGISTROS) ?? "[]") as Registro[];

    test("cada serie tiene un botón Duplicar con aria-label que incluye el ejercicio", () => {
      sembrar([reg(1, "Sentadilla", 100, "2026-11-28"), reg(2, "Remo", 40)]);
      render(<SeriesForm ahora={AHORA} />);
      // Nombre accesible completo y exacto (sale del aria-label, no del ícono).
      const sentadilla = within(lista()).getByRole("button", {
        name: "Duplicar Sentadilla: 1 series · 10 reps · 100 kg",
      });
      const remo = within(lista()).getByRole("button", {
        name: "Duplicar Remo: 1 series · 10 reps · 40 kg",
      });
      for (const boton of [sentadilla, remo]) {
        expect(boton.getAttribute("title")).toBe("Duplicar");
        // Solo ícono: sin texto visible.
        expect(boton.textContent).toBe("");
        expect(boton.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
      }
    });

    test("duplicar una serie de otro día la agrega bajo 'Hoy' con los mismos datos y la guarda", () => {
      sembrar([{ id: 7, ejercicio: "Peso muerto", series: 3, repeticiones: 5, peso: 120, fecha: "2026-11-25" }]);
      render(<SeriesForm ahora={AHORA} />);
      fireEvent.click(botonDuplicar(/duplicar peso muerto/i));

      expect(titulos()).toEqual(["Hoy", "25/11"]);
      expect(gruposMostrados()).toEqual({ Hoy: ["Peso muerto"], "25/11": ["Peso muerto"] });
      expect(guardados()).toEqual([
        { id: 7, ejercicio: "Peso muerto", series: 3, repeticiones: 5, peso: 120, fecha: "2026-11-25" },
        { id: 8, ejercicio: "Peso muerto", series: 3, repeticiones: 5, peso: 120, fecha: "2026-11-28" },
      ]);
    });

    test("duplicar una serie sin fecha la agrega bajo 'Hoy'", () => {
      sembrar([reg(1, "Viejo", 10)]);
      render(<SeriesForm ahora={AHORA} />);
      fireEvent.click(botonDuplicar(/duplicar viejo/i));
      expect(gruposMostrados()).toEqual({ Hoy: ["Viejo"], "Sin fecha": ["Viejo"] });
      expect(guardados()[1].fecha).toBe("2026-11-28");
    });

    test("volumen y mejor serie se actualizan al duplicar", () => {
      sembrar([reg(1, "Sentadilla", 50, "2026-11-28"), reg(2, "Press banca", 80, "2026-11-27")]);
      render(<SeriesForm ahora={AHORA} />);
      expect(volumen().textContent).toContain("500 kg");
      expect(mejor().textContent).toBe("Mejor serie: 50 kg × 10");

      fireEvent.click(botonDuplicar(/duplicar sentadilla/i));
      expect(volumen().textContent).toContain("1.000 kg");

      fireEvent.click(botonDuplicar(/duplicar press banca/i));
      expect(volumen().textContent).toContain("1.800 kg");
      expect(mejor().textContent).toBe("Mejor serie: 80 kg × 10");
    });

    test("la serie duplicada persiste tras recargar y se puede eliminar sin afectar la original", () => {
      render(<SeriesForm ahora={AHORA} />);
      cargar("Remo", "12", "40");
      fireEvent.click(botonDuplicar(/duplicar remo/i));
      cleanup();
      render(<SeriesForm ahora={AHORA} />);
      expect(within(lista()).getAllByRole("listitem")).toHaveLength(2);
      expect(volumen().textContent).toContain("960 kg");

      fireEvent.click(within(lista()).getAllByRole("button", { name: /eliminar remo/i })[1]);
      expect(within(lista()).getAllByRole("listitem")).toHaveLength(1);
      expect(guardados()).toHaveLength(1);
      expect(volumen().textContent).toContain("480 kg");
    });
  });
});
