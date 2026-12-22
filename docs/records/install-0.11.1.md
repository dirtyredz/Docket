# 0.11.1 install on Valhalla (2026-12-22)

Fixes dk-c9dbfba7: an empty or whitespace-only body no longer wipes an item.

The CLI was swapped in by two folder renames, not `npm install --global` (dk-876b2006). The gate was promoted
from the same verified tarball (`0.11.1-270c87fb`; previous `0.11.0-3f511554`).

## Roll back the CLI to 0.11.0 (one command, PowerShell)

```powershell
Rename-Item C:\nvm4w\nodejs\node_modules\docket .docket-0.11.1; Rename-Item C:\nvm4w\nodejs\node_modules\.docket-old docket
```

Check with `dk --version`. This brings the wipe bug back. The gate stays on 0.11.1; to move it back too, run
`scripts\release\install.ps1 -Tag v0.11.0`.

`C:\nvm4w\nodejs\node_modules\.docket-old` is the rollback copy; delete it once 0.11.1 has proved itself.
The v0.11.1 GitHub release is still a draft (publishing it is the owner's step).
