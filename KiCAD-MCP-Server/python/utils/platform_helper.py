"""
Platform detection and path utilities for cross-platform compatibility

This module provides helpers for detecting the current platform and
getting appropriate paths for KiCAD, configuration, logs, etc.
"""

import logging
import os
import platform
import sys
from pathlib import Path
from typing import List, Optional, Union

logger = logging.getLogger(__name__)


class PlatformHelper:
    """Platform detection and path resolution utilities"""

    @staticmethod
    def _version_key(path_or_version: Union[Path, str]) -> tuple:
        name = Path(path_or_version).name
        try:
            return tuple(int(part) for part in name.split("."))
        except ValueError:
            return (0,)

    @staticmethod
    def _windows_kicad_roots() -> List[Path]:
        roots = [
            os.environ.get("ProgramFiles"),
            os.environ.get("ProgramFiles(x86)"),
            str(Path(os.environ["LOCALAPPDATA"]) / "Programs") if os.environ.get("LOCALAPPDATA") else None,
        ]
        candidates = [Path(root) / "KiCad" for root in roots if root]
        candidates.extend([Path("C:/Program Files/KiCad"), Path("C:/Program Files (x86)/KiCad")])

        unique: List[Path] = []
        seen = set()
        for candidate in candidates:
            key = str(candidate).lower()
            if key not in seen:
                seen.add(key)
                unique.append(candidate)
        return unique

    @staticmethod
    def get_kicad_install_dirs() -> List[Path]:
        """Return detected KiCad install directories, newest versions first."""
        dirs: List[Path] = []

        if PlatformHelper.is_windows():
            for root in PlatformHelper._windows_kicad_roots():
                if not root.exists():
                    continue
                for child in root.iterdir():
                    if child.is_dir() and child.name.replace(".", "").isdigit():
                        dirs.append(child)
        elif PlatformHelper.is_macos():
            dirs.extend(
                [
                    Path("/Applications/KiCad/KiCad.app"),
                    Path("/Applications/KiCAD/KiCad.app"),
                    Path.home() / "Applications" / "KiCad" / "KiCad.app",
                ]
            )
        else:
            dirs.extend([Path("/usr"), Path("/usr/local"), Path("/opt/kicad")])

        existing = [path for path in dirs if path.exists()]
        return sorted(existing, key=PlatformHelper._version_key, reverse=True)

    @staticmethod
    def get_kicad_cli_candidates() -> List[Path]:
        """Return candidate kicad-cli executables in priority order."""
        if PlatformHelper.is_windows():
            return [install / "bin" / "kicad-cli.exe" for install in PlatformHelper.get_kicad_install_dirs()]
        if PlatformHelper.is_macos():
            return [
                Path("/Applications/KiCad/KiCad.app/Contents/MacOS/kicad-cli"),
                Path("/Applications/KiCAD/KiCad.app/Contents/MacOS/kicad-cli"),
                Path("/usr/local/bin/kicad-cli"),
            ]
        return [Path("/usr/bin/kicad-cli"), Path("/usr/local/bin/kicad-cli")]

    @staticmethod
    def get_kicad_executable_candidates() -> List[Path]:
        """Return candidate KiCad UI executables in priority order."""
        if PlatformHelper.is_windows():
            candidates: List[Path] = []
            for install in PlatformHelper.get_kicad_install_dirs():
                candidates.extend([install / "bin" / "kicad.exe", install / "bin" / "pcbnew.exe"])
            return candidates
        if PlatformHelper.is_macos():
            return [
                Path("/Applications/KiCad/KiCad.app/Contents/MacOS/kicad"),
                Path("/Applications/KiCAD/KiCad.app/Contents/MacOS/kicad"),
                Path("/Applications/KiCad/pcbnew.app/Contents/MacOS/pcbnew"),
            ]
        return [
            Path("/usr/bin/kicad"),
            Path("/usr/local/bin/kicad"),
            Path("/usr/bin/pcbnew"),
            Path("/usr/local/bin/pcbnew"),
        ]

    @staticmethod
    def get_kicad_symbol_dirs() -> List[Path]:
        """Return KiCad symbol library directories in priority order."""
        paths: List[Path] = []
        for env_var in ["KICAD10_SYMBOL_DIR", "KICAD9_SYMBOL_DIR", "KICAD8_SYMBOL_DIR", "KICAD_SYMBOL_DIR", "KISYSSYM"]:
            if os.environ.get(env_var):
                paths.append(Path(os.environ[env_var]).expanduser())

        if PlatformHelper.is_windows():
            paths.extend(install / "share" / "kicad" / "symbols" for install in PlatformHelper.get_kicad_install_dirs())
        elif PlatformHelper.is_macos():
            paths.extend(
                [
                    Path("/Applications/KiCad/KiCad.app/Contents/SharedSupport/symbols"),
                    Path("/Applications/KiCAD/KiCad.app/Contents/SharedSupport/symbols"),
                ]
            )
        else:
            paths.extend([Path("/usr/share/kicad/symbols"), Path("/usr/local/share/kicad/symbols")])

        paths.extend((Path.home() / "Documents" / "KiCad").glob("*/3rdparty/symbols"))
        paths.extend((Path.home() / ".local" / "share" / "kicad").glob("*/symbols"))
        return PlatformHelper._existing_unique_dirs(paths)

    @staticmethod
    def get_kicad_footprint_dirs() -> List[Path]:
        """Return KiCad footprint library directories in priority order."""
        paths: List[Path] = []
        for env_var in ["KICAD10_FOOTPRINT_DIR", "KICAD9_FOOTPRINT_DIR", "KICAD8_FOOTPRINT_DIR", "KICAD_FOOTPRINT_DIR", "KISYSMOD"]:
            if os.environ.get(env_var):
                paths.append(Path(os.environ[env_var]).expanduser())

        if PlatformHelper.is_windows():
            paths.extend(install / "share" / "kicad" / "footprints" for install in PlatformHelper.get_kicad_install_dirs())
        elif PlatformHelper.is_macos():
            paths.extend(
                [
                    Path("/Applications/KiCad/KiCad.app/Contents/SharedSupport/footprints"),
                    Path("/Applications/KiCAD/KiCad.app/Contents/SharedSupport/footprints"),
                ]
            )
        else:
            paths.extend([Path("/usr/share/kicad/footprints"), Path("/usr/local/share/kicad/footprints")])

        paths.extend((Path.home() / "Documents" / "KiCad").glob("*/3rdparty/footprints"))
        paths.extend((Path.home() / "Documents" / "KiCad").glob("*/footprints"))
        paths.extend((Path.home() / ".local" / "share" / "kicad").glob("*/footprints"))
        return PlatformHelper._existing_unique_dirs(paths)

    @staticmethod
    def get_kicad_config_dirs() -> List[Path]:
        """Return KiCad user config directories, newest versions first."""
        bases = [
            Path(os.environ.get("APPDATA", "")) / "kicad" if os.environ.get("APPDATA") else None,
            Path.home() / ".config" / "kicad",
            Path.home() / ".local" / "share" / "kicad",
            Path.home() / "Library" / "Preferences" / "kicad",
        ]
        paths: List[Path] = []
        for base in bases:
            if not base or not base.exists():
                continue
            version_dirs = [
                child
                for child in base.iterdir()
                if child.is_dir() and child.name.replace(".", "").isdigit()
            ]
            paths.extend(sorted(version_dirs, key=PlatformHelper._version_key, reverse=True))
            paths.append(base)
        return PlatformHelper._existing_unique_dirs(paths)

    @staticmethod
    def get_kicad_3rdparty_dirs() -> List[Path]:
        """Return KiCad third-party library directories in priority order."""
        paths: List[Path] = []
        for env_var in ["KICAD10_3RD_PARTY", "KICAD9_3RD_PARTY", "KICAD8_3RD_PARTY"]:
            if os.environ.get(env_var):
                paths.append(Path(os.environ[env_var]).expanduser())
        paths.extend((Path.home() / "Documents" / "KiCad").glob("*/3rdparty"))
        paths.extend((Path.home() / ".local" / "share" / "kicad").glob("*/3rdparty"))
        return PlatformHelper._existing_unique_dirs(paths)

    @staticmethod
    def _existing_unique_dirs(paths) -> List[Path]:
        unique: List[Path] = []
        seen = set()
        for path in paths:
            path = Path(path)
            if not path.exists() or not path.is_dir():
                continue
            key = str(path).lower() if PlatformHelper.is_windows() else str(path)
            if key in seen:
                continue
            seen.add(key)
            unique.append(path)
        return unique

    @staticmethod
    def is_windows() -> bool:
        """Check if running on Windows"""
        return platform.system() == "Windows"

    @staticmethod
    def is_linux() -> bool:
        """Check if running on Linux"""
        return platform.system() == "Linux"

    @staticmethod
    def is_macos() -> bool:
        """Check if running on macOS"""
        return platform.system() == "Darwin"

    @staticmethod
    def get_platform_name() -> str:
        """Get human-readable platform name"""
        system = platform.system()
        if system == "Darwin":
            return "macOS"
        return system

    @staticmethod
    def get_kicad_python_paths() -> List[Path]:
        """
        Get potential KiCAD Python dist-packages paths for current platform

        Returns:
            List of potential paths to check (in priority order)
        """
        paths = []

        if PlatformHelper.is_windows():
            # Windows: Check Program Files
            program_files = [
                Path("C:/Program Files/KiCad"),
                Path("C:/Program Files (x86)/KiCad"),
            ]
            for pf in program_files:
                # Check multiple KiCAD versions
                for version in ["10.0", "9.0", "9.1", "8.0"]:
                    # KiCad 10.0+ Windows: bin/Lib/site-packages
                    path = pf / version / "bin" / "Lib" / "site-packages"
                    if path.exists():
                        paths.append(path)
                    # KiCad 9.x Windows: lib/python3/dist-packages
                    path = pf / version / "lib" / "python3" / "dist-packages"
                    if path.exists():
                        paths.append(path)

        elif PlatformHelper.is_linux():
            # Linux: Check common installation paths
            candidates = [
                Path("/usr/lib/kicad/lib/python3/dist-packages"),
                Path("/usr/share/kicad/scripting/plugins"),
                Path("/usr/local/lib/kicad/lib/python3/dist-packages"),
                Path.home() / ".local/lib/kicad/lib/python3/dist-packages",
            ]

            # Also check based on Python version
            py_version = f"{sys.version_info.major}.{sys.version_info.minor}"
            candidates.extend(
                [
                    Path(f"/usr/lib/python{py_version}/dist-packages/kicad"),
                    Path(f"/usr/local/lib/python{py_version}/dist-packages/kicad"),
                ]
            )

            # Check system Python dist-packages (modern KiCAD 9+ on Ubuntu/Debian)
            # This is where pcbnew.py typically lives on modern systems
            candidates.extend(
                [
                    Path(f"/usr/lib/python3/dist-packages"),
                    Path(f"/usr/lib/python{py_version}/dist-packages"),
                    Path(f"/usr/local/lib/python3/dist-packages"),
                    Path(f"/usr/local/lib/python{py_version}/dist-packages"),
                ]
            )

            paths = [p for p in candidates if p.exists()]

        elif PlatformHelper.is_macos():
            # macOS: Check multiple KiCAD application bundle locations
            kicad_app_paths = [
                Path("/Applications/KiCad/KiCad.app"),
                Path("/Applications/KiCAD/KiCad.app"),  # Alternative capitalization
                Path.home() / "Applications" / "KiCad" / "KiCad.app",  # User Applications
            ]

            # Check Python framework paths in each KiCAD installation
            for kicad_app in kicad_app_paths:
                if kicad_app.exists():
                    for version in ["3.9", "3.10", "3.11", "3.12", "3.13"]:
                        path = (
                            kicad_app
                            / "Contents"
                            / "Frameworks"
                            / "Python.framework"
                            / "Versions"
                            / version
                            / "lib"
                            / f"python{version}"
                            / "site-packages"
                        )
                        if path.exists():
                            paths.append(path)

            # Also check Homebrew Python site-packages (if pcbnew installed via pip)
            homebrew_paths = [
                Path("/opt/homebrew/lib/python3.12/site-packages"),  # Apple Silicon
                Path("/opt/homebrew/lib/python3.11/site-packages"),
                Path("/usr/local/lib/python3.12/site-packages"),  # Intel Mac
                Path("/usr/local/lib/python3.11/site-packages"),
            ]
            for hp in homebrew_paths:
                pcbnew_path = hp / "pcbnew.py"
                if pcbnew_path.exists():
                    paths.append(hp)

        if not paths:
            logger.warning(f"No KiCAD Python paths found for {PlatformHelper.get_platform_name()}")
        else:
            logger.info(f"Found {len(paths)} potential KiCAD Python paths")

        return paths

    @staticmethod
    def get_kicad_python_path() -> Optional[Path]:
        """
        Get the first valid KiCAD Python path

        Returns:
            Path to KiCAD Python dist-packages, or None if not found
        """
        paths = PlatformHelper.get_kicad_python_paths()
        return paths[0] if paths else None

    @staticmethod
    def get_kicad_library_search_paths() -> List[str]:
        """
        Get platform-appropriate KiCAD symbol library search paths

        Returns:
            List of glob patterns for finding .kicad_sym files
        """
        patterns = []

        if PlatformHelper.is_windows():
            patterns = [
                "C:/Program Files/KiCad/*/share/kicad/symbols/*.kicad_sym",
                "C:/Program Files (x86)/KiCad/*/share/kicad/symbols/*.kicad_sym",
            ]
        elif PlatformHelper.is_linux():
            patterns = [
                "/usr/share/kicad/symbols/*.kicad_sym",
                "/usr/local/share/kicad/symbols/*.kicad_sym",
                str(Path.home() / ".local/share/kicad/symbols/*.kicad_sym"),
            ]
        elif PlatformHelper.is_macos():
            patterns = [
                "/Applications/KiCad/KiCad.app/Contents/SharedSupport/symbols/*.kicad_sym",
                "/Applications/KiCAD/KiCad.app/Contents/SharedSupport/symbols/*.kicad_sym",
                str(
                    Path.home()
                    / "Applications/KiCad/KiCad.app/Contents/SharedSupport/symbols/*.kicad_sym"
                ),
            ]

        # Add user library paths for all platforms
        patterns.append(str(Path.home() / "Documents" / "KiCad" / "*" / "symbols" / "*.kicad_sym"))

        return patterns

    @staticmethod
    def get_config_dir() -> Path:
        r"""
        Get appropriate configuration directory for current platform

        Follows platform conventions:
        - Windows: %USERPROFILE%\.kicad-mcp
        - Linux: $XDG_CONFIG_HOME/kicad-mcp or ~/.config/kicad-mcp
        - macOS: ~/Library/Application Support/kicad-mcp

        Returns:
            Path to configuration directory
        """
        if PlatformHelper.is_windows():
            return Path.home() / ".kicad-mcp"
        elif PlatformHelper.is_linux():
            # Use XDG Base Directory specification
            xdg_config = os.environ.get("XDG_CONFIG_HOME")
            if xdg_config:
                xdg_config_path = Path(xdg_config).expanduser()
                if xdg_config_path.is_absolute():
                    return xdg_config_path / "kicad-mcp"
                logger.warning("Ignoring relative XDG_CONFIG_HOME: %s", xdg_config)
            return Path.home() / ".config" / "kicad-mcp"
        elif PlatformHelper.is_macos():
            return Path.home() / "Library" / "Application Support" / "kicad-mcp"
        else:
            # Fallback for unknown platforms
            return Path.home() / ".kicad-mcp"

    @staticmethod
    def get_log_dir() -> Path:
        """
        Get appropriate log directory for current platform

        Returns:
            Path to log directory
        """
        config_dir = PlatformHelper.get_config_dir()
        return config_dir / "logs"

    @staticmethod
    def get_cache_dir() -> Path:
        r"""
        Get appropriate cache directory for current platform

        Follows platform conventions:
        - Windows: %USERPROFILE%\.kicad-mcp\cache
        - Linux: $XDG_CACHE_HOME/kicad-mcp or ~/.cache/kicad-mcp
        - macOS: ~/Library/Caches/kicad-mcp

        Returns:
            Path to cache directory
        """
        if PlatformHelper.is_windows():
            return PlatformHelper.get_config_dir() / "cache"
        elif PlatformHelper.is_linux():
            xdg_cache = os.environ.get("XDG_CACHE_HOME")
            if xdg_cache:
                xdg_cache_path = Path(xdg_cache).expanduser()
                if xdg_cache_path.is_absolute():
                    return xdg_cache_path / "kicad-mcp"
                logger.warning("Ignoring relative XDG_CACHE_HOME: %s", xdg_cache)
            return Path.home() / ".cache" / "kicad-mcp"
        elif PlatformHelper.is_macos():
            return Path.home() / "Library" / "Caches" / "kicad-mcp"
        else:
            return PlatformHelper.get_config_dir() / "cache"

    @staticmethod
    def ensure_directories() -> None:
        """Create all necessary directories if they don't exist"""
        dirs_to_create = [
            PlatformHelper.get_config_dir(),
            PlatformHelper.get_log_dir(),
            PlatformHelper.get_cache_dir(),
        ]

        for directory in dirs_to_create:
            directory.mkdir(parents=True, exist_ok=True)
            logger.debug(f"Ensured directory exists: {directory}")

    @staticmethod
    def get_python_executable() -> Path:
        """Get path to current Python executable"""
        return Path(sys.executable)

    @staticmethod
    def add_kicad_to_python_path() -> bool:
        """
        Add KiCAD Python paths to sys.path

        Returns:
            True if at least one path was added, False otherwise
        """
        paths_added = False

        for path in PlatformHelper.get_kicad_python_paths():
            if str(path) not in sys.path:
                sys.path.insert(0, str(path))
                logger.info(f"Added to Python path: {path}")
                paths_added = True

        return paths_added


# Convenience function for quick platform detection
def detect_platform() -> dict:
    """
    Detect platform and return useful information

    Returns:
        Dictionary with platform information
    """
    return {
        "system": platform.system(),
        "platform": PlatformHelper.get_platform_name(),
        "is_windows": PlatformHelper.is_windows(),
        "is_linux": PlatformHelper.is_linux(),
        "is_macos": PlatformHelper.is_macos(),
        "python_version": f"{sys.version_info.major}.{sys.version_info.minor}.{sys.version_info.micro}",
        "python_executable": str(PlatformHelper.get_python_executable()),
        "config_dir": str(PlatformHelper.get_config_dir()),
        "log_dir": str(PlatformHelper.get_log_dir()),
        "cache_dir": str(PlatformHelper.get_cache_dir()),
        "kicad_python_paths": [str(p) for p in PlatformHelper.get_kicad_python_paths()],
    }


if __name__ == "__main__":
    # Quick test/diagnostic
    import json

    info = detect_platform()
    print("Platform Information:")
    print(json.dumps(info, indent=2))
