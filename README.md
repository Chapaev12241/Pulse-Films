# Pulse Films

[Open Pulse Films](https://pulse-films-mb-20261207.desyatnichenkoiosyf2.chatgpt.site/)

Shared Pulse Music account, profile and avatar. Email/password and email-code confirmation use the existing Music account service. Films favorites and viewing progress are separate per user.

## Builds

GitHub Actions builds an unsigned arm64 iPhone IPA for AltStore Classic, macOS DMG (Intel + Apple Silicon) and Windows installer. Download completed artifacts from Actions. IPA is signed by AltStore during installation. macOS/Windows builds are not developer-signed or notarized. Internet and the running Pulse Bridge are required for supported remote sources.

## Source

`web/`: frontend. `worker/`: server APIs. `native/ios/`: WKWebView app and IPA build. `native/desktop/`: Electron app. Production secrets and user data are excluded.

The website is published separately using Sites; no cloud credentials are required for application builds. Demo media redirects to official Blender URLs in the website build.
