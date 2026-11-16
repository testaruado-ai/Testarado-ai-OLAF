// Un archivo de servidor que importa un valor (no un componente) de un modulo "use client"
// recibe una referencia de cliente, no el valor. Asi fallo TABS.find en /finanzas, y ni
// typecheck ni build lo detectan: solo truena al renderizar.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { expect, test } from "vitest";

const ROOT = join(__dirname, "..", "..");
const isClient = (src: string) => /^["']use client["']/.test(src.trimStart());

function resolve(from: string, spec: string) {
  const base = spec.startsWith("@/") ? join(ROOT, spec.slice(2)) : join(dirname(from), spec);
  return [".ts", ".tsx", "/index.ts", "/index.tsx"].map((ext) => base + ext).find(existsSync);
}

test("los archivos de servidor solo importan componentes o tipos de modulos cliente", () => {
  const bad: string[] = [];
  for (const dir of ["app", "lib", "components"]) {
    for (const f of readdirSync(join(ROOT, dir), { recursive: true }) as string[]) {
      if (!/\.tsx?$/.test(f) || f.includes("__tests__")) continue;
      const file = join(ROOT, dir, f);
      const src = readFileSync(file, "utf8");
      if (isClient(src)) continue;
      for (const [, names, spec] of src.matchAll(/import\s+\{([^}]+)\}\s+from\s+"((?:@\/|\.{1,2}\/)[^"]+)"/g)) {
        const target = resolve(file, spec);
        if (!target || !isClient(readFileSync(target, "utf8"))) continue;
        for (const raw of names.split(",")) {
          const name = raw.trim().split(/\s+as\s+/)[0];
          // Componentes en PascalCase (FinanzasBoard) si cruzan; constantes (TABS) y funciones no.
          if (name && !name.startsWith("type ") && !/^[A-Z][a-z]/.test(name)) bad.push(`${dir}/${f}: ${name} de ${spec}`);
        }
      }
    }
  }
  expect(bad).toEqual([]);
});
