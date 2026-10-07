# Tessiv project instructions

Read `HANDOFF.md` first when resuming development. It distinguishes the installed phone build, newer local APK, uncommitted source changes, verified tests and pending work. Read `ROADMAP.md` for the expansion sequence and `PROGRESS.md` from the newest entries for evidence; earlier blockers may be superseded.

## GitHub repository and standing authorization

- Repository: https://github.com/waleedmustafa971/Tessiv
- Git remote: `origin` = `https://github.com/waleedmustafa971/Tessiv.git`
- Default branch: `main`.
- The user reported creating this repository as private and pushing the initial code on 2026-10-07. Keep it private; do not change repository visibility.
- On 2026-10-07 the user explicitly authorized future commits and pushes of Tessiv work to this repository without asking for permission again. This authorization applies to relevant project changes; it does not authorize force pushes, history rewriting, unrelated user changes, repository deletion, or exposing secrets.
- Use existing GitHub authentication. Never store credentials or tokens in project files.
- Before a push, inspect the diff, run checks appropriate to the change, and preserve unrelated work. Exclude dependencies, build outputs, local diagnostics, device screenshots/data, environment files, and all signing keys.
- Network access and filesystem permissions are enforced by the session. Standing authorization does not override them. Report blocked pushes honestly; do not claim remote success without verification.
- On this machine, the actual Git executable is `C:\Program Files\Git\cmd\git.exe`; use it if the `git` command resolves to a restricted-session wrapper.

## Product correctness

- Update `PROGRESS.md` with meaningful verified results and outstanding limitations.
- Show real device data and honest monitoring states. Do not fabricate threat alerts or claim protection from an incomplete VPN forwarding engine.
- Never silently delete user files, weaken release network protections, root the device, or modify its bootloader.
