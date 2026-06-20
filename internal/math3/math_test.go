package math3

import (
	"math"
	"testing"
)

func TestQuatRotation(t *testing.T) {
	q := QuatFromEuler(0, 0, math.Pi/2)
	got := q.Rotate(V(1, 0, 0))
	if math.Abs(got.X) > 1e-9 || math.Abs(got.Y-1) > 1e-9 {
		t.Fatalf("rotated vector = %+v, want near y-axis", got)
	}
}

func TestVectorClampLength(t *testing.T) {
	got := V(3, 4, 0).ClampLength(2)
	if math.Abs(got.Length()-2) > 1e-9 {
		t.Fatalf("length = %f, want 2", got.Length())
	}
}
