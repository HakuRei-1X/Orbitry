# Tests

`node tests/all.mjs` runs everything, or name some: `node tests/all.mjs learn resume`. Windows with Edge and Node 22 is needed.

Each test starts a throwaway copy of Orbitry on its own port, with pretend Claude and Codex programs. It never touches your chats, keys, accounts or history, and it uses no tokens.

- `launch.mjs` starts the copy. `page.mjs` drives it in a hidden Edge. `fake.mjs` is the pretend models.
- A word in the message tells the pretend models what to do: SLOW, FAIL, NOTASKS, ALLPASS, ALWAYSFIX, ASK_PERMISSION, ASK_USER, MAKEPAGE, SHOWIT, KEEP, DROP.
- `state/sick.json` in the copy makes one model ill: `limit` (out of usage), `loop`, `mute` (silent) or `fail`.
- The tests for connected models need omp. They are left out when it is not installed.
