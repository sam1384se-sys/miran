#!/bin/bash
# Needs: node, nsis, `npm i @electron/packager` here, and the Electron zips from github.com/electron/electron/releases (check their SHA-256).
# Usage: ./build.sh <folder with the zips> x64 <version>            Windows 10/11, 64-bit
#        ./build.sh <folder with the zips> win7 22.3.27             Windows 7/8 and any 32-bit Windows. 22.x is the last Electron that runs on Windows 7: do not raise it.
# The site serves files up to 25 MB, so an installer is stored in parts and joined again by the Worker.
set -e; cd "$(dirname "$0")"; T=$(mktemp -d); A=x64; N=setup; D=; [ "$2" = win7 ] && { A=ia32; N=setup-win7; D=-DWIN7; }
APP=$(node pack.mjs "$1" "$3" $T $A | tail -1); rm -f "$APP"/dxcompiler.dll "$APP"/dxil.dll
makensis -V2 -INPUTCHARSET UTF8 $D -DAPP="$APP" -DOUT=$T/setup.exe setup.nsi
./split.sh $T/setup.exe $N; rm -rf $T
