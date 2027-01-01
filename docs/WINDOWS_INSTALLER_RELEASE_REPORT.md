# Windows Installer Release Report

## Status

`INSTALLER_BUILD`: NOT_TESTED
`SIGNED_INSTALLER`: BLOCKED
`UNSIGNED_ARTIFACT`: NOT_APPLICABLE

No Electron, electron-builder, Inno Setup, WiX, MSIX or signing configuration was found in the repository.

No fake signature or signing claim is made.

Signing requirements:

- Code-signing certificate for the publisher identity
- Protected private key storage
- `signtool.exe` or equivalent signer
- Timestamping service
- Clean install, upgrade, uninstall and launch verification
