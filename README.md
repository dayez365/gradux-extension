# Gradux browser extension

Capture jobs, company intel and evidence from any page straight into your
[Gradux](https://gradux.app) pipeline. Available for Chrome and Firefox.

## Build

```
npm install
node build.mjs
```

Output goes to `dist/` (Chrome) and `dist-firefox/` (Firefox).

## Notes

This repo contains the extension source only. It talks to the Gradux web app
at https://gradux.app and needs a Gradux account to sign in.
