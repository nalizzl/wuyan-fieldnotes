import { build } from "esbuild";
import { cp, mkdir } from "node:fs/promises";

const dest = "docs/pdf-assets";
await mkdir(dest, { recursive: true });
for (const name of ["cmaps", "standard_fonts", "LICENSE"]) {
    await cp("node_modules/pdfjs-dist/" + name, dest + "/" + name, { recursive: true });
}
await cp("node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs", dest + "/worker.js");
await build({ entryPoints: ["src/reader.js"], outfile: "docs/reader.js", bundle: true, format: "esm", minify: true });
