import { build } from "esbuild";
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";

const dest = "docs/pdf-assets";
await mkdir(dest, { recursive: true });
for (const name of ["cmaps", "standard_fonts", "LICENSE"]) {
    await cp("node_modules/pdfjs-dist/" + name, dest + "/" + name, { recursive: true });
}
await cp("node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs", dest + "/worker.js");
await build({ entryPoints: ["src/reader.js"], outfile: "docs/reader.js", bundle: true, format: "esm", minify: true });
const scripts = await Promise.all(["docs/reader.js", dest + "/worker.js"].map(path => readFile(path, "utf8")));
const pack = gzipSync(JSON.stringify(scripts), {level: 9});
const digest = createHash("sha256").update(pack).digest();
await Promise.all(["docs/pdf-core.bin", "login-entry/public/pdf-core.bin"].map(path => writeFile(path, pack)));
await cp(dest + "/LICENSE", "login-entry/public/pdf-license.txt");
await build({
    entryPoints: ["src/reader-boot.js"], outfile: "docs/reader-boot.js", format: "esm", minify: true,
    define: {CORE_VERSION: JSON.stringify(digest.toString("hex").slice(0, 16)), CORE_INTEGRITY: JSON.stringify("sha256-" + digest.toString("base64"))},
});
