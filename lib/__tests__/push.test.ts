import { afterEach, describe, expect, test, vi } from "vitest";
import { esInstalada } from "../instalar";
import { base64UrlABytes, estadoAvisos, iphoneSinInstalar, urlInterna } from "../push";

const rpc = vi.fn();
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ rpc }) }));

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1";
const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36";

describe("push", () => {
  test("base64UrlABytes decodifica una llave VAPID de 87 caracteres a 65 bytes", () => {
    const key = "B" + "A".repeat(85) + "w"; // 87 chars base64url
    expect(key).toHaveLength(87);
    expect(base64UrlABytes(key)).toHaveLength(65);
  });
  test("base64UrlABytes acepta - y _", () => {
    expect([...base64UrlABytes("-_8")]).toEqual([251, 255]);
  });
  test("iphoneSinInstalar", () => {
    expect(iphoneSinInstalar(IPHONE, false)).toBe(true);
    expect(iphoneSinInstalar(IPHONE, true)).toBe(false);
    expect(iphoneSinInstalar(ANDROID, false)).toBe(false);
  });
  test("iPadOS se anuncia como Macintosh con pantalla tactil", () => {
    const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15";
    expect(iphoneSinInstalar(MAC, false, 5)).toBe(true);
    expect(iphoneSinInstalar(MAC, true, 5)).toBe(false);
    expect(iphoneSinInstalar(MAC, false, 0)).toBe(false);
  });
});

describe("esInstalada", () => {
  test("standalone por media query o navigator.standalone", () => {
    expect(esInstalada(() => ({ matches: true }), false)).toBe(true);
    expect(esInstalada(() => ({ matches: false }), true)).toBe(true);
    expect(esInstalada(() => ({ matches: false }), false)).toBe(false);
  });
});

function simular(sub: unknown) {
  vi.stubGlobal("window", { PushManager: {}, Notification: {} });
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal("Notification", { permission: "granted" });
  vi.stubGlobal("navigator", {
    userAgent: ANDROID,
    maxTouchPoints: 5,
    serviceWorker: { getRegistration: async () => ({ pushManager: { getSubscription: async () => sub } }) },
  });
}
const SUB = { toJSON: () => ({ endpoint: "https://push.example.com/x", keys: { p256dh: "k", auth: "a" } }) };

describe("estadoAvisos con permiso", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    rpc.mockReset();
  });
  test("guarda la suscripcion y queda activo", async () => {
    simular(SUB);
    rpc.mockResolvedValue({ error: null });
    expect(await estadoAvisos()).toBe("activo");
    expect(rpc).toHaveBeenCalledWith("guardar_suscripcion", { p_endpoint: "https://push.example.com/x", p_p256dh: "k", p_auth: "a" });
  });
  test("si el rpc falla queda inactivo", async () => {
    simular(SUB);
    rpc.mockResolvedValue({ error: { message: "x" } });
    expect(await estadoAvisos()).toBe("inactivo");
  });
  test("sin suscripcion queda inactivo", async () => {
    simular(null);
    expect(await estadoAvisos()).toBe("inactivo");
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("urlInterna", () => {
  const o = "https://app.example.com";
  test("rutas internas pasan", () => {
    expect(urlInterna("/olaf/buzon", "olaf", o)).toBe("/olaf/buzon");
    expect(urlInterna("/olaf/finanzas?seccion=pagar&aviso=1", "olaf", o)).toBe("/olaf/finanzas?seccion=pagar&aviso=1");
  });
  test.each(["//evil.com", "/\\evil.com", "/\t/evil.com", "https://evil.com"])("%j cae al inicio", (u) => {
    expect(urlInterna(u, "olaf", o)).toBe("/olaf");
  });
});
