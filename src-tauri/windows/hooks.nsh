; AstroSSH NSIS installer hooks: register and unregister $INSTDIR in user PATH
!macro NSIS_HOOK_POSTINSTALL
  ReadRegStr $0 HKCU "Environment" "Path"
  StrCpy $1 "$INSTDIR"
  ; Append only if not already present (case-insensitive check via PowerShell helper)
  nsExec::ExecToStack 'powershell -NoProfile -NonInteractive -Command "$$t = \"$1\".TrimEnd([char]92); $$c = [Environment]::GetEnvironmentVariable(\"Path\",\"User\"); if (-not $$c) { $$c = \"\" }; $$p = $$c -split \";\" | Where-Object { $$_ -ne \"\" }; if (-not ($$p | Where-Object { $$_.TrimEnd([char]92).ToLower() -eq $$t.ToLower() })) { [Environment]::SetEnvironmentVariable(\"Path\", ((@($$p) + $$t) -join \";\"), \"User\") }"'
  Pop $0
  Pop $1
  SendMessage ${HWND_BROADCAST} ${WM_SETTINGCHANGE} 0 "STR:Environment" /TIMEOUT=5000
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  nsExec::ExecToStack 'powershell -NoProfile -NonInteractive -Command "$$t = \"$INSTDIR\".TrimEnd([char]92).ToLower(); $$c = [Environment]::GetEnvironmentVariable(\"Path\",\"User\"); if ($$c) { $$p = $$c -split \";\" | Where-Object { $$_ -ne \"\" -and $$_.TrimEnd([char]92).ToLower() -ne $$t }; [Environment]::SetEnvironmentVariable(\"Path\", ($$p -join \";\"), \"User\") }"'
  Pop $0
  Pop $1
  SendMessage ${HWND_BROADCAST} ${WM_SETTINGCHANGE} 0 "STR:Environment" /TIMEOUT=5000
!macroend
