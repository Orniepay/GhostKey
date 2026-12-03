---
inclusion: manual
---

# Deploy to Vercel

Ghost Key deploys to Vercel from the `main` branch on GitHub.

- Framework preset: Vite
- Build command: `npm run build`
- Output folder: `dist`
- No environment variables or API keys
- Every push to `main` redeploys

Before pushing, all of these commands must pass:

```sh
npm test
npm run lint
npm run build
```

Never commit secrets or `.env` files.
