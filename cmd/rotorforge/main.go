package main

import (
	_ "embed"
	"encoding/json"
	"flag"
	"fmt"
	"log"
	"net/http"
	"os"

	"github.com/kamilch1k/rotorforge/internal/api"
	"github.com/kamilch1k/rotorforge/internal/sim"
)

//go:embed openapi.json
var openAPI []byte

func main() {
	scenarioName := flag.String("scenario", "storm-rescue", "built-in scenario: storm-rescue, hover, motor-loss")
	output := flag.String("out", "", "optional JSON output file")
	format := flag.String("format", "summary", "output format: summary or json")
	serve := flag.Bool("serve", false, "start HTTP API")
	listen := flag.String("listen", ":8080", "HTTP listen address")
	flag.Parse()

	if *serve {
		log.Printf("rotorforge listening on %s", *listen)
		log.Fatal(http.ListenAndServe(*listen, api.NewServer(openAPI)))
	}

	scenario, err := sim.ScenarioByName(*scenarioName)
	if err != nil {
		log.Fatal(err)
	}
	report := sim.Run(scenario)
	if *output != "" {
		if err := writeJSON(*output, report); err != nil {
			log.Fatal(err)
		}
	}

	switch *format {
	case "json":
		_ = json.NewEncoder(os.Stdout).Encode(report)
	case "summary":
		printSummary(report)
	default:
		log.Fatalf("unsupported format %q", *format)
	}
	if !report.Stable {
		os.Exit(1)
	}
}

func writeJSON(path string, report sim.Report) error {
	file, err := os.Create(path)
	if err != nil {
		return err
	}
	defer file.Close()
	enc := json.NewEncoder(file)
	enc.SetIndent("", "  ")
	return enc.Encode(report)
}

func printSummary(report sim.Report) {
	fmt.Printf("RotorForge %s\n", report.ScenarioID)
	fmt.Printf("stable: %v, frames: %d, duration: %.1fs\n", report.Stable, report.FrameCount, report.DurationS)
	fmt.Printf("max speed: %.2fm/s, max altitude: %.2fm, max tilt: %.1fdeg\n", report.MaxSpeedMps, report.MaxAltitudeM, report.MaxTiltRad*57.2958)
	fmt.Printf("final error: %.2fm, energy used: %.2fWh\n", report.FinalErrorMeters, report.EnergyUsedWh)
	for _, event := range report.Events {
		fmt.Printf("event: %s\n", event)
	}
}
