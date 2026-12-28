; On a real uninstall, not on an update: remove what the app left behind for this user.
; That is the sign-in, the settings, downloaded updates and "Start with Windows". Client data is on the server.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    SetShellVarContext current
    RMDir /r "$APPDATA\ProDesk"
    RMDir /r "$LOCALAPPDATA\prodesk-desktop-updater"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "app.prodesk.desktop"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "app.prodesk.desktop"
  ${endIf}
!macroend
