; Larenest Windows installer additions (picked up by electron-builder via nsis.include).
;
; Desktop 1.0.46 changed the app ID from com.householdfinances.desktop to
; com.larenest.desktop. electron-builder derives the Windows uninstall entry from
; the app ID (a UUID v5 of it), so 1.0.46 did not recognise an earlier install:
; it installed over the same folder but left the old "Larenest 1.0.45" entry in
; Installed apps. This removes that leftover entry on the next install or update.
;
; Old app ID's key: UUID v5 of "com.householdfinances.desktop" in electron-builder's
; namespace 50e065bc-3134-11e6-9bab-38c9862bdaf3.
; User data lives in %APPDATA% (never in the install folder) and is not touched here.

!define LARENEST_OLD_GUID "56d49b00-5c16-5d1f-b8c1-27a7e5038f95"
!define LARENEST_OLD_INSTALL_KEY "Software\${LARENEST_OLD_GUID}"
!define LARENEST_OLD_UNINSTALL_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\${LARENEST_OLD_GUID}"
!define LARENEST_MARKER ".larenest-old-install-check"

!macro customInstall
  Push $0
  Push $R7
  Push $R8
  Push $R9

  ; Same install mode (per-user or all users) as this install.
  ReadRegStr $R8 SHELL_CONTEXT "${LARENEST_OLD_INSTALL_KEY}" InstallLocation
  ReadRegStr $R9 SHELL_CONTEXT "${LARENEST_OLD_UNINSTALL_KEY}" UninstallString

  ${if} $R8 != ""
  ${orIf} $R9 != ""
    ; Is the old entry's folder the one we just installed into? Compare with a marker
    ; file rather than path strings, so case, trailing slashes and short names can't fool it.
    StrCpy $R7 "same"
    ${if} $R8 != ""
      FileOpen $0 "$INSTDIR\${LARENEST_MARKER}" w
      FileClose $0
      ${ifNot} ${FileExists} "$R8\${LARENEST_MARKER}"
        StrCpy $R7 "different"
      ${endIf}
      Delete "$INSTDIR\${LARENEST_MARKER}"
    ${endIf}

    ${if} $R7 == "different"
    ${andIf} ${FileExists} "$R8\Uninstall ${PRODUCT_FILENAME}.exe"
      ; A real second copy in another folder: remove it with its own uninstaller,
      ; keeping app data and the shortcuts this install just made.
      DetailPrint "Removing the older Larenest copy in $R8"
      CopyFiles /SILENT "$R8\Uninstall ${PRODUCT_FILENAME}.exe" "$PLUGINSDIR\larenest-old-uninstaller.exe"
      ExecWait '"$PLUGINSDIR\larenest-old-uninstaller.exe" /S /KEEP_APP_DATA --updated --keep-shortcuts _?=$R8' $0
      Delete "$PLUGINSDIR\larenest-old-uninstaller.exe"
      RMDir "$R8"
    ${endIf}

    ; The old uninstaller in the shared folder has been replaced by this version's,
    ; so never run it; just drop the stale Installed apps entry.
    DetailPrint "Removing the leftover Larenest entry from before 1.0.46"
    DeleteRegKey SHELL_CONTEXT "${LARENEST_OLD_UNINSTALL_KEY}"
    DeleteRegKey SHELL_CONTEXT "${LARENEST_OLD_INSTALL_KEY}"
  ${endIf}

  Pop $R9
  Pop $R8
  Pop $R7
  Pop $0
!macroend
