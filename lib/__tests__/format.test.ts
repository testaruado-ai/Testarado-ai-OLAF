import { expect, test } from "vitest";
import { dateEs, money, num, parseDecimal, pct } from "../format";

test("formatos es-MX", () => {
  expect(money(12164.23)).toBe("$12,164.23");
  expect(num(1234.5)).toBe("1,234.5");
  expect(pct(12.34)).toBe("12.3%");
  expect(pct(null)).toBe("—");
  expect(dateEs("2026-11-15")).toBe("dom 15 de nov");
});

test("parseDecimal", () => {
  expect(parseDecimal("7.2")).toBe(7.2);
  expect(parseDecimal("7,2")).toBe(7.2);
  expect(parseDecimal(" 5.83 ")).toBe(5.83);
  expect(parseDecimal("")).toBeNull();
  expect(parseDecimal("abc")).toBeNull();
  expect(parseDecimal("−1")).toBe(-1);
  expect(parseDecimal("-1,5")).toBe(-1.5);
});
