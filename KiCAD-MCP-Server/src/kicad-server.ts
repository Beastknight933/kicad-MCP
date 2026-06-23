/**
 * Legacy entrypoint kept for older configs that referenced dist/kicad-server.js.
 */

import { normalize, resolve } from "path";
import { fileURLToPath } from "url";
import { runKiCADMcpServer, KiCADMcpServer } from "./server.js";
import { logger } from "./logger.js";

function isDirectlyExecuted(): boolean {
  const invoked = process.argv[1];
  if (!invoked) return false;

  const currentPath = normalize(resolve(fileURLToPath(import.meta.url)));
  const invokedPath = normalize(resolve(invoked));

  return process.platform === "win32"
    ? currentPath.toLowerCase() === invokedPath.toLowerCase()
    : currentPath === invokedPath;
}

if (isDirectlyExecuted()) {
  runKiCADMcpServer().catch((error) => {
    logger.error(`Failed to start KiCAD MCP server: ${error.stack || error}`);
    process.exit(1);
  });
}

export { KiCADMcpServer, runKiCADMcpServer };
