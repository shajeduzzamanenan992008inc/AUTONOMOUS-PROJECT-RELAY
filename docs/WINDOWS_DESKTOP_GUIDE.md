# Windows Desktop Guide

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File apps/desktop/RelayDesktop.ps1
```

The launcher starts the loopback dashboard and, by default, the loopback MCP HTTP service.
Use `-NoBrowser` for dashboard/API-only operation and `-NoMcp` to disable MCP startup.
