/**
 * KiCAD Model Context Protocol Server
 * Main entry point
 */

import { runKiCADMcpServer, KiCADMcpServer } from "./server.js";
import { logger } from "./logger.js";

runKiCADMcpServer().catch((error) => {
  logger.error(`Failed to start KiCAD MCP server: ${error.stack || error}`);
  process.exit(1);
});

export { KiCADMcpServer };
