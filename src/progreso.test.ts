import { describe, expect, test } from "vitest";
import {
  calcularTendencia,
  formatearFecha,
  normalizarEjercicio,
  progresoPorEjercicio,
} from "./progreso";

type R = {
  id: number;
  ejercicio: string;
  series: number;
  repeticiones: number;
  peso: number;
  fecha?: string;
};

const reg = (
  id: number,
  ejercicio: string,
  peso: number,
  fecha?: string,
  repeticiones = 10,
  series = 1,
): R => ({ id, ejercicio, series, repeticiones, peso, ...(fecha ? { fecha } : {}) });

describe("normalización y agrupación", () => {
  test.each([
    ["Press banca", "press banca"],
    ["press banca ", "press banca"],
    ["  PRESS   Banca  ", "press banca"],
    ["Press\tbanca", "press banca"],
    ["Ñandú Á", "ñandú á"],
  ])("normalizarEjercicio(%j) es %j", (nombre, esperado) => {
    expect(normalizarEjercicio(nombre)).toBe(esperado);
  });

  test("agrupa sin distinguir mayúsculas ni espacios de más", () => {
    const progreso = progresoPorEjercicio([
      reg(1, "Press banca", 60, "2026-11-20"),
      reg(2, "press banca ", 62.5, "2026-11-22"),
      reg(3, "PRESS  BANCA", 65, "2026-11-24"),
      reg(4, "Sentadilla", 100, "2026-11-23"),
    ]);
    expect(progreso.map((e) => e.clave)).toEqual(["press banca", "sentadilla"]);
    expect(progreso[0].dias).toHaveLength(3);
  });

  test("muestra el nombre tal como se cargó la última vez", () => {
    const progreso = progresoPorEjercicio([
      reg(1, "press banca", 60, "2026-11-20"),
      reg(2, "Press Banca ", 62.5, "2026-11-22"),
    ]);
    expect(progreso[0].nombre).toBe("Press Banca");
  });

  test("el nombre que se muestra colapsa los espacios internos", () => {
    const progreso = progresoPorEjercicio([reg(1, "  Press    Banca\t Plano ", 60, "2026-11-20")]);
    expect(progreso[0].nombre).toBe("Press Banca Plano");
  });

  test("ordena los ejercicios por su día más reciente y, a igual día, por nombre", () => {
    const progreso = progresoPorEjercicio([
      reg(1, "Remo", 40, "2026-11-20"),
      reg(2, "Sentadilla", 100, "2026-11-25"),
      reg(3, "Curl", 15, "2026-11-25"),
    ]);
    expect(progreso.map((e) => e.nombre)).toEqual(["Curl", "Sentadilla", "Remo"]);
  });

  test("sin registros devuelve lista vacía", () => {
    expect(progresoPorEjercicio([])).toEqual([]);
  });
});

describe("detalle por día", () => {
  test("por cada día: mejor serie y volumen, del más reciente al más antiguo", () => {
    const progreso = progresoPorEjercicio([
      reg(1, "Sentadilla", 80, "2026-11-20", 10, 3),
      reg(2, "Sentadilla", 90, "2026-11-20", 5, 2),
      reg(3, "Sentadilla", 100, "2026-11-25", 3, 1),
      reg(4, "Sentadilla", 100, "2026-11-25", 5, 1),
      reg(5, "Sentadilla", 85, "2026-11-22", 8, 4),
    ]);
    const dias = progreso[0].dias;
    expect(dias.map((d) => d.fecha)).toEqual(["2026-11-25", "2026-11-22", "2026-11-20"]);
    expect(dias.map((d) => [d.mejor.peso, d.mejor.repeticiones])).toEqual([
      [100, 5],
      [85, 8],
      [90, 5],
    ]);
    // 100×3 + 100×5 = 800; 4×8×85 = 2720; 3×10×80 + 2×5×90 = 2400 + 900 = 3300
    expect(dias.map((d) => d.volumen)).toEqual([800, 2720, 3300]);
  });

  test("ordena bien entre años distintos", () => {
    const progreso = progresoPorEjercicio([
      reg(1, "Remo", 40, "2025-12-31"),
      reg(2, "Remo", 42, "2026-01-02"),
      reg(3, "Remo", 38, "2025-02-01"),
    ]);
    expect(progreso[0].dias.map((d) => d.fecha)).toEqual(["2026-01-02", "2025-12-31", "2025-02-01"]);
  });

  test("las series de otros ejercicios del mismo día no se mezclan", () => {
    const progreso = progresoPorEjercicio([
      reg(1, "Remo", 40, "2026-11-25"),
      reg(2, "Peso muerto", 200, "2026-11-25"),
    ]);
    const remo = progreso.find((e) => e.clave === "remo")!;
    expect(remo.dias).toEqual([{ fecha: "2026-11-25", mejor: reg(1, "Remo", 40, "2026-11-25"), volumen: 400 }]);
  });

  test("formatearFecha muestra dd/mm/aaaa", () => {
    expect(formatearFecha("2026-01-05")).toBe("05/01/2026");
  });
});

describe("tendencia", () => {
  const conDias = (...pesos: Array<[number, number]>) =>
    pesos.map(([peso, repeticiones], i) => ({
      fecha: `2026-11-${String(28 - i).padStart(2, "0")}`,
      mejor: { peso, repeticiones },
      volumen: 0,
    }));

  test("subió si la mejor serie del último día pesa más que la del día anterior", () => {
    expect(calcularTendencia(conDias([65, 5], [60, 8]))).toBe("subio");
  });

  test("bajó si pesa menos", () => {
    expect(calcularTendencia(conDias([55, 10], [60, 5]))).toBe("bajo");
  });

  test("igual si peso y repeticiones coinciden", () => {
    expect(calcularTendencia(conDias([60, 5], [60, 5]))).toBe("igual");
  });

  test("a igual peso, desempatan las repeticiones (mismo criterio que la mejor serie)", () => {
    expect(calcularTendencia(conDias([60, 6], [60, 5]))).toBe("subio");
    expect(calcularTendencia(conDias([60, 4], [60, 5]))).toBe("bajo");
  });

  test("solo compara el último día con el anterior, no con días más viejos", () => {
    expect(calcularTendencia(conDias([70, 5], [80, 5], [50, 5]))).toBe("bajo");
  });

  test("con un solo día o ninguno no hay tendencia", () => {
    expect(calcularTendencia(conDias([60, 5]))).toBeNull();
    expect(calcularTendencia([])).toBeNull();
  });

  test("progresoPorEjercicio calcula la tendencia con los días ordenados por fecha, no por orden de carga", () => {
    const progreso = progresoPorEjercicio([
      reg(1, "Remo", 50, "2026-11-25"),
      reg(2, "Remo", 40, "2026-11-20"),
    ]);
    expect(progreso[0].tendencia).toBe("subio");
    expect(progresoPorEjercicio([reg(1, "Remo", 50, "2026-11-25"), reg(2, "Remo", 99, "2026-11-25")])[0]
      .tendencia).toBeNull();
  });
});

describe("registros sin fecha", () => {
  test("no entran en los días y se cuentan por ejercicio", () => {
    const progreso = progresoPorEjercicio([
      reg(1, "Remo", 500),
      reg(2, "remo", 40, "2026-11-25"),
      reg(3, "Remo ", 300),
      reg(4, "Curl", 15, "2026-11-24"),
    ]);
    const remo = progreso.find((e) => e.clave === "remo")!;
    expect(remo.sinFecha).toBe(2);
    expect(remo.dias).toHaveLength(1);
    expect(remo.dias[0].mejor.peso).toBe(40);
    expect(progreso.find((e) => e.clave === "curl")!.sinFecha).toBe(0);
  });

  test("una fecha inválida cuenta como sin fecha", () => {
    const progreso = progresoPorEjercicio([reg(1, "Remo", 40, "2026-02-30")]);
    expect(progreso[0].sinFecha).toBe(1);
    expect(progreso[0].dias).toEqual([]);
    expect(progreso[0].tendencia).toBeNull();
  });
});
