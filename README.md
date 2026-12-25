# Orbitry

One window for Codex, Claude Code and local models on Windows. Put any of them in the same chat, or let one plan, others build and another check the work.

## Install

Download **OrbitrySetup.exe** from [Releases](https://github.com/HakuRei-1X/Orbitry/releases/latest) and run it. Windows may warn that the app is unrecognised, because it is not code-signed.

You need Windows 10 or 11 (x64) and Microsoft Edge WebView2, which Windows 11 already has.

The first time you open Orbitry, a welcome screen finds what you already have and helps you install or connect the rest. Open it again from your profile menu: **Set up Orbitry**.

- Codex and Claude: use your own ChatGPT and Claude accounts. Orbitry can open their official installers and sign-in for you.
- Other AIs: open **Connect an AI** and use your own API key. Keys are encrypted for your Windows account and stay on your PC.
- Local models: run them in Orbitry, or connect an OpenAI-compatible server.
- OpenCode: if it is installed, its models show up in the model list. Its free ones need no key.
- GitHub (optional): install the [GitHub CLI](https://cli.github.com) to push from Orbitry and use your GitHub picture.

## Updates

Orbitry looks for new releases here and shows a note when there is one. It never updates by itself: nothing downloads or installs until you click and agree. It only accepts releases published by HakuRei-1X, and checks the download against the fingerprint GitHub publishes. Chats and settings are kept.

## Build it yourself

You need Node.js, Rust and the .NET Framework 4 compiler that comes with Windows.

```powershell
powershell -ExecutionPolicy Bypass -File MakePrivate.ps1
```

The installer appears in `PrivateSetup\<time>\OrbitrySetup.exe`.

## License

Orbitry is open source under the [Apache License 2.0](LICENSE). You can use, change, share and sell it, but you must credit the author: keep the license and the [NOTICE](NOTICE) file, which names **HakuRei-1X** and links here, in every copy and in anything you build from it.

Parts made by others keep their own licenses, listed in [THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt).
