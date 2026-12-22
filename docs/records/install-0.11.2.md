# 0.11.2 install on Valhalla (2026-12-22)

Fixes dk-885cf1c1 (longer write retry), dk-0e80766f (unreadable claims file never read as empty) and
dk-41361faf (blank `link` targets refused). Swapped in by folder rename, as for 0.11.1; gate
`0.11.2-8b559280`.

## Roll back the CLI (PowerShell, one line each)

To 0.11.1 (keeps the empty-body fix):

```powershell
Rename-Item C:\nvm4w\nodejs\node_modules\docket .docket-0.11.2; Rename-Item C:\nvm4w\nodejs\node_modules\.docket-old-0.11.1 docket
```

To 0.11.0 (brings the empty-body wipe back):

```powershell
Rename-Item C:\nvm4w\nodejs\node_modules\docket .docket-0.11.2; Rename-Item C:\nvm4w\nodejs\node_modules\.docket-old docket
```

Check with `dk --version`. The gate stays on 0.11.2; `scripts\release\install.ps1 -Tag <tag>` moves it too.

Delete `.docket-old` and `.docket-old-0.11.1` once 0.11.2 has proved itself. The v0.11.1 and v0.11.2 GitHub
releases are still drafts (publishing is the owner's step).
