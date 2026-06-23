# Windows 11 / KiCad 10 Troubleshooting

This guide targets Windows 11, KiCad 10.0.x, Node.js, and stdio MCP clients such as Cline.

## Recommended Cline Config

Use the Node wrapper and KiCad's bundled Python runtime:

```json
{
  "mcpServers": {
    "kicad": {
      "command": "C:\\Program Files\\nodejs\\node.exe",
      "args": [
        "C:\\path\\to\\KiCAD-MCP-Server\\dist\\index.js"
      ],
      "env": {
        "KICAD_PYTHON": "C:\\Program Files\\KiCad\\10.0\\bin\\python.exe",
        "NODE_ENV": "production",
        "LOG_LEVEL": "info",
        "KICAD_AUTO_LAUNCH": "false"
      }
    }
  }
}
```

`dist/server.js` is kept as a compatibility entrypoint, but new configs should use `dist/index.js`.

## Quick Checks

```powershell
node --version
npm install
npm run build
& "C:\Program Files\KiCad\10.0\bin\python.exe" -c "import pcbnew; print(pcbnew.Version())"
```

Expected KiCad Python output for KiCad 10.0.1:

```text
10.0.1
```

Do not use an external virtual environment for `pcbnew` on Windows. KiCad's `_pcbnew.pyd` must be loaded by KiCad's bundled Python from `C:\Program Files\KiCad\10.0\bin\python.exe`.

## Automated Setup

```powershell
.\setup-windows.ps1 -ClientType cline
```

The setup script detects the newest installed KiCad version, validates `pcbnew`, builds TypeScript, writes `windows-mcp-config.json`, and runs an MCP `initialize` handshake probe.

## Manual Startup Probe

Run from the repository root:

```powershell
$env:KICAD_PYTHON = "C:\Program Files\KiCad\10.0\bin\python.exe"
node .\dist\index.js
```

The server logs to stderr and should print:

```text
KiCAD MCP SERVER READY
```

The process then waits for MCP JSON-RPC messages on stdin. Press `Ctrl+C` to stop it; shutdown should be logged.

## Logs

Server logs:

```text
%USERPROFILE%\.kicad-mcp\logs
```

Useful startup lines include:

- selected Python executable
- Python version
- `pcbnew` version
- `pcbnew` module path
- MCP stdio connection status

## Common Fixes

- `Connection closed`: confirm the client runs `dist/index.js` or the rebuilt compatibility `dist/server.js`, not an old stale file.
- `ModuleNotFoundError: pcbnew`: set `KICAD_PYTHON` to KiCad's bundled `python.exe`; do not point to `.venv` or system Python.
- DLL load failure for `_pcbnew.pyd`: remove external Python/venv from the MCP config and use KiCad's bundled Python.
- No ready log: run `npm run build`, then inspect stderr and `%USERPROFILE%\.kicad-mcp\logs`.
- Wrong KiCad version: update `KICAD_PYTHON` or rerun `.\setup-windows.ps1 -ClientType cline`.

## Success Checklist

- [ ] KiCad 10.0.x is installed.
- [ ] `C:\Program Files\KiCad\10.0\bin\python.exe` imports `pcbnew`.
- [ ] `npm run build` creates `dist\index.js` and `dist\server.js`.
- [ ] MCP config uses `KICAD_PYTHON`, not `PYTHONPATH`, on Windows.
- [ ] Cline completes initialization and lists KiCad tools.
