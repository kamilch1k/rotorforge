package sim

import (
	"strings"
	"testing"
)

func TestHoverScenarioStaysStable(t *testing.T) {
	report := Run(HoverScenario())
	if !report.Stable {
		t.Fatal("hover scenario became unstable")
	}
	if report.FinalErrorMeters > 1.4 {
		t.Fatalf("final error = %.2fm, want <= 1.4m", report.FinalErrorMeters)
	}
	if report.EnergyUsedWh <= 0 {
		t.Fatalf("energy used = %.2fWh, want positive", report.EnergyUsedWh)
	}
}

func TestStormScenarioProducesTelemetry(t *testing.T) {
	report := Run(StormRescueScenario())
	if report.FrameCount < 100 {
		t.Fatalf("frame count = %d, want rich telemetry", report.FrameCount)
	}
	if report.MaxTiltRad <= 0.05 {
		t.Fatalf("max tilt = %.3f, want controller activity", report.MaxTiltRad)
	}
	if len(report.Events) < 2 {
		t.Fatalf("events = %v, want disturbances/failure annotations", report.Events)
	}
}

func TestMotorLossScenarioRemainsFinite(t *testing.T) {
	report := Run(MotorLossScenario())
	if !report.Stable {
		t.Fatal("motor-loss scenario produced non-finite or runaway state")
	}
	if report.MaxSpeedMps <= 1 {
		t.Fatalf("max speed = %.2f, expected dynamic flight", report.MaxSpeedMps)
	}
	if report.FinalErrorMeters > 2.5 {
		t.Fatalf("final error = %.2fm, expected fault-tolerant recovery", report.FinalErrorMeters)
	}
	if !hasEvent(report, "motor 3 degraded") {
		t.Fatalf("events = %v, expected motor degradation annotation", report.Events)
	}
}

func hasEvent(report Report, want string) bool {
	for _, event := range report.Events {
		if strings.Contains(event, want) {
			return true
		}
	}
	return false
}
