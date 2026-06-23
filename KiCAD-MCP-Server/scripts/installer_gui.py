import os
import sys
import json
import subprocess
import tkinter as tk
from tkinter import messagebox
from tkinter import ttk

class MCPInstallerGUI:
    def __init__(self, root):
        self.root = root
        self.root.title("KiCAD MCP Server Installer")
        self.root.geometry("450x350")
        self.root.resizable(False, False)

        # Style
        style = ttk.Style()
        style.configure("TCheckbutton", font=("Arial", 11))
        style.configure("TButton", font=("Arial", 11, "bold"))
        style.configure("TLabel", font=("Arial", 10))

        # Title
        title = tk.Label(root, text="Configure KiCAD MCP Server", font=("Arial", 14, "bold"))
        title.pack(pady=15)

        desc = tk.Label(root, text="Select the AI assistants you want to connect to:", font=("Arial", 10))
        desc.pack(pady=5)

        # Variables
        self.antigravity_var = tk.BooleanVar(value=True)
        self.cline_var = tk.BooleanVar(value=True)
        self.claude_desktop_var = tk.BooleanVar(value=False)
        self.claude_code_var = tk.BooleanVar(value=False)

        # Checkboxes
        frame = tk.Frame(root)
        frame.pack(pady=10, padx=50, fill="both", expand=True)

        ttk.Checkbutton(frame, text="Antigravity (Google Gemini)", variable=self.antigravity_var).pack(anchor="w", pady=5)
        ttk.Checkbutton(frame, text="Cline (VS Code Extension)", variable=self.cline_var).pack(anchor="w", pady=5)
        ttk.Checkbutton(frame, text="Claude Desktop", variable=self.claude_desktop_var).pack(anchor="w", pady=5)
        ttk.Checkbutton(frame, text="Claude Code (CLI)", variable=self.claude_code_var).pack(anchor="w", pady=5)

        # Buttons Frame
        btn_frame = tk.Frame(root)
        btn_frame.pack(pady=20)

        # Install Button
        self.install_btn = ttk.Button(btn_frame, text="Install", command=self.install)
        self.install_btn.pack(side="left", padx=10, ipadx=10, ipady=5)
        
        # Uninstall Button
        self.uninstall_btn = ttk.Button(btn_frame, text="Uninstall", command=self.uninstall)
        self.uninstall_btn.pack(side="left", padx=10, ipadx=10, ipady=5)
        
        # Determine path to server
        if getattr(sys, 'frozen', False):
            # Running as pyinstaller bundle
            self.base_dir = os.path.dirname(sys.executable)
        else:
            # Running as python script
            self.base_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
            
        self.server_path = os.path.join(self.base_dir, "dist", "server.js").replace("\\", "/")

    def remove_json_config(self, filepath, name):
        try:
            if not os.path.exists(filepath):
                return True, "Config file not found (already uninstalled)"
                
            with open(filepath, 'r', encoding='utf-8') as f:
                try:
                    config = json.load(f)
                except Exception:
                    return False, "Failed to parse config file"
            
            if "mcpServers" in config and name in config["mcpServers"]:
                del config["mcpServers"][name]
                
                with open(filepath, 'w', encoding='utf-8') as f:
                    json.dump(config, f, indent=2)
                return True, ""
            return True, "Server not found in config"
        except Exception as e:
            return False, str(e)

    def update_json_config(self, filepath, name, command, args):
        try:
            config = {}
            if os.path.exists(filepath):
                with open(filepath, 'r', encoding='utf-8') as f:
                    try:
                        config = json.load(f)
                    except Exception:
                        pass
            
            if "mcpServers" not in config:
                config["mcpServers"] = {}
                
            config["mcpServers"][name] = {
                "command": command,
                "args": args
            }
            
            # Ensure dir exists
            dirname = os.path.dirname(filepath)
            if dirname:
                os.makedirs(dirname, exist_ok=True)
            
            with open(filepath, 'w', encoding='utf-8') as f:
                json.dump(config, f, indent=2)
            return True, ""
        except Exception as e:
            return False, str(e)

    def uninstall(self):
        success_msgs = []
        error_msgs = []
        server_name = "kicad-mcp-server"

        # 1. Antigravity
        if self.antigravity_var.get():
            cfg_path = os.path.expanduser("~/.gemini/config/mcp_config.json")
            ok, err = self.remove_json_config(cfg_path, server_name)
            if ok:
                success_msgs.append("Antigravity uninstalled.")
            else:
                error_msgs.append(f"Antigravity: {err}")

        # 2. Cline
        if self.cline_var.get():
            appdata = os.environ.get("APPDATA", os.path.expanduser("~/.config"))
            cfg_path = os.path.join(appdata, "Code", "User", "globalStorage", "saoudrizwan.claude-dev", "settings", "cline_mcp_settings.json")
            ok, err = self.remove_json_config(cfg_path, server_name)
            if ok:
                success_msgs.append("Cline uninstalled.")
            else:
                error_msgs.append(f"Cline: {err}")

        # 3. Claude Desktop
        if self.claude_desktop_var.get():
            appdata = os.environ.get("APPDATA", os.path.expanduser("~/.config"))
            cfg_path = os.path.join(appdata, "Claude", "claude_desktop_config.json")
            ok, err = self.remove_json_config(cfg_path, server_name)
            if ok:
                success_msgs.append("Claude Desktop uninstalled.")
            else:
                error_msgs.append(f"Claude Desktop: {err}")

        # 4. Claude Code
        if self.claude_code_var.get():
            try:
                cmd = ["claude", "mcp", "remove", server_name]
                subprocess.run(cmd, check=True, capture_output=True, shell=True)
                success_msgs.append("Claude Code uninstalled.")
            except Exception as e:
                error_msgs.append(f"Claude Code: failed to run 'claude mcp remove' ({str(e)})")

        # Summary
        if not success_msgs and not error_msgs:
            messagebox.showinfo("Nothing selected", "No assistants were selected for uninstallation.")
            return

        msg = ""
        if success_msgs:
            msg += "Successfully uninstalled:\\n- " + "\\n- ".join(success_msgs) + "\\n\\n"
        if error_msgs:
            msg += "Errors encountered:\\n- " + "\\n- ".join(error_msgs)
        
        if error_msgs:
            messagebox.showwarning("Uninstallation Completed with Warnings", msg)
        else:
            messagebox.showinfo("Uninstallation Complete", msg)

    def install(self):
        if not os.path.exists(self.server_path):
            messagebox.showerror("Error", f"Could not find the server.js file at:\\n{self.server_path}\\n\\nPlease ensure you build the project first or run this installer from the project root.")
            return

        success_msgs = []
        error_msgs = []

        mcp_cmd = "node"
        mcp_args = [self.server_path]
        server_name = "kicad-mcp-server"

        # 1. Antigravity
        if self.antigravity_var.get():
            cfg_path = os.path.expanduser("~/.gemini/config/mcp_config.json")
            ok, err = self.update_json_config(cfg_path, server_name, mcp_cmd, mcp_args)
            if ok:
                success_msgs.append("Antigravity configured.")
            else:
                error_msgs.append(f"Antigravity: {err}")

        # 2. Cline
        if self.cline_var.get():
            appdata = os.environ.get("APPDATA", os.path.expanduser("~/.config"))
            cfg_path = os.path.join(appdata, "Code", "User", "globalStorage", "saoudrizwan.claude-dev", "settings", "cline_mcp_settings.json")
            ok, err = self.update_json_config(cfg_path, server_name, mcp_cmd, mcp_args)
            if ok:
                success_msgs.append("Cline configured.")
            else:
                error_msgs.append(f"Cline: {err}")

        # 3. Claude Desktop
        if self.claude_desktop_var.get():
            appdata = os.environ.get("APPDATA", os.path.expanduser("~/.config"))
            cfg_path = os.path.join(appdata, "Claude", "claude_desktop_config.json")
            ok, err = self.update_json_config(cfg_path, server_name, mcp_cmd, mcp_args)
            if ok:
                success_msgs.append("Claude Desktop configured.")
            else:
                error_msgs.append(f"Claude Desktop: {err}")

        # 4. Claude Code
        if self.claude_code_var.get():
            try:
                cmd = ["claude", "mcp", "add", server_name, mcp_cmd, self.server_path]
                subprocess.run(cmd, check=True, capture_output=True, shell=True)
                success_msgs.append("Claude Code configured.")
            except Exception as e:
                # Fallback, maybe Claude is not installed or not in PATH
                error_msgs.append(f"Claude Code: failed to run 'claude mcp add' - is it installed? ({str(e)})")

        # Summary
        if not success_msgs and not error_msgs:
            messagebox.showinfo("Nothing selected", "No assistants were selected for configuration.")
            return

        msg = ""
        if success_msgs:
            msg += "Successfully configured:\\n- " + "\\n- ".join(success_msgs) + "\\n\\n"
        if error_msgs:
            msg += "Errors encountered:\\n- " + "\\n- ".join(error_msgs)
        
        if error_msgs:
            messagebox.showwarning("Installation Completed with Warnings", msg)
        else:
            messagebox.showinfo("Installation Complete", msg)

if __name__ == "__main__":
    root = tk.Tk()
    app = MCPInstallerGUI(root)
    root.mainloop()
