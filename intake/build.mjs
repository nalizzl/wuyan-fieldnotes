import {build} from "esbuild";
import {mkdir, copyFile} from "node:fs/promises";

await mkdir("intake/dist", {recursive:true});
for (const file of ["index.html", "_worker.js", "_headers"]) {
    await copyFile("intake/" + file, "intake/dist/" + file);
}
await copyFile("docs/style.css", "intake/dist/style.css");
await build({entryPoints:["intake/main.tsx"], outfile:"intake/dist/intake.js", bundle:true, jsx:"automatic", minify:true, legalComments:"inline"});
