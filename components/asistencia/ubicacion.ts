export type Ubicacion = { lat: number; lng: number; accuracy: number };

/** Codigo de GeolocationPositionError: 1 = permiso negado; 2 y 3 = no hay senal o tardo. */
export const ubicacionError = (code: number): "negado" | "sin_gps" => (code === 1 ? "negado" : "sin_gps");

export const leerUbicacion = (): Promise<Ubicacion | "negado" | "sin_gps"> =>
  new Promise((resolve) => {
    if (!("geolocation" in navigator)) return resolve("sin_gps");
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
      (e) => resolve(ubicacionError(e.code)),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  });
