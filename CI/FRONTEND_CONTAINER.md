# Frontend container configuration

The nginx image renders `CI/nginx.conf.template` at startup. Only `PORT` and
`API_ORIGIN` are substituted; nginx variables such as `$uri` remain unchanged.

Local Docker Compose needs no changes: the image defaults to `PORT=8080` and
`API_ORIGIN=http://backend:3000`.

For Heroku Container Registry, set `API_ORIGIN` in the frontend app's Config Vars
to the backend HTTPS origin, for example `https://your-backend.herokuapp.com`.
Use the actual hostname, with no path or trailing slash. Heroku supplies `PORT`.
The `/api/` prefix is stripped before forwarding requests to the backend.

Build from the repository root and publish the resulting image to the frontend
app's `web` process. Rebuild the image after changing the template or Dockerfile.
Changing runtime Config Vars does not require rebuilding.

The backend, database, and Tika service must be deployed separately; Heroku
Container Registry does not start services from `docker-compose.yml`.
