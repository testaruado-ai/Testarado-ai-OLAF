import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname) } },
  // Los PDF reales tardan más de 5 s cuando corren todas las pruebas en paralelo.
  test: { environment: "node", testTimeout: 20_000 },
});
