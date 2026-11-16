import { expect, test } from "vitest";
import { ringArc } from "../ring";

test("ringArc: recorta a 0–100", () => {
  expect(ringArc(65)).toBe(65);
  expect(ringArc(140)).toBe(100);
  expect(ringArc(-3)).toBe(0);
});
