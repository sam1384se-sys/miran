Unicode True
!include MUI2.nsh
Name "میران"
OutFile "${OUT}"
InstallDir "$LOCALAPPDATA\Programs\Miran"
RequestExecutionLevel user
SetCompressor /SOLID lzma
SetCompressorDictSize 64
!include x64.nsh
!include WinVer.nsh
ManifestDPIAware true
BrandingText "Miran"
!define MUI_ICON "miran.ico"
!define MUI_UNICON "miran.ico"
!define MUI_WELCOMEPAGE_TITLE "نصب سامانه فروش میران"
!define MUI_WELCOMEPAGE_TEXT "برنامه میران روی این کامپیوتر نصب می‌شود و میانبر آن روی دسکتاپ و منوی استارت قرار می‌گیرد.$\r$\n$\r$\nبرنامه پنجره و موتور خودش را دارد و به هیچ مرورگری نیاز ندارد. برای کار با آن به اینترنت نیاز دارید."
!define MUI_FINISHPAGE_RUN "$INSTDIR\Miran.exe"
!define MUI_FINISHPAGE_RUN_TEXT "باز کردن میران"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Farsi"
VIProductVersion "3.0.0.0"
VIAddVersionKey "ProductName" "Miran Sales"
VIAddVersionKey "FileDescription" "Miran Sales Setup"
VIAddVersionKey "FileVersion" "3.0.0.0"
VIAddVersionKey "LegalCopyright" "Miran"
!define UN "Software\Microsoft\Windows\CurrentVersion\Uninstall\Miran"
!macro CloseApp
  ReadEnvStr $1 USERNAME
  nsExec::Exec 'taskkill /F /T /IM Miran.exe /FI "USERNAME eq $1"'
  Pop $0
  Sleep 800
!macroend
Function .onInit
!ifdef WIN7
  ${IfNot} ${AtLeastWin7}
    MessageBox MB_OK|MB_ICONSTOP|MB_RTLREADING "این برنامه روی ویندوز ۷ و بالاتر نصب می‌شود."
    Abort
  ${EndIf}
  ${If} ${IsWin7}
  ${AndIfNot} ${AtLeastServicePack} 1
    MessageBox MB_OK|MB_ICONSTOP|MB_RTLREADING "ویندوز ۷ این کامپیوتر Service Pack 1 ندارد. اول آن را نصب کنید و بعد دوباره این برنامه را اجرا کنید."
    Abort
  ${EndIf}
!else
  ${IfNot} ${RunningX64}
  ${OrIfNot} ${AtLeastWin10}
    MessageBox MB_YESNO|MB_ICONINFORMATION|MB_RTLREADING "این نسخه برای ویندوز ۱۰ و ۱۱ شصت‌وچهار بیتی است. نسخه مخصوص این ویندوز دانلود شود؟" IDNO +2
    ExecShell "open" "https://miran.sam4.lol/app/miran-setup-win7.exe"
    Abort
  ${EndIf}
!endif
FunctionEnd
Section
  !insertmacro CloseApp
  SetOutPath "$INSTDIR"
  File /r "${APP}\*.*"
  WriteUninstaller "$INSTDIR\uninstall.exe"
  CreateShortcut "$DESKTOP\میران.lnk" "$INSTDIR\Miran.exe"
  CreateShortcut "$SMPROGRAMS\میران.lnk" "$INSTDIR\Miran.exe"
  WriteRegStr HKCU "${UN}" "DisplayName" "سامانه فروش میران"
  WriteRegStr HKCU "${UN}" "DisplayIcon" "$INSTDIR\Miran.exe"
  WriteRegStr HKCU "${UN}" "DisplayVersion" "3.0"
  WriteRegStr HKCU "${UN}" "Publisher" "Miran"
  WriteRegStr HKCU "${UN}" "UninstallString" '"$INSTDIR\uninstall.exe"'
  WriteRegDWORD HKCU "${UN}" "NoModify" 1
  WriteRegDWORD HKCU "${UN}" "NoRepair" 1
SectionEnd
Section "Uninstall"
  !insertmacro CloseApp
  Delete "$INSTDIR\Miran.exe"
  RMDir /r "$INSTDIR\locales"
  RMDir /r "$INSTDIR\resources"
  Delete "$INSTDIR\*.dll"
  Delete "$INSTDIR\*.pak"
  Delete "$INSTDIR\*.bin"
  Delete "$INSTDIR\*.dat"
  Delete "$INSTDIR\LICENSE*"
  Delete "$INSTDIR\version"
  Delete "$INSTDIR\vk_swiftshader_icd.json"
  Delete "$INSTDIR\uninstall.exe"
  RMDir "$INSTDIR"
  Delete "$DESKTOP\میران.lnk"
  Delete "$SMPROGRAMS\میران.lnk"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Miran"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "Miran"
  DeleteRegKey HKCU "${UN}"
SectionEnd
