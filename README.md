# RotorForge

6-DOF quadcopter physics simulator with a Go CLI/API and a Three.js telemetry replay viewer.

RotorForge is built as a backend-heavy portfolio project: the Go service produces deterministic flight reports, the API can run built-in or custom scenarios, and the web viewer replays the exact JSON telemetry with 3D flight paths, motor thrust visualization, event markers, and live metrics.

Live viewer target: `https://kamilch1k.github.io/rotorforge/` after the Pages workflow finishes.

![Storm rescue replay](docs/screenshots/storm-rescue.png)

## What It Demonstrates

- Rigid-body drone dynamics with quaternion orientation, angular velocity, motor lag, drag, wind, disturbance forces, and battery energy drain.
- Fault-tolerant motor allocation for a partial motor degradation scenario.
- Go HTTP API with built-in scenarios, custom scenario POST support, and OpenAPI docs.
- Deterministic JSON telemetry that can be tested, replayed, committed, and used as demo data.
- Three.js replay UI with scenario switching, time scrubbing, event markers, WebGL drone model, thrust plumes, and metric graphing.

## Screenshots

![Motor loss recovery](docs/screenshots/motor-loss.png)

![Precision hover](docs/screenshots/precision-hover.png)

## Run The Simulator

```bash
go test ./...
go run ./cmd/rotorforge -scenario storm-rescue -format summary -out web/public/storm-rescue.json
go run ./cmd/rotorforge -scenario motor-loss -format summary -out web/public/motor-loss.json
go run ./cmd/rotorforge -scenario hover -format summary -out web/public/hover.json
```

## Run The API

```bash
go run ./cmd/rotorforge -serve -listen :8080
curl http://127.0.0.1:8080/health
curl http://127.0.0.1:8080/api/scenarios
curl http://127.0.0.1:8080/api/simulate/storm-rescue
curl -X POST http://127.0.0.1:8080/api/simulate -H "Content-Type: application/json" --data @samples/custom-gust.json
```

OpenAPI is available at `docs/openapi.json` and `/openapi.json`.

## Run The Viewer

```bash
cd web
npm install
npm run dev
```

Then open `http://127.0.0.1:5173/`. Deterministic screenshot states are supported:

```text
/?scenario=storm-rescue&t=16.0&still=1
/?scenario=motor-loss&t=9.5&still=1
/?scenario=hover&t=8.0&still=1
```

The same viewer is deployed by `.github/workflows/pages.yml` on pushes to `main`.

## Built-In Scenarios

| Scenario | Purpose |
| --- | --- |
| `storm-rescue` | Rooftop inspection path through gusting wind and downdraft events. |
| `motor-loss` | Partial motor degradation with allocator compensation and crosswind shove. |
| `hover` | Precision hover with wind rejection and battery drain. |

## Project Layout

```text
cmd/rotorforge        CLI entrypoint and embedded OpenAPI
internal/sim          Physics model, controller, integrator, scenarios
internal/api          HTTP API
web                   Three.js replay viewer
web/public            Generated telemetry used by the viewer
samples               Compact custom API request data
docs/screenshots      Verified Playwright screenshots
```
