package api

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/kamilch1k/rotorforge/internal/sim"
)

func TestScenariosEndpoint(t *testing.T) {
	server := NewServer([]byte(`{"openapi":"3.1.0"}`))
	req := httptest.NewRequest(http.MethodGet, "/api/scenarios", nil)
	res := httptest.NewRecorder()

	server.ServeHTTP(res, req)

	if res.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200", res.Code)
	}
}

func TestNamedSimulationEndpoint(t *testing.T) {
	server := NewServer([]byte(`{"openapi":"3.1.0"}`))
	req := httptest.NewRequest(http.MethodGet, "/api/simulate/hover", nil)
	res := httptest.NewRecorder()

	server.ServeHTTP(res, req)

	if res.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200", res.Code)
	}
}

func TestCustomSimulationEndpointUsesDefaults(t *testing.T) {
	server := NewServer([]byte(`{"openapi":"3.1.0"}`))
	body := []byte(`{
		"id": "api-smoke",
		"description": "compact API scenario using default drone model",
		"durationS": 4,
		"waypoints": [
			{"timeS": 0, "position": {"x": 0, "y": 0, "z": 2.2}, "yawRad": 0}
		]
	}`)
	req := httptest.NewRequest(http.MethodPost, "/api/simulate", bytes.NewReader(body))
	res := httptest.NewRecorder()

	server.ServeHTTP(res, req)

	if res.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200: %s", res.Code, res.Body.String())
	}
	var report sim.Report
	if err := json.NewDecoder(res.Body).Decode(&report); err != nil {
		t.Fatal(err)
	}
	if report.FrameCount == 0 || report.DurationS != 4 {
		t.Fatalf("unexpected report: frames=%d duration=%.1f", report.FrameCount, report.DurationS)
	}
}
