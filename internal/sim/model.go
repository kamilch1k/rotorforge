package sim

import (
	"time"

	"github.com/kamilch1k/rotorforge/internal/math3"
)

const Gravity = 9.80665

type DroneModel struct {
	Name               string        `json:"name"`
	MassKg             float64       `json:"massKg"`
	ArmLengthM         float64       `json:"armLengthM"`
	Inertia            math3.Vec3    `json:"inertia"`
	MaxThrustPerMotorN float64       `json:"maxThrustPerMotorN"`
	YawTorqueCoeff     float64       `json:"yawTorqueCoeff"`
	MotorTimeConstantS float64       `json:"motorTimeConstantS"`
	LinearDrag         float64       `json:"linearDrag"`
	AngularDrag        float64       `json:"angularDrag"`
	Battery            BatteryModel  `json:"battery"`
	Controller         ControllerCfg `json:"controller"`
}

type BatteryModel struct {
	CapacityWh         float64 `json:"capacityWh"`
	InternalResistance float64 `json:"internalResistance"`
	NominalVoltage     float64 `json:"nominalVoltage"`
	SagAtLowCharge     float64 `json:"sagAtLowCharge"`
}

type ControllerCfg struct {
	PositionKP       float64 `json:"positionKp"`
	VelocityKP       float64 `json:"velocityKp"`
	MaxHorizontalMps float64 `json:"maxHorizontalMps"`
	MaxTiltRad       float64 `json:"maxTiltRad"`
	AltitudeKP       float64 `json:"altitudeKp"`
	AltitudeKD       float64 `json:"altitudeKd"`
	AttitudeKP       float64 `json:"attitudeKp"`
	AngularRateKD    float64 `json:"angularRateKd"`
	YawKP            float64 `json:"yawKp"`
}

type Scenario struct {
	ID           string        `json:"id"`
	Description  string        `json:"description"`
	DurationS    float64       `json:"durationS"`
	TimeStepS    float64       `json:"timeStepS"`
	Model        DroneModel    `json:"model"`
	InitialState State         `json:"initialState"`
	Waypoints    []Waypoint    `json:"waypoints"`
	Wind         WindField     `json:"wind"`
	Disturbances []Disturbance `json:"disturbances"`
	Failure      Failure       `json:"failure"`
	CaptureEvery int           `json:"captureEvery"`
}

type Waypoint struct {
	TimeS    float64    `json:"timeS"`
	Position math3.Vec3 `json:"position"`
	YawRad   float64    `json:"yawRad"`
}

type WindField struct {
	Base        math3.Vec3 `json:"base"`
	Gust        math3.Vec3 `json:"gust"`
	FrequencyHz float64    `json:"frequencyHz"`
	ShearZ      float64    `json:"shearZ"`
}

type Disturbance struct {
	TimeS     float64    `json:"timeS"`
	DurationS float64    `json:"durationS"`
	ForceN    math3.Vec3 `json:"forceN"`
	TorqueNm  math3.Vec3 `json:"torqueNm"`
	Label     string     `json:"label"`
}

type Failure struct {
	MotorIndex int     `json:"motorIndex"`
	StartsAtS  float64 `json:"startsAtS"`
	Remaining  float64 `json:"remaining"`
}

type State struct {
	Position        math3.Vec3 `json:"position"`
	Velocity        math3.Vec3 `json:"velocity"`
	Orientation     math3.Quat `json:"orientation"`
	AngularVelocity math3.Vec3 `json:"angularVelocity"`
	MotorCommands   [4]float64 `json:"motorCommands"`
	MotorThrottles  [4]float64 `json:"motorThrottles"`
	BatteryWh       float64    `json:"batteryWh"`
}

type Frame struct {
	TimeS           float64    `json:"timeS"`
	Position        math3.Vec3 `json:"position"`
	Velocity        math3.Vec3 `json:"velocity"`
	Orientation     math3.Quat `json:"orientation"`
	EulerRad        math3.Vec3 `json:"eulerRad"`
	AngularVelocity math3.Vec3 `json:"angularVelocity"`
	MotorThrottles  [4]float64 `json:"motorThrottles"`
	BatteryWh       float64    `json:"batteryWh"`
	Target          math3.Vec3 `json:"target"`
	Wind            math3.Vec3 `json:"wind"`
	ErrorMeters     float64    `json:"errorMeters"`
	Event           string     `json:"event,omitempty"`
}

type Report struct {
	ScenarioID       string    `json:"scenarioId"`
	Description      string    `json:"description"`
	GeneratedAt      time.Time `json:"generatedAt"`
	Stable           bool      `json:"stable"`
	DurationS        float64   `json:"durationS"`
	FrameCount       int       `json:"frameCount"`
	MaxTiltRad       float64   `json:"maxTiltRad"`
	MaxSpeedMps      float64   `json:"maxSpeedMps"`
	MaxAltitudeM     float64   `json:"maxAltitudeM"`
	FinalErrorMeters float64   `json:"finalErrorMeters"`
	EnergyUsedWh     float64   `json:"energyUsedWh"`
	Events           []string  `json:"events"`
	Frames           []Frame   `json:"frames"`
}

func DefaultModel() DroneModel {
	return DroneModel{
		Name:               "RF-X4 survey quad",
		MassKg:             1.72,
		ArmLengthM:         0.23,
		Inertia:            math3.V(0.021, 0.021, 0.038),
		MaxThrustPerMotorN: 7.6,
		YawTorqueCoeff:     0.018,
		MotorTimeConstantS: 0.055,
		LinearDrag:         0.18,
		AngularDrag:        0.08,
		Battery: BatteryModel{
			CapacityWh:         96,
			InternalResistance: 0.045,
			NominalVoltage:     14.8,
			SagAtLowCharge:     0.22,
		},
		Controller: ControllerCfg{
			PositionKP:       0.62,
			VelocityKP:       1.05,
			MaxHorizontalMps: 3.7,
			MaxTiltRad:       0.38,
			AltitudeKP:       4.2,
			AltitudeKD:       3.1,
			AttitudeKP:       6.8,
			AngularRateKD:    3.2,
			YawKP:            1.4,
		},
	}
}
