// Genera el par de llaves VAPID en .vapid.local (no se sube a git). No imprime las llaves.
import { generateKeyPairSync } from "node:crypto";
import { existsSync, writeFileSync } from "node:fs";

const FILE = new URL("../.vapid.local", import.meta.url);

// Pública: punto sin comprimir 0x04||x||y (65 bytes). Privada: escalar d (32 bytes). Ambas base64url sin relleno.
export function vapidKeys() {
  const { x, y, d } = generateKeyPairSync("ec", { namedCurve: "prime256v1" }).privateKey.export({ format: "jwk" });
  const pub = Buffer.concat([Buffer.from([4]), Buffer.from(x, "base64url"), Buffer.from(y, "base64url")]);
  return { publica: pub.toString("base64url"), privada: d };
}

if (import.meta.url === new URL(process.argv[1], "file:///").href || process.argv[1]?.endsWith("vapid.mjs")) {
  if (existsSync(FILE)) {
    console.error(".vapid.local ya existe; no se sobrescribe.");
    process.exit(1);
  }
  const { publica, privada } = vapidKeys();
  writeFileSync(FILE, `VAPID_PUBLIC_KEY=${publica}\nVAPID_PRIVATE_KEY=${privada}\n`, { flag: "wx", mode: 0o600 });
  console.log("Listo: .vapid.local (no lo subas a git)");
}
