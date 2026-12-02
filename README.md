# dtaostats frontend

The dtaostats.io page, drawn in the browser from `dtaostats.json` and `dtaostats.csv`.

## Run

```
docker compose up
```

Then open http://localhost:8080.

The page takes its numbers from the first of these that has them:

1. **Your files.** Put `dtaostats.json`, `dtaostats.csv` or both into `./data`, or point `DATA_DIR` at the folder
   your backend writes them to. As soon as the folder holds one of the two, the page shows the folder's files and
   nothing else.
2. **The live source.** While the folder holds neither file, the server reads both from `DATA_URL` and hands them
   to the page. The default is `https://dtaostats.io`, so **a fresh clone shows live numbers, and to do so your
   server sends requests to dtaostats.io**: at most one a minute per file, and none while nobody has the page
   open. Nothing about the viewer is passed on. To turn this off, set `DATA_URL=` (empty), in `.env` or in
   front of the command: `DATA_URL= docker compose up`. The server then asks no other server for anything.
3. **The bundled sample**, when there is no live source or it cannot be reached and no copy of it is left.

The page says in red, next to the date, when it shows the sample, a last copy of a source that stopped answering,
or data older than ten minutes. The settings and their defaults are in `.env.example`.

## Tests

```
docker compose --profile test run --rm test
```

The unit tests run in a node container with no network and no packages.

```
docker compose --profile smoke up --build --exit-code-from smoke web-test smoke
docker compose --profile smoke down --volumes
```

The smoke test starts the real image next to a stand-in for the live source, on a network with no way out, and
asks it for everything a browser and a live source would. The second command removes what the first started.
