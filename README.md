# Tandem

One window for Codex, Claude Code and local models on Windows. Put any of them in the same chat, or let one plan, others build and another check the work.

## Install

Download **TandemSetup.exe** from [Releases](https://github.com/HakuRei-1X/Tandem/releases/latest) and run it. Windows may warn that the app is unrecognised, because it is not code-signed.

You need Windows 10 or 11 (x64) and Microsoft Edge WebView2, which Windows 11 already has.

- Codex and Claude: install their command line tools and sign in to them yourself.
- Other AIs: open **Connect an AI** and use your own API key. Keys are encrypted for your Windows account and stay on your PC.
- Local models: run them in Tandem, or connect an OpenAI-compatible server.
- GitHub (optional): install the [GitHub CLI](https://cli.github.com) to push from Tandem and use your GitHub picture.

## Updates

Tandem looks for new releases here and shows a note when there is one. It never updates by itself: nothing downloads or installs until you click and agree. It only accepts releases published by HakuRei-1X, and checks the download against the fingerprint GitHub publishes. Chats and settings are kept.

## Build it yourself

You need Node.js, Rust and the .NET Framework 4 compiler that comes with Windows.

```powershell
powershell -ExecutionPolicy Bypass -File MakePrivate.ps1
```

The installer appears in `PrivateSetup\<time>\TandemSetup.exe`.

## License

Tandem is open source under the [Apache License 2.0](LICENSE). You can use, change, share and sell it, but you must credit the author: keep the license and the [NOTICE](NOTICE) file, which names **HakuRei-1X** and links here, in every copy and in anything you build from it.

Parts made by others keep their own licenses, listed in [THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt).
