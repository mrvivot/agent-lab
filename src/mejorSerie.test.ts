import { expect, test } from "vitest";
import { formatearSerie, mejorSerie } from "./mejorSerie";

test("sin series devuelve null", () => {
  expect(mejorSerie([])).toBeNull();
});

test("con 50 kg × 10 y 60 kg × 5 gana la de mayor peso", () => {
  const ganadora = { repeticiones: 5, peso: 60 };
  expect(mejorSerie([{ repeticiones: 10, peso: 50 }, ganadora])).toBe(ganadora);
});

test("con empate de peso gana la de más repeticiones", () => {
  const ganadora = { repeticiones: 8, peso: 60 };
  expect(mejorSerie([{ repeticiones: 5, peso: 60 }, ganadora])).toBe(ganadora);
  expect(mejorSerie([ganadora, { repeticiones: 5, peso: 60 }])).toBe(ganadora);
});

test("con una sola serie devuelve esa serie", () => {
  const unica = { repeticiones: 12, peso: 0 };
  expect(mejorSerie([unica])).toBe(unica);
});

test("con empate total devuelve la primera", () => {
  const primera = { repeticiones: 5, peso: 60 };
  expect(mejorSerie([primera, { repeticiones: 5, peso: 60 }])).toBe(primera);
});

test("formatea la serie como «60 kg × 5»", () => {
  expect(formatearSerie({ repeticiones: 5, peso: 60 })).toBe("60 kg × 5");
  expect(formatearSerie({ repeticiones: 8, peso: 82.5 })).toBe("82,5 kg × 8");
});
