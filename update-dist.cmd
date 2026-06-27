@echo off
setlocal

REM Project Root Resolution (Run from the script's own directory so double-clicking the file updates this repository instead of the caller's current shell folder.)
cd /d "%~dp0"

REM Dist Build Command (Reuse the package build contract so TypeScript compilation, Vite output naming, and static extension asset copying stay in one maintained path.)
call npm run build
if errorlevel 1 (
  REM Build Failure Exit (Keep the console open for double-click users so they can read the npm or Vite error before the window closes.)
  echo.
  echo update-dist failed. Press any key to close.
  pause >nul
  exit /b 1
)

REM Build Success Exit (Keep the console open for double-click users so the successful dist refresh is visible.)
echo.
echo dist updated successfully. Press any key to close.
pause >nul
