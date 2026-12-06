# NIM Studio

A static NVIDIA NIM chat client for GitHub Pages. No backend or build step is required.

## Features
- Bring your own NVIDIA API key; saved in browser LocalStorage.
- Fetch models from `GET /v1/models` and chat via OpenAI-compatible `POST /v1/chat/completions`.
- Stream assistant output and show reasoning/usage only when the API actually returns those fields.
- Detect per-model parameter support from `supported_parameters`, `supportedParameters`, or `capabilities.parameters` metadata. Explicitly unsupported controls are disabled/omitted. When metadata is absent, compatibility is unknown; the client retries once without an optional parameter only when the API explicitly rejects it.
- Local conversation history and responsive dark UI.

## Deploy
GitHub Actions deploys the repository root to GitHub Pages on pushes to `main`. Enable **Settings → Pages → GitHub Actions** if it is not already enabled.

## API compatibility
Model metadata varies by NVIDIA endpoint. Many model-list responses contain only IDs, so the app does not pretend to know unsupported parameters when metadata is absent. Streaming usage and reasoning fields are model/provider-dependent and appear only when returned. Token counts are never estimated locally.

## Security
LocalStorage is not encrypted. Any JavaScript executing on this origin can read the key. The app sends the key only as a Bearer token to the configured API endpoint; do not use on shared/untrusted devices. A malicious or compromised deployment could access stored keys. Chat history is also local to the browser.

## Local preview
Open `index.html` or run `python -m http.server 8000` and visit `http://localhost:8000`.
