// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import App from "./App";

beforeEach(() => localStorage.clear());
afterEach(cleanup);

// Sábado 28/11/2026 a las 22:15, hora local.
const AHORA = () => new Date(2026, 10, 28, 22, 15);

test("muestra el título Gym Tracker", () => {
  render(<App ahora={AHORA} />);
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Gym Tracker");
});

test("muestra el subtítulo debajo del título", () => {
  render(<App ahora={AHORA} />);
  const heading = screen.getByRole("heading", { level: 1 });
  const subtitle = screen.getByText("Registrá tus entrenamientos");
  expect(heading.nextElementSibling).toBe(subtitle);
});
