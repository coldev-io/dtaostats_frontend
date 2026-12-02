# dtaostats frontend

The dtaostats.io page, drawn in the browser from `dtaostats.json` and `dtaostats.csv`.

## Run

```
docker compose up
```

Then open http://localhost:8080. The settings and their defaults are in `.env.example`.

## Tests

```
docker compose --profile test run --rm test
```

They run in a node container with no network and no packages.
