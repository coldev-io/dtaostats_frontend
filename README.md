# Coldev dtaostats frontend

## Test locally with Docker

Install Docker with the Compose plugin and start Docker. From the repository root, run:

```sh
docker compose up --build
```

Open <http://localhost:3000> once Next.js reports that it's ready. The container runs the Next.js development server, including `/api/stats`. If the live data source is unavailable, the API serves the bundled snapshot.

Press `Ctrl+C` to stop the app. Run `docker compose down` to remove the container and its network. Rerun `docker compose up --build` after changing the source files.
