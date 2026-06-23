# Antigravity KiCAD MCP Server Setup Guide

This guide will walk you through setting up the KiCAD MCP Server to work seamlessly with the Antigravity AI coding assistant. Even if you're not an expert, following these steps will get everything running perfectly!

## 📌 Phase 1: Install Required Software
Before we configure the server, your PC needs two pieces of software to run the KiCAD tools.

### 1. Install KiCAD (9.0 or 10.0+)
1. Go to the [KiCAD Windows Download Page](https://www.kicad.org/download/windows/).
2. Download the installer for the latest version.
3. Run the installer. **Important:** Leave all default options checked during installation. Specifically, make sure the **Python scripting module** is included (it usually is by default).

### 2. Install Node.js
1. Go to the [Node.js Download Page](https://nodejs.org/).
2. Download the "LTS" (Long Term Support) version for Windows.
3. Run the installer and keep clicking "Next" to use the default settings until it finishes.

### 3. Install Git (If you don't have it)
1. Go to the [Git Download Page](https://git-scm.com/downloads/win).
2. Download and install Git using the default settings.

---

## 📌 Phase 2: Clone the Project
We need to download the source code for the MCP server. 

1. Open PowerShell by pressing the **Windows Key**, typing `PowerShell`, and hitting **Enter**.
2. Navigate to where you want to download the project (for example, your Documents folder):
   ```powershell
   cd "$HOME\Documents"
   ```
3. Clone the repository and enter the directory:
   ```powershell
   git clone https://github.com/kicad-ai-community/KiCAD-MCP-Server.git
   cd KiCAD-MCP-Server
   ```

---

## 📌 Phase 3: Run the Setup Script
Now we will use an automated script that links everything together, installs dependencies, builds the project, and configures Antigravity.

### 1. Execute the Setup Command
While still in the `KiCAD-MCP-Server` folder in PowerShell, copy the exact command below, paste it, and press **Enter**:

```powershell
powershell -ExecutionPolicy Bypass -File .\setup-windows.ps1 -ClientType antigravity
```

**What this does:**
* `-ExecutionPolicy Bypass`: Allows the script to run without being blocked by Windows security settings.
* `.\setup-windows.ps1`: Runs the automated setup script.
* `-ClientType antigravity`: Tells the script specifically to configure itself for the Antigravity agent!

---

## 📌 Phase 4: Start Designing!
The script will take a few moments to install packages and build the code. 
1. Wait until you see the green text saying `[OK] Setup completed successfully!`.
2. Open your Antigravity assistant. (If it was already open, you may need to reload your window or restart the extension so it sees the new configuration).
3. The script automatically placed the configuration file exactly where Antigravity looks for it (`~/.gemini/config/mcp_config.json`), so the KiCAD tools will be instantly available.

You can now start telling Antigravity to do things like:
> *"Create a new KiCAD project called 'SensorBoard'."*
> *"Place an STM32 microcontroller on my schematic."*
> *"Route the power traces on the PCB."*

Enjoy your automated PCB design!
