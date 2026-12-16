# Install an internal candidate

Use a disposable account with synthetic data. Get the correct installer archive from the approved Desktop checks run. Verify the commit, extract both files and compare the digest with the Installer annotation on the job. A checksum alone does not establish publisher identity. Do not bypass OS security policy.

## Before changing versions

Save open edits. In Settings → Storage choose Back up and store the JSON privately. Quit from the tray or menu bar. Make a separate private copy of the following folders with the app closed, including the whole productivity folder and any managed copies. Preserve original referenced files separately.

| System | Folders |
| --- | --- |
| Windows | `%LOCALAPPDATA%\com.solodevabu.dynamicnotch` and `%APPDATA%\com.solodevabu.dynamicnotch` |
| macOS | `~/Library/Application Support/com.solodevabu.dynamicnotch` |

Keep any WebView profile backups protected. Unsaved WebView drafts may be outside these paths. A JSON backup alone cannot roll back an upgrade.

## Windows x64

Use PowerShell in the extracted directory. Run `Get-FileHash -Algorithm SHA256 .\*.exe` and compare with the .sha256 file. On a signed build verify `Get-AuthenticodeSignature .\*.exe` against the approved publisher. Run the per-user installer and open Dynamic Notch from Start. The installer includes the WebView2 offline runtime. Restart after installing prerequisites if prompted. To upgrade, quit first and run the new installer in the same account. To remove, turn off launch at startup, quit and use Windows Installed apps.

## Apple Silicon

Run `shasum -a 256 -c ./*.sha256` for a normal CI candidate or `shasum -a 256 -c SHA256SUMS` for a signed package. Check the disk image with `hdiutil verify ./*.dmg`. Open it, copy Dynamic Notch to Applications, eject the disk image and open the installed copy. Replace the previous app only after quitting and backing up. To remove, turn off launch at startup, quit and move the application bundle to Trash. Unsigned images may be blocked.

## Rollback and deletion

Uninstalling can leave local data. To roll back, quit, set aside the new profile, reinstall the old build and restore its matching profile. Never use a downgraded app against a newer database. For permanent deletion, export anything needed, disable recording and startup, quit, then remove only the verified application-specific folders above and any separate exports or backups you no longer need. This also destroys managed working copies. OS caches, system clipboard history and snapshots may persist.
