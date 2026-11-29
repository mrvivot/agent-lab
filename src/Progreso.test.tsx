// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import App from "./App";
import Progreso from "./Progreso";
import type { Registro } from "./SeriesForm";
import { CLAVE_REGISTROS } from "./registrosPersistencia";

beforeEach(() => localStorage.clear());
afterEach(cleanup);

// Sábado 28/11/2026 a las 22:15, hora local. Ningún test usa el reloj real.
const AHORA = () => new Date(2026, 10, 28, 22, 15);

const reg = (
  id: number,
  ejercicio: string,
  peso: number,
  fecha?: string,
  repeticiones = 10,
  series = 1,
): Registro => ({ id, ejercicio, series, repeticiones, peso, ...(fecha ? { fecha } : {}) });

const sembrar = (registros: Registro[]) =>
  localStorage.setItem(CLAVE_REGISTROS, JSON.stringify(registros));

const listaEjercicios = () => screen.getByRole("list", { name: "Ejercicios" });
const botonesEjercicio = () => within(listaEjercicios()).getAllByRole("button");
const elegir = (nombre: RegExp) =>
  fireEvent.click(within(listaEjercicios()).getByRole("button", { name: nombre }));

function filasDetalle(): string[][] {
  const tabla = screen.getByRole("table");
  return within(tabla)
    .getAllByRole("row")
    .slice(1)
    .map((fila) => within(fila).getAllByRole("cell").map((c) => c.textContent ?? ""));
}

describe("navegación entre Registro y Progreso", () => {
  const pestania = (nombre: string) => screen.getByRole("tab", { name: nombre });

  test("arranca en Registro, con dos pestañas accesibles", () => {
    render(<App ahora={AHORA} />);
    expect(screen.getByRole("tablist", { name: "Vistas" })).toBeTruthy();
    expect(pestania("Registro").getAttribute("aria-selected")).toBe("true");
    expect(pestania("Progreso").getAttribute("aria-selected")).toBe("false");
    expect(screen.getByRole("tabpanel", { name: "Registro" })).toBeTruthy();
    expect(screen.getByRole("form", { name: "Registrar serie" })).toBeTruthy();
  });

  test("con el mouse se cambia a Progreso y se vuelve a Registro", () => {
    render(<App ahora={AHORA} />);
    fireEvent.click(pestania("Progreso"));
    expect(pestania("Progreso").getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("tabpanel", { name: "Progreso" })).toBeTruthy();
    expect(screen.queryByRole("form", { name: "Registrar serie" })).toBeNull();

    fireEvent.click(pestania("Registro"));
    expect(pestania("Registro").getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("form", { name: "Registrar serie" })).toBeTruthy();
  });

  test("con el teclado: flechas, Inicio y Fin cambian de vista y mueven el foco", () => {
    render(<App ahora={AHORA} />);
    // Solo la pestaña activa está en el orden de tabulación.
    expect(pestania("Registro").tabIndex).toBe(0);
    expect(pestania("Progreso").tabIndex).toBe(-1);

    pestania("Registro").focus();
    fireEvent.keyDown(pestania("Registro"), { key: "ArrowRight" });
    expect(pestania("Progreso").getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(pestania("Progreso"));
    expect(pestania("Progreso").tabIndex).toBe(0);

    fireEvent.keyDown(pestania("Progreso"), { key: "ArrowRight" });
    expect(document.activeElement).toBe(pestania("Registro"));
    expect(pestania("Registro").getAttribute("aria-selected")).toBe("true");

    fireEvent.keyDown(pestania("Registro"), { key: "ArrowLeft" });
    expect(pestania("Progreso").getAttribute("aria-selected")).toBe("true");

    fireEvent.keyDown(pestania("Progreso"), { key: "Home" });
    expect(pestania("Registro").getAttribute("aria-selected")).toBe("true");

    fireEvent.keyDown(pestania("Registro"), { key: "End" });
    expect(pestania("Progreso").getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(pestania("Progreso"));
  });

  test("las pestañas son botones nativos, operables con Enter y Espacio", () => {
    render(<App ahora={AHORA} />);
    expect(pestania("Progreso").tagName).toBe("BUTTON");
    expect(pestania("Progreso").getAttribute("type")).toBe("button");

    pestania("Progreso").focus();
    fireEvent.keyDown(pestania("Progreso"), { key: "Enter" });
    expect(pestania("Progreso").getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("tabpanel", { name: "Progreso" })).toBeTruthy();
    expect(document.activeElement).toBe(pestania("Progreso"));

    pestania("Registro").focus();
    fireEvent.keyDown(pestania("Registro"), { key: " " });
    expect(pestania("Registro").getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("form", { name: "Registrar serie" })).toBeTruthy();
    expect(document.activeElement).toBe(pestania("Registro"));
  });

  // En Tailwind una clase de display (flex, grid, block...) le gana al atributo
  // hidden, así que un panel oculto con una de esas clases se seguiría viendo.
  test("los paneles ocultos no tienen clases de display", () => {
    const DISPLAY =
      /^(?:[\w-]+:)*!?(?:block|inline|inline-block|flex|inline-flex|grid|inline-grid|table|inline-table|table-[\w-]+|flow-root|contents|list-item)$/;
    const comprobar = () => {
      const paneles = Array.from(document.querySelectorAll<HTMLElement>('[role="tabpanel"]'));
      expect(paneles).toHaveLength(2);
      const ocultos = paneles.filter((p) => p.hidden);
      expect(ocultos).toHaveLength(1);
      for (const panel of ocultos) {
        const clases = Array.from(panel.classList).filter((c) => DISPLAY.test(c));
        expect(clases, `#${panel.id} oculto con clases de display`).toEqual([]);
      }
    };
    render(<App ahora={AHORA} />);
    comprobar();
    fireEvent.click(pestania("Progreso"));
    comprobar();
  });

  test("lo cargado en Registro aparece en Progreso con la fecha del 'ahora' inyectado", () => {
    render(<App ahora={AHORA} />);
    fireEvent.change(screen.getByLabelText("Ejercicio"), { target: { value: "Sentadilla" } });
    fireEvent.change(screen.getByLabelText("Series"), { target: { value: "3" } });
    fireEvent.change(screen.getByLabelText("Repeticiones"), { target: { value: "10" } });
    fireEvent.change(screen.getByLabelText("Peso (kg)"), { target: { value: "50" } });
    fireEvent.click(screen.getByRole("button", { name: "Agregar" }));

    fireEvent.click(pestania("Progreso"));
    elegir(/sentadilla/i);
    expect(filasDetalle()).toEqual([["28/11/2026", "50 kg × 10", "1.500 kg"]]);
  });

  test("al volver a Registro se conserva lo que se estaba tipeando", () => {
    render(<App ahora={AHORA} />);
    fireEvent.change(screen.getByLabelText("Ejercicio"), { target: { value: "Remo" } });
    fireEvent.click(pestania("Progreso"));
    fireEvent.click(pestania("Registro"));
    expect((screen.getByLabelText("Ejercicio") as HTMLInputElement).value).toBe("Remo");
  });
});

describe("vista Progreso", () => {
  test("estado vacío: sin series con fecha invita a cargar la primera", () => {
    render(<Progreso />);
    expect(screen.getByRole("status").textContent).toMatch(/cargá la primera/i);
    expect(screen.queryByRole("list", { name: "Ejercicios" })).toBeNull();
    expect(screen.queryByRole("note")).toBeNull();
  });

  test("estado vacío con registros sin fecha informa su cantidad", () => {
    sembrar([reg(1, "Remo", 40), reg(2, "Curl", 15)]);
    render(<Progreso />);
    expect(screen.getByRole("status").textContent).toMatch(/cargá la primera/i);
    expect(screen.getByRole("note").textContent).toBe("2 registros sin fecha quedan fuera del progreso.");
  });

  test("lista los ejercicios agrupados sin distinguir mayúsculas ni espacios, con el último nombre", () => {
    sembrar([
      reg(1, "press banca", 60, "2026-11-20"),
      reg(2, "Sentadilla", 100, "2026-11-21"),
      reg(3, "Press banca ", 62.5, "2026-11-22"),
    ]);
    render(<Progreso />);
    expect(botonesEjercicio().map((b) => b.querySelector("span")?.textContent)).toEqual([
      "Press banca",
      "Sentadilla",
    ]);
  });

  test("al elegir un ejercicio muestra fecha, mejor serie y volumen por día, en orden descendente", () => {
    sembrar([
      reg(1, "Sentadilla", 80, "2026-11-20", 10, 3),
      reg(2, "Sentadilla", 90, "2026-11-20", 5, 2),
      reg(3, "Remo", 40, "2026-11-25"),
      reg(4, "Sentadilla", 100, "2026-11-27", 5, 1),
      reg(5, "Sentadilla", 85, "2026-11-22", 8, 4),
    ]);
    render(<Progreso />);
    expect(screen.queryByRole("table")).toBeNull();

    elegir(/sentadilla/i);
    expect(within(listaEjercicios()).getByRole("button", { name: /sentadilla/i }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Sentadilla");
    expect(filasDetalle()).toEqual([
      ["27/11/2026", "100 kg × 5", "500 kg"],
      ["22/11/2026", "85 kg × 8", "2.720 kg"],
      ["20/11/2026", "90 kg × 5", "3.300 kg"],
    ]);

    elegir(/remo/i);
    expect(filasDetalle()).toEqual([["25/11/2026", "40 kg × 10", "400 kg"]]);
  });

  test("el gráfico es SVG con título y queda asociado a la tabla como alternativa textual", () => {
    sembrar([
      reg(1, "Remo", 40, "2026-11-20"),
      reg(2, "Remo", 45, "2026-11-22"),
      reg(3, "Remo", 42.5, "2026-11-24"),
    ]);
    render(<Progreso />);
    elegir(/remo/i);

    const grafico = screen.getByRole("img", { name: "Evolución del peso de la mejor serie de Remo" });
    expect(grafico.tagName.toLowerCase()).toBe("svg");
    const tabla = screen.getByRole("table");
    expect(grafico.getAttribute("aria-describedby")).toBe(tabla.id);
    expect(tabla.id).not.toBe("");

    // Un punto por día, en orden cronológico; el más pesado queda más arriba.
    const puntos = Array.from(grafico.querySelectorAll("circle"));
    expect(puntos).toHaveLength(3);
    const ys = puntos.map((c) => Number(c.getAttribute("cy")));
    const xs = puntos.map((c) => Number(c.getAttribute("cx")));
    expect(xs[0]).toBeLessThan(xs[1]);
    expect(xs[1]).toBeLessThan(xs[2]);
    expect(ys[1]).toBeLessThan(ys[2]);
    expect(ys[2]).toBeLessThan(ys[0]);
    expect(grafico.querySelector("polyline")).not.toBeNull();
  });

  test("con un solo día el gráfico muestra un punto, sin línea", () => {
    sembrar([reg(1, "Remo", 40, "2026-11-20")]);
    render(<Progreso />);
    elegir(/remo/i);
    const grafico = screen.getByRole("img");
    expect(grafico.querySelectorAll("circle")).toHaveLength(1);
    expect(grafico.querySelector("polyline")).toBeNull();
  });

  test.each([
    [[60, 65], "Subió"],
    [[60, 55], "Bajó"],
    [[60, 60], "Igual"],
  ] as const)("tendencia junto al ejercicio: %j → %s", ([anterior, ultimo], texto) => {
    sembrar([reg(1, "Remo", anterior, "2026-11-20"), reg(2, "Remo", ultimo, "2026-11-22")]);
    render(<Progreso />);
    const boton = within(listaEjercicios()).getByRole("button", { name: /remo/i });
    expect(boton.textContent).toContain(texto);
  });

  test("sin tendencia si el ejercicio tiene un solo día", () => {
    sembrar([reg(1, "Remo", 40, "2026-11-20"), reg(2, "Remo", 90, "2026-11-20")]);
    render(<Progreso />);
    const boton = within(listaEjercicios()).getByRole("button", { name: /remo/i });
    expect(boton.textContent).toBe("Remo");
  });

  test("los registros sin fecha quedan afuera y se informa su cantidad", () => {
    sembrar([
      reg(1, "Remo", 500),
      reg(2, "Remo", 40, "2026-11-20"),
      reg(3, "remo", 300),
      reg(4, "Curl", 15),
    ]);
    render(<Progreso />);
    // Curl solo tiene registros sin fecha: no aparece en la lista.
    expect(botonesEjercicio()).toHaveLength(1);
    expect(screen.getByRole("note").textContent).toBe("3 registros sin fecha quedan fuera del progreso.");

    elegir(/remo/i);
    expect(filasDetalle()).toEqual([["20/11/2026", "40 kg × 10", "400 kg"]]);
    const notas = screen.getAllByRole("note").map((n) => n.textContent);
    expect(notas).toContain("2 registros sin fecha no se incluyen en el progreso.");
  });

  test("con un solo registro sin fecha usa singular", () => {
    sembrar([reg(1, "Remo", 500), reg(2, "Remo", 40, "2026-11-20")]);
    render(<Progreso />);
    elegir(/remo/i);
    const notas = screen.getAllByRole("note").map((n) => n.textContent);
    expect(notas).toEqual([
      "1 registro sin fecha queda fuera del progreso.",
      "1 registro sin fecha no se incluye en el progreso.",
    ]);
  });
});
