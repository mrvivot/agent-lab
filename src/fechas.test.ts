import { expect, test } from "vitest";
import {
  agruparPorDia,
  encabezadoDeDia,
  esFechaValida,
  fechaLocal,
  registrosDeHoy,
} from "./fechas";

// Sábado 28/11/2026 a las 22:15, hora local.
const AHORA = new Date(2026, 10, 28, 22, 15);

test("fechaLocal devuelve AAAA-MM-DD con la fecha local, con ceros a la izquierda", () => {
  expect(fechaLocal(AHORA)).toBe("2026-11-28");
  expect(fechaLocal(new Date(2026, 0, 5, 0, 0))).toBe("2026-01-05");
  expect(fechaLocal(new Date(2026, 11, 31, 23, 59, 59))).toBe("2026-12-31");
});

test.each([
  ["2026-11-28", true],
  ["2024-02-29", true],
  ["2026-02-29", false],
  ["2026-13-01", false],
  ["2026-1-5", false],
  ["28/11/2026", false],
  ["", false],
  [20261128, false],
  [null, false],
  [undefined, false],
])("esFechaValida(%j) es %s", (valor, esperado) => {
  expect(esFechaValida(valor)).toBe(esperado);
});

test("encabezados: Hoy, Ayer, dd/mm y Sin fecha", () => {
  expect(encabezadoDeDia("2026-11-28", AHORA)).toBe("Hoy");
  expect(encabezadoDeDia("2026-11-27", AHORA)).toBe("Ayer");
  expect(encabezadoDeDia("2026-11-25", AHORA)).toBe("25/11");
  expect(encabezadoDeDia("2026-01-03", AHORA)).toBe("03/01");
  expect(encabezadoDeDia(undefined, AHORA)).toBe("Sin fecha");
  expect(encabezadoDeDia("cualquier cosa", AHORA)).toBe("Sin fecha");
});

test("Ayer funciona al cambiar de mes y de año", () => {
  expect(encabezadoDeDia("2026-11-30", new Date(2026, 11, 1, 0, 5))).toBe("Ayer");
  expect(encabezadoDeDia("2025-12-31", new Date(2026, 0, 1, 9, 0))).toBe("Ayer");
});

test("los encabezados dependen del 'ahora' recibido, no del día en que corre el test", () => {
  expect(encabezadoDeDia("2026-11-28", new Date(2026, 10, 29, 8))).toBe("Ayer");
  expect(encabezadoDeDia("2026-11-28", new Date(2026, 10, 30, 8))).toBe("28/11");
});

test("agruparPorDia ordena de más reciente a más antiguo y deja Sin fecha al final", () => {
  const registros = [
    { id: 1 },
    { id: 2, fecha: "2026-11-25" },
    { id: 3, fecha: "2026-11-28" },
    { id: 4, fecha: "2026-11-27" },
    { id: 5, fecha: "2026-11-25" },
    { id: 6, fecha: "2026-11-28" },
    { id: 7 },
  ];
  const grupos = agruparPorDia(registros, AHORA);
  expect(grupos.map((g) => g.titulo)).toEqual(["Hoy", "Ayer", "25/11", "Sin fecha"]);
  expect(grupos.map((g) => g.fecha)).toEqual(["2026-11-28", "2026-11-27", "2026-11-25", null]);
  expect(grupos.map((g) => g.registros.map((r) => r.id))).toEqual([[3, 6], [4], [2, 5], [1, 7]]);
});

test("agruparPorDia ordena correctamente entre años distintos", () => {
  const grupos = agruparPorDia(
    [{ fecha: "2025-12-31" }, { fecha: "2026-01-02" }, { fecha: "2025-02-01" }],
    AHORA,
  );
  expect(grupos.map((g) => g.titulo)).toEqual(["02/01", "31/12", "01/02"]);
});

test("agruparPorDia sin registros devuelve lista vacía y sin grupo Sin fecha", () => {
  expect(agruparPorDia([], AHORA)).toEqual([]);
  expect(agruparPorDia([{ fecha: "2026-11-28" }], AHORA).map((g) => g.titulo)).toEqual(["Hoy"]);
});

test("registrosDeHoy filtra solo los del día de 'ahora'", () => {
  const registros = [
    { id: 1, fecha: "2026-11-28" },
    { id: 2, fecha: "2026-11-27" },
    { id: 3 },
    { id: 4, fecha: "2026-11-28" },
  ];
  expect(registrosDeHoy(registros, AHORA).map((r) => r.id)).toEqual([1, 4]);
  expect(registrosDeHoy(registros, new Date(2026, 10, 30))).toEqual([]);
});
