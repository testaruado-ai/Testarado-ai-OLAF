import { Font } from "@react-pdf/renderer";

let registered = false;
/** react-pdf solo lee TTF/WOFF (no woff2 ni variables); `base` es la carpeta o URL de public/fonts. */
export function registerPdfFonts(base: string) {
  if (registered) return;
  registered = true;
  Font.register({ family: "Fraunces", src: `${base}/fraunces-600.woff`, fontWeight: 600 });
  Font.register({ family: "Firma", src: `${base}/dancing-script-600.woff`, fontWeight: 600 });
  Font.register({
    family: "Inter",
    fonts: [
      { src: `${base}/inter-400.woff`, fontWeight: 400 },
      { src: `${base}/inter-600.woff`, fontWeight: 600 },
    ],
  });
  Font.registerHyphenationCallback((w) => [w]); // sin guiones automaticos en nombres de vino
}
