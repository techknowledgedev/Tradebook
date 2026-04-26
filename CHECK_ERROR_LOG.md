# TradeBook Error Diagnostics

## Error Logging Enabled

The TradeBook desktop app now includes comprehensive error logging to diagnose startup and runtime issues.

## Error Log Location

The error log is written to:
```
C:\Users\IT Dept\AppData\Roaming\@tradebook\desktop\error.log
```

## How to Check the Log

### Option 1: Open in File Explorer
1. Press `Win + R`
2. Type: `%APPDATA%\@tradebook\desktop`
3. Press Enter
4. Open `error.log` with Notepad

### Option 2: PowerShell Command
```powershell
Get-Content "$env:APPDATA\@tradebook\desktop\error.log"
```

## Reinstall Instructions

1. **Uninstall old version** (Settings → Apps → TradeBook → Uninstall)
2. **Delete old log** (optional, to see only new errors):
   ```powershell
   Remove-Item "$env:APPDATA\@tradebook\desktop\error.log" -ErrorAction SilentlyContinue
   ```
3. **Install the new version**:
   - Run: `E:\D\Tradebook\release\TradeBook-3.0.0-x64.exe`
   - Follow the installer wizard
4. **Launch TradeBook** from the desktop shortcut or Start Menu
5. **Check the error log** immediately if the app doesn't start

## What the Log Contains

- Uncaught exceptions in the main process (Electron backend)
- Unhandled promise rejections
- Database initialization errors
- Renderer process crashes
- Console errors from the React app
- Window visibility issues

## Common Issues

### "mgt.clearMarks is not a function"
This error is typically from React DevTools browser extension. It's harmless in the packaged app since browser extensions don't run in Electron.

### App crashes immediately
Check the error log for:
- Database file access issues
- Missing dependencies
- CSP violations
- React mount errors
