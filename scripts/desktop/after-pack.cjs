// electron-builder always leaves node_modules out of extraResources, but the Next.js standalone
// server needs the modules it traced. Copy them in after packing, before the installer is made.
const { cpSync, existsSync } = require("node:fs");
const { join } = require("node:path");

exports.default = async function afterPack(context) {
  const source = join(context.packager.projectDir, ".next", "standalone", "node_modules");
  const resources = context.electronPlatformName === "darwin"
    ? join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`, "Contents", "Resources")
    : join(context.appOutDir, "resources");
  const target = join(resources, "app-server", "node_modules");
  if (!existsSync(source)) throw new Error("Run npm run desktop:build first: " + source + " is missing.");
  cpSync(source, target, { recursive: true, dereference: true });
};
