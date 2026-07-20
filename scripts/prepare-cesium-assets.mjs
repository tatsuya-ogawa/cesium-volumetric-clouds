import { cp, mkdir, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cesiumRoot = join(root, "node_modules", "cesium", "Build", "Cesium");
const targetRoot = join(root, "public", "cesium");
const staticDirectories = ["Assets", "ThirdParty", "Widgets", "Workers"];

await rm(targetRoot, { recursive: true, force: true });
await mkdir(targetRoot, { recursive: true });

await Promise.all(
  staticDirectories.map((directory) =>
    cp(join(cesiumRoot, directory), join(targetRoot, directory), {
      recursive: true,
    }),
  ),
);
await cp(join(cesiumRoot, "..", "..", "LICENSE.md"), join(targetRoot, "LICENSE.md"));

console.log(`Prepared Cesium runtime assets in ${targetRoot}`);
