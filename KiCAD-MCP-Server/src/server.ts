/**
 * KiCAD MCP Server implementation
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { spawn, execFile, ChildProcess } from "child_process";
import { existsSync, readdirSync } from "fs";
import { join, dirname, resolve, normalize, isAbsolute, delimiter } from "path";
import { fileURLToPath } from "url";
import { logger } from "./logger.js";

// Import tool registration functions
import { registerProjectTools } from "./tools/project.js";
import { registerBoardTools } from "./tools/board.js";
import { registerComponentTools } from "./tools/component.js";
import { registerRoutingTools } from "./tools/routing.js";
import { registerDesignRuleTools } from "./tools/design-rules.js";
import { registerExportTools } from "./tools/export.js";
import { registerSchematicTools } from "./tools/schematic.js";
import { registerLibraryTools } from "./tools/library.js";
import { registerSymbolLibraryTools } from "./tools/library-symbol.js";
import { registerJLCPCBApiTools } from "./tools/jlcpcb-api.js";
import { registerDatasheetTools } from "./tools/datasheet.js";
import { registerFootprintTools } from "./tools/footprint.js";
import { registerSymbolCreatorTools } from "./tools/symbol-creator.js";
import { registerUITools } from "./tools/ui.js";
import { registerFreeroutingTools } from "./tools/freerouting.js";
import { registerRouterTools } from "./tools/router.js";

// Import resource registration functions
import { registerProjectResources } from "./resources/project.js";
import { registerBoardResources } from "./resources/board.js";
import { registerComponentResources } from "./resources/component.js";
import { registerLibraryResources } from "./resources/library.js";

// Import prompt registration functions
import { registerComponentPrompts } from "./prompts/component.js";
import { registerRoutingPrompts } from "./prompts/routing.js";
import { registerDesignPrompts } from "./prompts/design.js";
import { registerFootprintPrompts } from "./prompts/footprint.js";

type LogLevel = "error" | "warn" | "info" | "debug";

export interface KiCADMcpServerOptions {
  logLevel?: LogLevel;
  pythonPath?: string;
  logDir?: string;
}

interface PythonCandidate {
  executable: string;
  source: string;
}

interface PythonValidation {
  executable: string;
  source: string;
  pythonVersion: string;
  pcbnewVersion: string;
  pcbnewPath: string;
}

/**
 * Find the Python executable to use
 * Prioritizes KiCAD's bundled Python because pcbnew is compiled against it.
 */
async function findPythonExecutable(
  scriptPath: string,
  configuredPythonPath?: string,
): Promise<PythonValidation> {
  const candidates = getPythonCandidates(scriptPath, configuredPythonPath);
  const attempted: string[] = [];

  logger.info(`Checking ${candidates.length} Python candidate(s) for pcbnew support`);

  for (const candidate of candidates) {
    const label = `${candidate.executable} (${candidate.source})`;
    attempted.push(label);

    if (isAbsolute(candidate.executable) && !existsSync(candidate.executable)) {
      logger.warn(`Skipping missing Python candidate: ${label}`);
      continue;
    }

    try {
      const validation = await validatePythonCandidate(candidate);
      logger.info(
        `Selected Python: ${validation.executable} (${validation.source}); ` +
          `Python ${validation.pythonVersion}; pcbnew ${validation.pcbnewVersion}`,
      );
      return validation;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logger.warn(`Python candidate failed pcbnew validation: ${label}: ${message}`);
    }
  }

  throw new Error(
    "No usable Python executable with KiCAD pcbnew support was found.\n" +
      "Attempted candidates:\n" +
      attempted.map((item) => `- ${item}`).join("\n") +
      "\nSet KICAD_PYTHON to KiCAD's bundled python.exe, for example " +
      "C:\\Program Files\\KiCad\\10.0\\bin\\python.exe",
  );
}

function getPythonCandidates(scriptPath: string, configuredPythonPath?: string): PythonCandidate[] {
  const isWindows = process.platform === "win32";
  const isMac = process.platform === "darwin";
  const isLinux = !isWindows && !isMac;
  const projectRoot = dirname(dirname(scriptPath));
  const candidates: PythonCandidate[] = [];

  addCandidate(candidates, process.env.KICAD_PYTHON, "KICAD_PYTHON environment variable");
  addCandidate(candidates, configuredPythonPath, "configuration pythonPath");

  if (isWindows) {
    for (const executable of findWindowsKiCadPythonExecutables()) {
      addCandidate(candidates, executable, "auto-detected KiCAD bundled Python");
    }
  } else if (isMac) {
    for (const executable of findMacKiCadPythonExecutables()) {
      addCandidate(candidates, executable, "auto-detected KiCAD bundled Python");
    }
  } else if (isLinux) {
    for (const executable of [
      "/usr/lib/kicad/bin/python3",
      "/usr/local/lib/kicad/bin/python3",
      "/opt/kicad/bin/python3",
    ]) {
      addCandidate(candidates, executable, "auto-detected KiCAD bundled Python");
    }
  }

  const venvPaths = [
    join(projectRoot, "venv", isWindows ? "Scripts" : "bin", isWindows ? "python.exe" : "python"),
    join(projectRoot, ".venv", isWindows ? "Scripts" : "bin", isWindows ? "python.exe" : "python"),
  ];
  for (const venvPath of venvPaths) {
    addCandidate(candidates, venvPath, "project virtual environment");
  }

  if (isWindows) {
    addCandidate(candidates, "python.exe", "system PATH fallback");
  } else {
    addCandidate(candidates, "python3", "system PATH fallback");
  }

  return dedupeCandidates(candidates);
}

function addCandidate(candidates: PythonCandidate[], executable: string | undefined, source: string) {
  const trimmed = executable?.trim();
  if (!trimmed) return;
  candidates.push({ executable: trimmed, source });
}

function dedupeCandidates(candidates: PythonCandidate[]): PythonCandidate[] {
  const seen = new Set<string>();
  return candidates.filter((candidate) => {
    const key =
      process.platform === "win32"
        ? candidate.executable.toLowerCase()
        : candidate.executable;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function findWindowsKiCadPythonExecutables(): string[] {
  const roots = [
    process.env.ProgramFiles ? join(process.env.ProgramFiles, "KiCad") : undefined,
    process.env["ProgramFiles(x86)"] ? join(process.env["ProgramFiles(x86)"], "KiCad") : undefined,
    process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, "Programs", "KiCad") : undefined,
    "C:\\Program Files\\KiCad",
    "C:\\Program Files (x86)\\KiCad",
  ].filter((path): path is string => Boolean(path));

  const executables: string[] = [];
  for (const root of [...new Set(roots.map((item) => normalize(item)))]) {
    if (!existsSync(root)) continue;
    for (const versionDir of getVersionDirectories(root)) {
      const pythonExe = join(root, versionDir, "bin", "python.exe");
      if (existsSync(pythonExe)) {
        executables.push(pythonExe);
      }
    }
  }
  return executables;
}

function findMacKiCadPythonExecutables(): string[] {
  const apps = [
    "/Applications/KiCad/KiCad.app",
    "/Applications/KiCAD/KiCad.app",
    process.env.HOME ? join(process.env.HOME, "Applications", "KiCad", "KiCad.app") : undefined,
  ].filter((path): path is string => Boolean(path));

  const versions = ["Current", "3.13", "3.12", "3.11", "3.10", "3.9"];
  const executables: string[] = [];
  for (const app of apps) {
    for (const version of versions) {
      const pythonExe = join(
        app,
        "Contents",
        "Frameworks",
        "Python.framework",
        "Versions",
        version,
        "bin",
        "python3",
      );
      if (existsSync(pythonExe)) {
        executables.push(pythonExe);
      }
    }
  }
  return executables;
}

function getVersionDirectories(root: string): string[] {
  try {
    return readdirSync(root, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && /^\d+(\.\d+)*$/.test(entry.name))
      .map((entry) => entry.name)
      .sort(compareVersionsDescending);
  } catch {
    return [];
  }
}

function compareVersionsDescending(a: string, b: string): number {
  const left = a.split(".").map((part) => Number.parseInt(part, 10));
  const right = b.split(".").map((part) => Number.parseInt(part, 10));
  const length = Math.max(left.length, right.length);
  for (let i = 0; i < length; i++) {
    const diff = (right[i] ?? 0) - (left[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

async function validatePythonCandidate(candidate: PythonCandidate): Promise<PythonValidation> {
  const diagnosticScript = `
import json
import sys
import pcbnew
version = pcbnew.Version() if hasattr(pcbnew, "Version") else pcbnew.GetBuildVersion()
print(json.dumps({
    "pythonVersion": sys.version.split()[0],
    "pythonExecutable": sys.executable,
    "pcbnewVersion": str(version),
    "pcbnewPath": getattr(pcbnew, "__file__", "<built-in>"),
}))
`;

  const { stdout } = await execFileAsync(
    candidate.executable,
    ["-c", diagnosticScript],
    buildPythonEnv(candidate.executable),
    8000,
  );

  const diagnostics = JSON.parse(stdout.trim()) as {
    pythonVersion: string;
    pythonExecutable?: string;
    pcbnewVersion: string;
    pcbnewPath: string;
  };

  return {
    executable: candidate.executable,
    source: candidate.source,
    pythonVersion: diagnostics.pythonVersion,
    pcbnewVersion: diagnostics.pcbnewVersion,
    pcbnewPath: diagnostics.pcbnewPath,
  };
}

function execFileAsync(
  executable: string,
  args: string[],
  env: NodeJS.ProcessEnv,
  timeout: number,
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile(
      executable,
      args,
      { env, timeout, windowsHide: true },
      (error: Error | null, stdout: string, stderr: string) => {
        if (error) {
          reject(new Error(`${error.message}${stderr ? `\n${stderr.trim()}` : ""}`));
        } else {
          resolve({ stdout, stderr });
        }
      },
    );
  });
}

function buildPythonEnv(pythonExe: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PYTHONUNBUFFERED: "1",
  };

  if (isAbsolute(pythonExe)) {
    try {
      const binDir = dirname(resolve(pythonExe));
      env.PATH = prependPath(process.env.PATH, binDir);
    } catch {
      // Ignore malformed absolute paths; validation will report the real failure.
    }
  }

  return env;
}

function prependPath(currentPath: string | undefined, directory: string): string {
  const parts = (currentPath || "").split(delimiter).filter(Boolean);
  const exists = parts.some((part) =>
    process.platform === "win32"
      ? normalize(part).toLowerCase() === normalize(directory).toLowerCase()
      : normalize(part) === normalize(directory),
  );
  return exists ? parts.join(delimiter) : [directory, ...parts].join(delimiter);
}

/**
 * KiCAD MCP Server class
 */
export class KiCADMcpServer {
  private server: McpServer;
  private pythonProcess: ChildProcess | null = null;
  private kicadScriptPath: string;
  private stdioTransport!: StdioServerTransport;
  private requestQueue: Array<{
    request: any;
    resolve: Function;
    reject: Function;
  }> = [];
  private processingRequest = false;
  private responseBuffer: string = "";
  private pythonEnv: NodeJS.ProcessEnv = {};
  private stopping = false;
  private connected = false;
  private currentRequestHandler: {
    resolve: Function;
    reject: Function;
    timeoutHandle: NodeJS.Timeout;
  } | null = null;

  /**
   * Constructor for the KiCAD MCP Server
   * @param kicadScriptPath Path to the Python KiCAD interface script
   * @param options Server options
   */
  constructor(
    kicadScriptPath: string,
    options: KiCADMcpServerOptions | LogLevel = "info",
  ) {
    const serverOptions = typeof options === "string" ? { logLevel: options } : options;
    // Set up the logger
    logger.setLogLevel(serverOptions.logLevel || "info");
    if (serverOptions.logDir) {
      logger.setLogDir(serverOptions.logDir);
    }

    // Check if KiCAD script exists
    this.kicadScriptPath = kicadScriptPath;
    if (!existsSync(this.kicadScriptPath)) {
      throw new Error(`KiCAD interface script not found: ${this.kicadScriptPath}`);
    }

    // Initialize the MCP server
    this.server = new McpServer({
      name: "kicad-mcp-server",
      version: "2.1.0-alpha",
      description: "MCP server for KiCAD PCB design operations",
    });

    this.pythonEnv = {};
    this.options = serverOptions;

    // Initialize STDIO transport
    this.stdioTransport = new StdioServerTransport();
    this.stdioTransport.onclose = () => {
      logger.info("STDIO transport closed");
      if (!this.stopping) {
        void this.stop().then(() => process.exit(0));
      }
    };
    logger.info("Using STDIO transport for local communication");

    // Register tools, resources, and prompts
    this.registerAll();
  }

  private options: KiCADMcpServerOptions;

  /**
   * Register all tools, resources, and prompts
   */
  private registerAll(): void {
    logger.info("Registering KiCAD tools, resources, and prompts...");

    // Register router tools FIRST (for tool discovery and execution)
    registerRouterTools(this.server, this.callKicadScript.bind(this));

    // Register all tools
    registerProjectTools(this.server, this.callKicadScript.bind(this));
    registerBoardTools(this.server, this.callKicadScript.bind(this));
    registerComponentTools(this.server, this.callKicadScript.bind(this));
    registerRoutingTools(this.server, this.callKicadScript.bind(this));
    registerDesignRuleTools(this.server, this.callKicadScript.bind(this));
    registerExportTools(this.server, this.callKicadScript.bind(this));
    registerSchematicTools(this.server, this.callKicadScript.bind(this));
    registerLibraryTools(this.server, this.callKicadScript.bind(this));
    registerSymbolLibraryTools(this.server, this.callKicadScript.bind(this));
    registerJLCPCBApiTools(this.server, this.callKicadScript.bind(this));
    registerDatasheetTools(this.server, this.callKicadScript.bind(this));
    registerFootprintTools(this.server, this.callKicadScript.bind(this));
    registerSymbolCreatorTools(this.server, this.callKicadScript.bind(this));
    registerUITools(this.server, this.callKicadScript.bind(this));
    registerFreeroutingTools(this.server, this.callKicadScript.bind(this));

    // Register all resources
    registerProjectResources(this.server, this.callKicadScript.bind(this));
    registerBoardResources(this.server, this.callKicadScript.bind(this));
    registerComponentResources(this.server, this.callKicadScript.bind(this));
    registerLibraryResources(this.server, this.callKicadScript.bind(this));

    // Register all prompts
    registerComponentPrompts(this.server);
    registerRoutingPrompts(this.server);
    registerDesignPrompts(this.server);
    registerFootprintPrompts(this.server);

    logger.info("All KiCAD tools, resources, and prompts registered");
  }

  /**
   * Validate prerequisites before starting the server
   */
  private async validatePrerequisites(python: PythonValidation): Promise<boolean> {
    const errors: string[] = [];
    const projectRoot = dirname(dirname(this.kicadScriptPath));

    if (isAbsolute(python.executable) && !existsSync(python.executable)) {
      errors.push(`Python executable not found: ${python.executable}`);
    }

    if (!existsSync(this.kicadScriptPath)) {
      errors.push(`KiCAD interface script not found: ${this.kicadScriptPath}`);
    }

    const distPath = join(projectRoot, "dist", "index.js");
    if (!existsSync(distPath)) {
      errors.push("Project not built. Run: npm run build");
    }

    logger.info(`Node.js version: ${process.version}`);
    logger.info(`Platform: ${process.platform} ${process.arch}`);
    logger.info(`KiCAD Python source: ${python.source}`);
    logger.info(`KiCAD Python executable: ${python.executable}`);
    logger.info(`KiCAD Python version: ${python.pythonVersion}`);
    logger.info(`pcbnew version: ${python.pcbnewVersion}`);
    logger.info(`pcbnew module path: ${python.pcbnewPath}`);

    // Log all errors
    if (errors.length > 0) {
      logger.error("=".repeat(70));
      logger.error("STARTUP VALIDATION FAILED");
      logger.error("=".repeat(70));
      errors.forEach((err) => logger.error(err));
      logger.error("=".repeat(70));

      // Also write to stderr for Claude Desktop to capture
      process.stderr.write("\n" + "=".repeat(70) + "\n");
      process.stderr.write("KiCAD MCP Server - Startup Validation Failed\n");
      process.stderr.write("=".repeat(70) + "\n");
      errors.forEach((err) => process.stderr.write(err + "\n"));
      process.stderr.write("=".repeat(70) + "\n\n");

      return false;
    }

    return true;
  }

  /**
   * Start the MCP server and the Python KiCAD interface
   */
  async start(): Promise<void> {
    try {
      this.stopping = false;
      logger.info("Starting KiCAD MCP server...");

      logger.info(`Starting Python process with script: ${this.kicadScriptPath}`);
      const python = await findPythonExecutable(this.kicadScriptPath, this.options.pythonPath);

      this.pythonEnv = buildPythonEnv(python.executable);

      const isValid = await this.validatePrerequisites(python);
      if (!isValid) {
        throw new Error("Prerequisites validation failed. See logs above for details.");
      }
      this.pythonProcess = spawn(python.executable, [this.kicadScriptPath], {
        stdio: ["pipe", "pipe", "pipe"],
        env: this.pythonEnv,
        windowsHide: true,
      });

      // Listen for process exit
      this.pythonProcess.on("exit", (code, signal) => {
        const message = `Python process exited with code ${code} and signal ${signal}`;
        if (this.stopping) {
          logger.info(message);
        } else {
          logger.error(message);
          this.failPendingRequests(new Error(message));
        }
        this.pythonProcess = null;
      });

      // Listen for process errors
      this.pythonProcess.on("error", (err) => {
        logger.error(`Python process error: ${err.message}`);
      });

      // Set up error logging for stderr
      if (this.pythonProcess.stderr) {
        this.pythonProcess.stderr.on("data", (data: Buffer) => {
          logger.error(`Python stderr: ${data.toString()}`);
        });
      }

      // Set up persistent stdout handler (instead of adding/removing per request)
      if (this.pythonProcess.stdout) {
        this.pythonProcess.stdout.on("data", (data: Buffer) => {
          this.handlePythonResponse(data);
        });
      }

      logger.info("Validating Python interface health... (running asynchronously to prevent MCP timeout)");
      this.callKicadScript("health_check", {}).then((health) => {
        if (!health?.success) {
          logger.warn(`Python interface health check failed: ${JSON.stringify(health)}`);
        } else {
          logger.info(
            `Python interface healthy: backend=${health.backend}, pcbnew=${health.pcbnewVersion}`,
          );
        }
      }).catch((error) => {
        logger.warn(`Python interface health check threw error: ${error.message}`);
      });

      // Connect server to STDIO transport
      logger.info("Connecting MCP server to STDIO transport...");
      try {
        await this.server.connect(this.stdioTransport);
        this.connected = true;
        logger.info("Successfully connected to STDIO transport");
      } catch (error) {
        logger.error(`Failed to connect to STDIO transport: ${error}`);
        throw error;
      }

      // Write a ready message to stderr (for debugging)
      process.stderr.write("KiCAD MCP SERVER READY\n");

      logger.info("KiCAD MCP server started and ready");
    } catch (error) {
      logger.error(`Failed to start KiCAD MCP server: ${error}`);
      throw error;
    }
  }

  /**
   * Stop the MCP server and clean up resources
   */
  async stop(): Promise<void> {
    logger.info("Stopping KiCAD MCP server...");
    this.stopping = true;
    this.failPendingRequests(new Error("KiCAD MCP server is shutting down"));

    if (this.connected) {
      try {
        await this.server.close();
        this.connected = false;
      } catch (error) {
        logger.warn(`Error closing MCP transport: ${error}`);
      }
    }

    // Kill the Python process if it's running
    if (this.pythonProcess) {
      await this.stopPythonProcess(this.pythonProcess);
      this.pythonProcess = null;
    }

    logger.info("KiCAD MCP server stopped");
  }

  private async stopPythonProcess(child: ChildProcess): Promise<void> {
    await new Promise<void>((resolveStop) => {
      if (child.exitCode !== null || child.signalCode !== null) {
        resolveStop();
        return;
      }

      const timeout = setTimeout(() => {
        if (!child.killed) {
          child.kill();
        }
        resolveStop();
      }, 2000);

      child.once("exit", () => {
        clearTimeout(timeout);
        resolveStop();
      });

      child.stdin?.end();
      if (!child.killed) {
        child.kill();
      }
    });
  }

  private failPendingRequests(error: Error): void {
    if (this.currentRequestHandler) {
      clearTimeout(this.currentRequestHandler.timeoutHandle);
      this.currentRequestHandler.reject(error);
      this.currentRequestHandler = null;
    }

    for (const queued of this.requestQueue.splice(0)) {
      queued.reject(error);
    }

    this.responseBuffer = "";
    this.processingRequest = false;
  }

  /**
   * Call the KiCAD scripting interface to execute commands
   *
   * @param command The command to execute
   * @param params The parameters for the command
   * @returns The result of the command execution
   */
  private async callKicadScript(command: string, params: any): Promise<any> {
    return new Promise((resolve, reject) => {
      // Check if Python process is running
      if (!this.pythonProcess) {
        logger.error("Python process is not running");
        reject(new Error("Python process for KiCAD scripting is not running"));
        return;
      }

      // Determine timeout based on command type
      // DRC and export operations need longer timeouts for large boards
      let commandTimeout = 30000; // Default 30 seconds
      const longRunningCommands = [
        "run_drc",
        "export_gerber",
        "export_pdf",
        "export_3d",
        "sync_schematic_to_board",
        "list_schematic_nets",
        "list_schematic_labels",
        "get_schematic_view",
      ];
      if (longRunningCommands.includes(command)) {
        commandTimeout = 600000; // 10 minutes for long operations
        logger.info(`Using extended timeout (${commandTimeout / 1000}s) for command: ${command}`);
      }

      // Add request to queue with timeout info
      this.requestQueue.push({
        request: { command, params, timeout: commandTimeout },
        resolve,
        reject,
      });

      // Process the queue if not already processing
      if (!this.processingRequest) {
        this.processNextRequest();
      }
    });
  }

  /**
   * Handle incoming data from Python process stdout
   * This is a persistent handler that processes all responses
   */
  private handlePythonResponse(data: Buffer): void {
    const chunk = data.toString();
    logger.debug(`Received data chunk: ${chunk.length} bytes`);
    this.responseBuffer += chunk;

    // Try to parse complete JSON responses (may have multiple or partial)
    this.tryParseResponse();
  }

  /**
   * Try to parse a complete JSON response from the buffer.
   *
   * Responses from the Python side are single-line JSON terminated by '\n'
   * (written via _write_response).  The buffer may also contain non-JSON
   * preamble lines (e.g. C-level warnings from pcbnew that leaked to the
   * response fd before the redirect took effect).
   *
   * Strategy:
   *  1. Fast path: JSON.parse(buffer) — works for clean, complete responses
   *     (JSON.parse tolerates trailing whitespace/newlines).
   *  2. If that fails and the buffer has no '\n' yet, the response line is
   *     still arriving in chunks — keep collecting.
   *  3. If the buffer has '\n', split into lines and search from the END for
   *     a parseable JSON line.  This avoids prematurely resolving with a
   *     truncated JSON object when a large response is still chunking in.
   */
  private tryParseResponse(): void {
    if (!this.currentRequestHandler) {
      // No pending request, clear buffer if it has data (shouldn't happen)
      if (this.responseBuffer.trim()) {
        logger.warn(
          `Received data with no pending request: ${this.responseBuffer.substring(0, 100)}...`,
        );
        this.responseBuffer = "";
      }
      return;
    }

    let result: any;

    // Fast path: try to parse the response as JSON.  Handles the common
    // case of a clean, complete JSON response (possibly with trailing \n).
    try {
      result = JSON.parse(this.responseBuffer);
    } catch {
      // Direct parse failed.  Either the response is still arriving in
      // chunks, or the buffer has non-JSON preamble from pcbnew.
      //
      // The Python side writes each response as a single line of JSON
      // terminated by \n.  We use the newline as the completion signal:
      // if there is no \n in the buffer yet, the JSON line is still
      // being assembled from chunks — keep collecting.
      if (!this.responseBuffer.includes("\n")) {
        return;
      }

      // Buffer contains newline(s).  Split into lines and look for a
      // complete JSON object, searching from the END so that preamble
      // lines (which may themselves contain '{') are skipped.
      const lines = this.responseBuffer.split("\n");
      let jsonLineIndex = -1;

      for (let i = lines.length - 1; i >= 0; i--) {
        const line = lines[i].trim();
        if (line.length === 0) continue;
        if (!line.startsWith("{")) continue;

        try {
          result = JSON.parse(line);
          jsonLineIndex = i;
          break;
        } catch {
          // Looks like JSON but doesn't parse — could be an incomplete
          // final line still being chunked.  Keep collecting.
          continue;
        }
      }

      if (jsonLineIndex < 0) {
        // No parseable JSON line found yet.  Either only preamble has
        // arrived, or the JSON line is split across the last \n boundary
        // and is still incomplete.  Keep collecting.
        return;
      }

      // Log any preceding non-JSON lines as preamble
      const preambleLines = lines.slice(0, jsonLineIndex).filter((l) => l.trim().length > 0);
      if (preambleLines.length > 0) {
        logger.warn(
          `Stripped non-JSON preamble from Python response: ${preambleLines.join(" | ")}`,
        );
      }
    }

    // If we get here, we have a valid JSON response
    logger.debug(`Completed KiCAD command with result: ${result.success ? "success" : "failure"}`);

    // Clear the timeout since we got a response
    if (this.currentRequestHandler.timeoutHandle) {
      clearTimeout(this.currentRequestHandler.timeoutHandle);
    }

    // Get the handler before clearing
    const handler = this.currentRequestHandler;

    // Clear state
    this.responseBuffer = "";
    this.currentRequestHandler = null;
    this.processingRequest = false;

    // Resolve the promise with the result
    handler.resolve(result);

    // Process next request if any
    setTimeout(() => this.processNextRequest(), 0);
  }

  /**
   * Process the next request in the queue
   */
  private processNextRequest(): void {
    // If no more requests or already processing, return
    if (this.requestQueue.length === 0 || this.processingRequest) {
      return;
    }

    // Set processing flag
    this.processingRequest = true;

    // Get the next request
    const { request, resolve, reject } = this.requestQueue.shift()!;

    try {
      logger.debug(`Processing KiCAD command: ${request.command}`);

      // Format the command and parameters as JSON
      const requestStr = JSON.stringify(request);

      // Clear response buffer for new request
      this.responseBuffer = "";

      // Set a timeout (use command-specific timeout or default)
      const timeoutDuration = request.timeout || 30000;
      const timeoutHandle = setTimeout(() => {
        logger.error(`Command timeout after ${timeoutDuration / 1000}s: ${request.command}`);
        logger.error(`Buffer contents: ${this.responseBuffer.substring(0, 200)}...`);

        // Clear state
        this.responseBuffer = "";
        this.currentRequestHandler = null;
        this.processingRequest = false;

        // Reject the promise
        reject(new Error(`Command timeout after ${timeoutDuration / 1000}s: ${request.command}`));

        // Process next request
        setTimeout(() => this.processNextRequest(), 0);
      }, timeoutDuration);

      // Store the current request handler
      this.currentRequestHandler = { resolve, reject, timeoutHandle };

      // Write the request to the Python process
      logger.debug(`Sending request: ${requestStr}`);
      this.pythonProcess?.stdin?.write(requestStr + "\n");
    } catch (error) {
      logger.error(`Error processing request: ${error}`);

      // Reset processing flag
      this.processingRequest = false;
      this.currentRequestHandler = null;

      // Process next request
      setTimeout(() => this.processNextRequest(), 0);

      // Reject the promise
      reject(error);
    }
  }
}

interface CliOptions {
  configPath?: string;
}

function parseCommandLineArgs(args: string[]): CliOptions {
  let configPath: string | undefined;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--config" && i + 1 < args.length) {
      configPath = args[i + 1];
      i++;
    }
  }

  return { configPath };
}

function getDefaultKiCADScriptPath(): string {
  return join(dirname(dirname(fileURLToPath(import.meta.url))), "python", "kicad_interface.py");
}

function setupGracefulShutdown(server: KiCADMcpServer): void {
  let shuttingDown = false;
  const shutdown = async (reason: string, exitCode: number) => {
    if (shuttingDown) return;
    shuttingDown = true;

    try {
      logger.info(`${reason}. Shutting down...`);
      await server.stop();
      logger.info("Server shutdown complete. Exiting...");
      process.exit(exitCode);
    } catch (error) {
      logger.error(`Error during shutdown: ${error}`);
      process.exit(1);
    }
  };

  process.on("SIGINT", () => {
    void shutdown("Received SIGINT signal", 0);
  });

  process.on("SIGTERM", () => {
    void shutdown("Received SIGTERM signal", 0);
  });

  process.on("uncaughtException", (error) => {
    logger.error(`Uncaught exception: ${error.stack || error.message}`);
    void shutdown("Uncaught exception", 1);
  });

  process.on("unhandledRejection", (reason) => {
    logger.error(`Unhandled promise rejection: ${reason}`);
    void shutdown("Unhandled promise rejection", 1);
  });
}

export async function runKiCADMcpServer(args: string[] = process.argv.slice(2)): Promise<void> {
  const { loadConfig } = await import("./config.js");
  const options = parseCommandLineArgs(args);
  const config = await loadConfig(options.configPath);
  const server = new KiCADMcpServer(getDefaultKiCADScriptPath(), {
    logLevel: config.logLevel,
    pythonPath: config.pythonPath,
    logDir: config.logDir,
  });

  await server.start();
  setupGracefulShutdown(server);

  logger.info("KiCAD MCP server started with STDIO transport");
}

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
