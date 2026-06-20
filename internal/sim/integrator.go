package sim

import (
	"fmt"
	"math"
	"time"

	"github.com/kamilch1k/rotorforge/internal/math3"
)

func Run(s Scenario) Report {
	if s.Model.MassKg <= 0 {
		s.Model = DefaultModel()
	}
	if s.DurationS <= 0 {
		s.DurationS = 12
	}
	if s.TimeStepS <= 0 {
		s.TimeStepS = 0.005
	}
	if s.CaptureEvery <= 0 {
		s.CaptureEvery = 20
	}
	if s.InitialState.Orientation.W == 0 && s.InitialState.Orientation.X == 0 && s.InitialState.Orientation.Y == 0 && s.InitialState.Orientation.Z == 0 {
		s.InitialState.Orientation = math3.IdentityQuat()
	}
	if s.InitialState.BatteryWh <= 0 {
		s.InitialState.BatteryWh = s.Model.Battery.CapacityWh
	}

	state := s.InitialState
	report := Report{
		ScenarioID:  s.ID,
		Description: s.Description,
		GeneratedAt: time.Now().UTC(),
		DurationS:   s.DurationS,
		Stable:      true,
	}
	steps := int(math.Ceil(s.DurationS / s.TimeStepS))
	initialEnergy := state.BatteryWh

	for step := 0; step <= steps; step++ {
		t := float64(step) * s.TimeStepS
		out := controller(s, state, t)
		state.MotorCommands = out.Commands
		state = integrate(s, state, t, s.TimeStepS)
		event := eventAt(s, t, s.TimeStepS)
		if event != "" {
			report.Events = append(report.Events, fmt.Sprintf("%.2fs %s", t, event))
		}

		if step%s.CaptureEvery == 0 || step == steps {
			frame := captureFrame(s, state, t, out.Target)
			if event != "" {
				frame.Event = event
			}
			report.Frames = append(report.Frames, frame)
			report.MaxSpeedMps = math.Max(report.MaxSpeedMps, state.Velocity.Length())
			report.MaxAltitudeM = math.Max(report.MaxAltitudeM, state.Position.Z)
			report.MaxTiltRad = math.Max(report.MaxTiltRad, tiltMagnitude(state.Orientation))
			if !finiteState(state) || math.Abs(state.Position.X) > 500 || math.Abs(state.Position.Y) > 500 || math.Abs(state.Position.Z) > 200 {
				report.Stable = false
			}
		}
	}

	lastTarget := currentWaypoint(s.Waypoints, s.DurationS).Position
	report.FinalErrorMeters = state.Position.Sub(lastTarget).Length()
	report.EnergyUsedWh = initialEnergy - state.BatteryWh
	report.FrameCount = len(report.Frames)
	return report
}

func integrate(s Scenario, state State, t, dt float64) State {
	model := s.Model
	for i := range state.MotorThrottles {
		cmd := state.MotorCommands[i]
		if failureActive(s.Failure, i, t) {
			cmd *= math.Sqrt(math3.Clamp(s.Failure.Remaining, 0, 1))
		}
		alpha := 1 - math.Exp(-dt/model.MotorTimeConstantS)
		state.MotorThrottles[i] = math3.Lerp(state.MotorThrottles[i], cmd, alpha)
	}

	wind := windAt(s.Wind, state.Position, t)
	relativeAir := state.Velocity.Sub(wind)
	totalThrust, torque := rotorForces(model, state.MotorThrottles)
	bodyThrust := math3.V(0, 0, totalThrust)
	worldThrust := state.Orientation.Rotate(bodyThrust)
	drag := relativeAir.Scale(-model.LinearDrag * relativeAir.Length())
	gravity := math3.V(0, 0, -model.MassKg*Gravity)
	distForce, distTorque := disturbanceAt(s.Disturbances, t)

	force := worldThrust.Add(drag).Add(gravity).Add(distForce)
	accel := force.Scale(1 / model.MassKg)
	state.Velocity = state.Velocity.Add(accel.Scale(dt))
	state.Position = state.Position.Add(state.Velocity.Scale(dt))
	if state.Position.Z < 0 {
		state.Position.Z = 0
		if state.Velocity.Z < 0 {
			state.Velocity.Z *= -0.12
		}
	}

	gyro := state.AngularVelocity.Cross(math3.V(
		model.Inertia.X*state.AngularVelocity.X,
		model.Inertia.Y*state.AngularVelocity.Y,
		model.Inertia.Z*state.AngularVelocity.Z,
	))
	angularDrag := state.AngularVelocity.Scale(model.AngularDrag)
	netTorque := torque.Add(distTorque).Sub(gyro).Sub(angularDrag)
	angularAccel := math3.V(
		netTorque.X/model.Inertia.X,
		netTorque.Y/model.Inertia.Y,
		netTorque.Z/model.Inertia.Z,
	)
	state.AngularVelocity = state.AngularVelocity.Add(angularAccel.Scale(dt))
	state.Orientation = state.Orientation.IntegrateAngularVelocity(state.AngularVelocity, dt)

	powerW := electricalPower(model, state.MotorThrottles, state.BatteryWh)
	state.BatteryWh = math.Max(0, state.BatteryWh-powerW*dt/3600)
	return state
}

func rotorForces(model DroneModel, throttles [4]float64) (float64, math3.Vec3) {
	thrusts := [4]float64{}
	total := 0.0
	for i, throttle := range throttles {
		thrusts[i] = throttle * throttle * model.MaxThrustPerMotorN
		total += thrusts[i]
	}
	l := model.ArmLengthM
	roll := (thrusts[0] - thrusts[2]) * l
	pitch := (thrusts[3] - thrusts[1]) * l
	yaw := (-thrusts[0] + thrusts[1] - thrusts[2] + thrusts[3]) * model.YawTorqueCoeff
	return total, math3.V(roll, pitch, yaw)
}

func electricalPower(model DroneModel, throttles [4]float64, batteryWh float64) float64 {
	load := 0.0
	for _, throttle := range throttles {
		load += throttle * throttle * throttle
	}
	charge := 1.0
	if model.Battery.CapacityWh > 0 {
		charge = math3.Clamp(batteryWh/model.Battery.CapacityWh, 0, 1)
	}
	sag := 1 - model.Battery.SagAtLowCharge*(1-charge)
	return (60 + load*210) / math.Max(0.45, sag)
}

func windAt(field WindField, pos math3.Vec3, t float64) math3.Vec3 {
	phase := math.Sin(2 * math.Pi * field.FrequencyHz * t)
	gust := field.Gust.Scale(phase)
	shear := math3.V(field.ShearZ*pos.Z, -0.4*field.ShearZ*pos.Z, 0)
	return field.Base.Add(gust).Add(shear)
}

func disturbanceAt(events []Disturbance, t float64) (math3.Vec3, math3.Vec3) {
	force := math3.Vec3{}
	torque := math3.Vec3{}
	for _, event := range events {
		if t >= event.TimeS && t <= event.TimeS+event.DurationS {
			force = force.Add(event.ForceN)
			torque = torque.Add(event.TorqueNm)
		}
	}
	return force, torque
}

func captureFrame(s Scenario, state State, t float64, target math3.Vec3) Frame {
	return Frame{
		TimeS:           t,
		Position:        state.Position,
		Velocity:        state.Velocity,
		Orientation:     state.Orientation,
		EulerRad:        state.Orientation.Euler(),
		AngularVelocity: state.AngularVelocity,
		MotorThrottles:  state.MotorThrottles,
		BatteryWh:       state.BatteryWh,
		Target:          target,
		Wind:            windAt(s.Wind, state.Position, t),
		ErrorMeters:     state.Position.Sub(target).Length(),
	}
}

func eventAt(s Scenario, t, dt float64) string {
	for _, event := range s.Disturbances {
		if math.Abs(t-event.TimeS) <= dt/2 {
			return event.Label
		}
	}
	if s.Failure.StartsAtS > 0 && math.Abs(t-s.Failure.StartsAtS) <= dt/2 {
		return fmt.Sprintf("motor %d degraded to %.0f%%", s.Failure.MotorIndex+1, s.Failure.Remaining*100)
	}
	return ""
}

func failureActive(f Failure, motorIndex int, t float64) bool {
	return f.StartsAtS > 0 && f.MotorIndex == motorIndex && t >= f.StartsAtS
}

func tiltMagnitude(q math3.Quat) float64 {
	up := q.Rotate(math3.V(0, 0, 1)).Normalize()
	return math.Acos(math3.Clamp(up.Z, -1, 1))
}

func finiteState(s State) bool {
	values := []float64{s.Position.X, s.Position.Y, s.Position.Z, s.Velocity.X, s.Velocity.Y, s.Velocity.Z, s.Orientation.W, s.Orientation.X, s.Orientation.Y, s.Orientation.Z}
	for _, value := range values {
		if math.IsNaN(value) || math.IsInf(value, 0) {
			return false
		}
	}
	return true
}
