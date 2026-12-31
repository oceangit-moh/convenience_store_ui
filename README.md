# Convenience Store UI

This is the standalone Angular frontend project. It calls the Spring Boot API
using `public/app-config.json`.

## Local development

Use the Node.js version in `.nvmrc`, then run:

```powershell
npm ci
npm start
```

The Angular dev server runs at `http://localhost:4200` and proxies `/api`
requests to the backend at `http://localhost:8080`. Leave `apiBaseUrl` empty in
`public/app-config.json` for this setup.

## Separate deployment

1. Deploy the Spring Boot API and note its public HTTPS URL.
2. Set `apiBaseUrl` in `public/app-config.json` to that API URL, with no trailing
   slash, then push the change.
3. Connect this project to its own GitHub repository and Railway service. Railway
   uses this project's Dockerfile to build the Angular app and serve it with
   Nginx.
4. Once Railway provides the frontend's public URL, set the backend's
   `CORS_ALLOWED_ORIGINS` variable to that exact origin, such as
   `https://your-frontend.up.railway.app`.

The frontend CI workflow runs the Angular tests and build, then verifies its
Docker image. Do not put secrets in `app-config.json`; the API URL is public
configuration.
