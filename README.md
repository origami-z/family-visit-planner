# TanStack Start + shadcn/ui

This project has been converted to a client-only SPA (no server-side rendering).

- The TanStack React Start SSR/plugin has been removed.
- The app uses hash-based routing (URLs look like `/#/...`) so it works on static hosts without server rewrites.

This is a template for a new TanStack Start project with React, TypeScript, and shadcn/ui.

## Deployment (GitHub Pages) ⚙️

This repository includes a GitHub Actions workflow that builds the app and deploys the `dist` output to GitHub Pages.

How it works:

1. The workflow runs on push to `main` (and can be manually triggered).
2. The build step honors the `VITE_BASE_PATH` environment variable so the app works when served from a path like `https://<owner>.github.io/<repo>/`.
3. The workflow uploads `./dist` and deploys it using the official Pages actions.

Notes:

- In **Settings → Pages → Build and deployment**, **Source** must be **GitHub Actions**. With "Deploy from a branch", GitHub publishes the unbuilt source over the built app, and the site is a blank page with a 404 for `/src/main.tsx`. Changing the repository's visibility can reset this setting; after fixing it, re-run the "Deploy to GitHub Pages" workflow.
- The workflow sets `VITE_BASE_PATH` automatically to `/<repo>/`. If you need a different base path, set `VITE_BASE_PATH` in the workflow or in your build environment.
- After the first successful run you can find your site at `https://<owner>.github.io/<repo>/` (replace `<owner>` and `<repo>` accordingly).

## Family cloud sync (Firebase)

Data is always kept in the browser's local storage. Signing in with Google under **Settings → Family Cloud Sync** also saves it to Cloud Firestore and shares it with the family.

- The shared data is one document, `families/main`. Edits save only the members or trips that changed, so two people can edit at the same time.
- Before the first change of each day, and before any import or restore, a copy is saved to `families/main/backups`. Restore one from the same settings card.
- The Firebase config in `src/lib/firebaseStore.ts` is public by design. Access is controlled only by the rules below, published in the Firebase console under **Firestore Database → Rules**. Keep the real emails out of this repository.

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /{document=**} {
      allow read, write: if request.auth != null
        && request.auth.token.email_verified == true
        && request.auth.token.email in ['someone@example.com'];
    }
  }
}
```
