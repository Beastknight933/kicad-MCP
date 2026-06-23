#!/bin/bash
# Interactive Linux/macOS Installer for KiCAD MCP Server

echo "===================================================="
echo "    KiCAD MCP Server Interactive Configuration      "
echo "===================================================="
echo ""

# Ensure we are in the root directory (so we can find dist/server.js)
SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" &> /dev/null && pwd )"
BASE_DIR="$(dirname "$SCRIPT_DIR")"
SERVER_PATH="$BASE_DIR/dist/server.js"

if [ ! -f "$SERVER_PATH" ]; then
    echo "Error: Could not find server.js at $SERVER_PATH"
    echo "Please build the project first."
    exit 1
fi

echo "Found server at: $SERVER_PATH"
echo ""

# Helper to update JSON
update_json_config() {
    local config_file="$1"
    local server_name="$2"
    local mcp_cmd="$3"
    local mcp_arg="$4"

    mkdir -p "$(dirname "$config_file")"
    
    if [ ! -f "$config_file" ]; then
        echo "{ \"mcpServers\": {} }" > "$config_file"
    fi

    # Use node to quickly mutate the JSON
    node -e "
        const fs = require('fs');
        const file = '$config_file';
        let config = {};
        try {
            config = JSON.parse(fs.readFileSync(file, 'utf8'));
        } catch(e) {}
        if (!config.mcpServers) config.mcpServers = {};
        config.mcpServers['$server_name'] = {
            command: '$mcp_cmd',
            args: ['$mcp_arg']
        };
        fs.writeFileSync(file, JSON.stringify(config, null, 2));
    "
}

read -p "Do you want to (I)nstall or (U)ninstall? [I/u]: " action
action=${action:-I}

read -p "Configure Antigravity (Google Gemini)? [Y/n]: " setup_ag
setup_ag=${setup_ag:-Y}

read -p "Configure Cline (VS Code Extension)? [Y/n]: " setup_cline
setup_cline=${setup_cline:-Y}

read -p "Configure Claude Desktop? [y/N]: " setup_desktop
setup_desktop=${setup_desktop:-N}

read -p "Configure Claude Code (CLI)? [y/N]: " setup_code
setup_code=${setup_code:-N}

echo ""
echo "Processing..."
echo "-------------------"

# Helper to remove JSON
remove_json_config() {
    local config_file="$1"
    local server_name="$2"
    
    if [ ! -f "$config_file" ]; then
        return
    fi
    
    node -e "
        const fs = require('fs');
        const file = '$config_file';
        try {
            let config = JSON.parse(fs.readFileSync(file, 'utf8'));
            if (config.mcpServers && config.mcpServers['$server_name']) {
                delete config.mcpServers['$server_name'];
                fs.writeFileSync(file, JSON.stringify(config, null, 2));
            }
        } catch(e) {}
    "
}

if [[ "$action" =~ ^[Uu]$ ]]; then
    # Uninstall logic
    if [[ "$setup_ag" =~ ^[Yy]$ ]]; then
        cfg_path="$HOME/.gemini/config/mcp_config.json"
        remove_json_config "$cfg_path" "kicad-mcp-server"
        echo "🗑️  Antigravity uninstalled"
    fi
    if [[ "$setup_cline" =~ ^[Yy]$ ]]; then
        cfg_path="$HOME/.config/Code/User/globalStorage/saoudrizwan.claude-dev/settings/cline_mcp_settings.json"
        if [ "$(uname)" == "Darwin" ]; then
            cfg_path="$HOME/Library/Application Support/Code/User/globalStorage/saoudrizwan.claude-dev/settings/cline_mcp_settings.json"
        fi
        remove_json_config "$cfg_path" "kicad-mcp-server"
        echo "🗑️  Cline uninstalled"
    fi
    if [[ "$setup_desktop" =~ ^[Yy]$ ]]; then
        cfg_path="$HOME/.config/Claude/claude_desktop_config.json"
        if [ "$(uname)" == "Darwin" ]; then
            cfg_path="$HOME/Library/Application Support/Claude/claude_desktop_config.json"
        fi
        remove_json_config "$cfg_path" "kicad-mcp-server"
        echo "🗑️  Claude Desktop uninstalled"
    fi
    if [[ "$setup_code" =~ ^[Yy]$ ]]; then
        if command -v claude &> /dev/null; then
            claude mcp remove kicad-mcp-server
            echo "🗑️  Claude Code uninstalled"
        else
            echo "❌ Claude Code CLI not found in PATH."
        fi
    fi
else
    # 1. Antigravity
if [[ "$setup_ag" =~ ^[Yy]$ ]]; then
    cfg_path="$HOME/.gemini/config/mcp_config.json"
    update_json_config "$cfg_path" "kicad-mcp-server" "node" "$SERVER_PATH"
    echo "✅ Antigravity configured ($cfg_path)"
fi

# 2. Cline
if [[ "$setup_cline" =~ ^[Yy]$ ]]; then
    cfg_path="$HOME/.config/Code/User/globalStorage/saoudrizwan.claude-dev/settings/cline_mcp_settings.json"
    # Also macOS support
    if [ "$(uname)" == "Darwin" ]; then
        cfg_path="$HOME/Library/Application Support/Code/User/globalStorage/saoudrizwan.claude-dev/settings/cline_mcp_settings.json"
    fi
    update_json_config "$cfg_path" "kicad-mcp-server" "node" "$SERVER_PATH"
    echo "✅ Cline configured ($cfg_path)"
fi

# 3. Claude Desktop
if [[ "$setup_desktop" =~ ^[Yy]$ ]]; then
    cfg_path="$HOME/.config/Claude/claude_desktop_config.json"
    if [ "$(uname)" == "Darwin" ]; then
        cfg_path="$HOME/Library/Application Support/Claude/claude_desktop_config.json"
    fi
    update_json_config "$cfg_path" "kicad-mcp-server" "node" "$SERVER_PATH"
    echo "✅ Claude Desktop configured ($cfg_path)"
fi

# 4. Claude Code
if [[ "$setup_code" =~ ^[Yy]$ ]]; then
    if command -v claude &> /dev/null; then
        claude mcp add kicad-mcp-server node "$SERVER_PATH"
        echo "✅ Claude Code configured (via claude mcp add)"
    else
        echo "❌ Claude Code CLI not found in PATH. Skipping."
    fi
fi

echo "-------------------"
echo "Configuration complete!"
fi
