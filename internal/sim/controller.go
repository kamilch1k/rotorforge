package sim

import (
	"math"

	"github.com/kamilch1k/rotorforge/internal/math3"
)

type controlOutput struct {
	Commands [4]float64
	Target   math3.Vec3
}

func controller(s Scenario, state State, t float64) controlOutput {
	model := s.Model
	cfg := model.Controller
	target := currentWaypoint(s.Waypoints, t)

	posErr := target.Position.Sub(state.Position)
	desiredVel := posErr.Scale(cfg.PositionKP).ClampLength(cfg.MaxHorizontalMps)
	velErr := desiredVel.Sub(state.Velocity)
	accelCmd := velErr.Scale(cfg.VelocityKP)

	thrustN := model.MassKg * (Gravity + cfg.AltitudeKP*posErr.Z - cfg.AltitudeKD*state.Velocity.Z)
	thrustN = math3.Clamp(thrustN, 0, model.MaxThrustPerMotorN*4*0.95)

	desiredRoll := math3.Clamp((-accelCmd.Y*math.Cos(target.YawRad)+accelCmd.X*math.Sin(target.YawRad))/Gravity, -cfg.MaxTiltRad, cfg.MaxTiltRad)
	desiredPitch := math3.Clamp((accelCmd.X*math.Cos(target.YawRad)+accelCmd.Y*math.Sin(target.YawRad))/Gravity, -cfg.MaxTiltRad, cfg.MaxTiltRad)
	euler := state.Orientation.Euler()
	torque := math3.V(
		cfg.AttitudeKP*wrapAngle(desiredRoll-euler.X)-cfg.AngularRateKD*state.AngularVelocity.X,
		cfg.AttitudeKP*wrapAngle(desiredPitch-euler.Y)-cfg.AngularRateKD*state.AngularVelocity.Y,
		cfg.YawKP*wrapAngle(target.YawRad-euler.Z)-cfg.AngularRateKD*state.AngularVelocity.Z,
	)

	return controlOutput{
		Commands: mix(model, s.Failure, t, thrustN, torque),
		Target:   target.Position,
	}
}

func mix(model DroneModel, failure Failure, t, thrustN float64, torque math3.Vec3) [4]float64 {
	l := model.ArmLengthM
	kYaw := model.YawTorqueCoeff
	base := thrustN / 4

	// Motor layout: front, right, rear, left. Body +Z is upward thrust.
	forces := [4]float64{
		base + torque.X/(2*l) - torque.Z/(4*kYaw),
		base - torque.Y/(2*l) + torque.Z/(4*kYaw),
		base - torque.X/(2*l) - torque.Z/(4*kYaw),
		base + torque.Y/(2*l) + torque.Z/(4*kYaw),
	}
	var commands [4]float64
	for i := range forces {
		commands[i] = motorCommandForThrust(model, failure, i, t, forces[i])
	}
	return commands
}

func motorCommandForThrust(model DroneModel, failure Failure, motorIndex int, t, desiredThrustN float64) float64 {
	if desiredThrustN <= 0 {
		return 0
	}
	health := 1.0
	if failureActive(failure, motorIndex, t) {
		health = math3.Clamp(failure.Remaining, 0.05, 1)
	}
	linearized := math.Sqrt(desiredThrustN / (model.MaxThrustPerMotorN * health))
	return math3.Clamp(linearized, 0, 1)
}

func currentWaypoint(waypoints []Waypoint, t float64) Waypoint {
	if len(waypoints) == 0 {
		return Waypoint{Position: math3.V(0, 0, 2)}
	}
	current := waypoints[0]
	for _, wp := range waypoints {
		if wp.TimeS <= t {
			current = wp
			continue
		}
		break
	}
	return current
}

func wrapAngle(v float64) float64 {
	for v > math.Pi {
		v -= 2 * math.Pi
	}
	for v < -math.Pi {
		v += 2 * math.Pi
	}
	return v
}
