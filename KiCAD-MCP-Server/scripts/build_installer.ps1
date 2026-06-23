# Build script to compile the GUI installer into a standalone .exe

Write-Host "Building Windows Installer..." -ForegroundColor Cyan

# Check if pyinstaller is installed
if (-not (Get-Command pyinstaller -ErrorAction SilentlyContinue)) {
    Write-Host "PyInstaller not found. Installing..." -ForegroundColor Yellow
    python -m pip install pyinstaller
}

# Run PyInstaller
Write-Host "Compiling installer_gui.py..." -ForegroundColor Cyan
python -m PyInstaller --onefile --windowed --name "install" --distpath "." scripts/installer_gui.py

if ($LASTEXITCODE -eq 0) {
    Write-Host "Build complete! The installer is available as install.exe in the current directory." -ForegroundColor Green
    
    # Cleanup pyinstaller generated files
    if (Test-Path "build") { Remove-Item -Recurse -Force "build" }
    if (Test-Path "install.spec") { Remove-Item -Force "install.spec" }
} else {
    Write-Host "Build failed." -ForegroundColor Red
}
