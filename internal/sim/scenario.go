package sim

import (
	"fmt"

	"github.com/kamilch1k/rotorforge/internal/math3"
)

func ScenarioByName(name string) (Scenario, error) {
	switch name {
	case "", "storm-rescue":
		return StormRescueScenario(), nil
	case "hover":
		return HoverScenario(), nil
	case "motor-loss":
		return MotorLossScenario(), nil
	default:
		return Scenario{}, fmt.Errorf("unknown scenario %q", name)
	}
}

func HoverScenario() Scenario {
	model := DefaultModel()
	return Scenario{
		ID:          "precision-hover",
		Description: "PID-controlled hover with wind gust rejection and battery sag.",
		DurationS:   14,
		TimeStepS:   0.005,
		Model:       model,
		InitialState: State{
			Position:       math3.V(0, 0, 0),
			Orientation:    math3.IdentityQuat(),
			BatteryWh:      model.Battery.CapacityWh,
			MotorThrottles: [4]float64{0.55, 0.55, 0.55, 0.55},
		},
		Waypoints: []Waypoint{
			{TimeS: 0, Position: math3.V(0, 0, 3), YawRad: 0},
		},
		Wind: WindField{
			Base:        math3.V(0.4, -0.1, 0),
			Gust:        math3.V(0.8, 0.35, 0),
			FrequencyHz: 0.18,
		},
		CaptureEvery: 20,
	}
}

func MotorLossScenario() Scenario {
	sc := StormRescueScenario()
	sc.ID = "motor-loss-recovery"
	sc.Description = "Waypoint tracking after a partial motor failure and crosswind shove."
	sc.DurationS = 18
	sc.Failure = Failure{MotorIndex: 2, StartsAtS: 8.2, Remaining: 0.72}
	sc.Disturbances = append(sc.Disturbances, Disturbance{
		TimeS: 9.4, DurationS: 1.1, ForceN: math3.V(3.8, -2.2, 0.6), TorqueNm: math3.V(0.10, -0.03, 0.08), Label: "crosswind shove",
	})
	return sc
}

func StormRescueScenario() Scenario {
	model := DefaultModel()
	return Scenario{
		ID:          "storm-rescue",
		Description: "6-DOF quadcopter follows a rooftop inspection path through gusting wind, payload drag, and downdraft disturbances.",
		DurationS:   26,
		TimeStepS:   0.005,
		Model:       model,
		InitialState: State{
			Position:       math3.V(0, 0, 0),
			Orientation:    math3.IdentityQuat(),
			BatteryWh:      model.Battery.CapacityWh,
			MotorThrottles: [4]float64{0.54, 0.54, 0.54, 0.54},
		},
		Waypoints: []Waypoint{
			{TimeS: 0, Position: math3.V(0, 0, 2.6), YawRad: 0},
			{TimeS: 4.2, Position: math3.V(3.0, -1.5, 3.4), YawRad: 0.15},
			{TimeS: 9.0, Position: math3.V(6.5, 2.2, 4.2), YawRad: 0.45},
			{TimeS: 15.2, Position: math3.V(3.2, 5.2, 3.6), YawRad: 0.9},
			{TimeS: 21.0, Position: math3.V(-0.5, 1.4, 2.5), YawRad: 1.2},
		},
		Wind: WindField{
			Base:        math3.V(0.6, -0.18, 0.04),
			Gust:        math3.V(1.4, 0.7, 0.16),
			FrequencyHz: 0.18,
			ShearZ:      0.04,
		},
		Disturbances: []Disturbance{
			{TimeS: 6.8, DurationS: 1.4, ForceN: math3.V(-1.2, 0.9, 0.2), TorqueNm: math3.V(0.02, -0.03, 0.02), Label: "gust front"},
			{TimeS: 16.0, DurationS: 1.0, ForceN: math3.V(0.8, 1.0, -0.25), TorqueNm: math3.V(-0.02, 0.04, -0.02), Label: "downdraft"},
		},
		CaptureEvery: 16,
	}
}
