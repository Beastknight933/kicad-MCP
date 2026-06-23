# MCP Client Configuration

The supported entrypoint is the Node stdio server:

```text
dist/index.js
```

`dist/server.js` remains a compatibility entrypoint for older configs.

## Cline On Windows 11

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

On Windows, prefer `KICAD_PYTHON` over `PYTHONPATH`. KiCad 10's `pcbnew` module is loaded correctly by KiCad's bundled Python runtime, not by external virtual environments.

## Claude Desktop

Use the same `mcpServers` shape as Cline:

```json
{
  "mcpServers": {
    "kicad": {
      "command": "node",
      "args": ["/path/to/KiCAD-MCP-Server/dist/index.js"],
      "env": {
        "KICAD_PYTHON": "/path/to/kicad/bundled/python",
        "NODE_ENV": "production",
        "LOG_LEVEL": "info"
      }
    }
  }
}
```

## VS Code MCP

```json
{
  "servers": {
    "KiCAD-MCP-Server": {
      "type": "stdio",
      "command": "C:\\Program Files\\nodejs\\node.exe",
      "args": ["${workspaceFolder}\\dist\\index.js"],
      "env": {
        "KICAD_PYTHON": "C:\\Program Files\\KiCad\\10.0\\bin\\python.exe",
        "NODE_ENV": "production",
        "LOG_LEVEL": "info"
      }
    }
  }
}
```

## Environment Variables

| Variable | Purpose | Recommended Windows value |
| --- | --- | --- |
| `KICAD_PYTHON` | Explicit KiCad-bundled Python runtime | `C:\Program Files\KiCad\10.0\bin\python.exe` |
| `LOG_LEVEL` | Server logging verbosity | `info` or `debug` |
| `KICAD_AUTO_LAUNCH` | Auto-launch KiCad UI for UI tools | `false` |
| `KICAD_BACKEND` | Force backend, usually not needed | `auto` |
| `KICAD_MCP_DEV` | Extra developer logs/artifacts | `0` |

## Verification

```powershell
npm run build
& "C:\Program Files\KiCad\10.0\bin\python.exe" -c "import pcbnew; print(pcbnew.Version())"
```

Then start the server manually:

```powershell
$env:KICAD_PYTHON = "C:\Program Files\KiCad\10.0\bin\python.exe"
node .\dist\index.js
```

Expected stderr includes:

```text
KiCAD MCP SERVER READY
```

Press `Ctrl+C` to verify clean shutdown logging.
