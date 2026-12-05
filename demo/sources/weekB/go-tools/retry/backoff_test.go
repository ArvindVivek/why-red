package retry

import (
	"fmt"
	"testing"
	"time"
)

func TestBackoffDoubles(t *testing.T) {
	for attempt, want := range []time.Duration{time.Second, 2 * time.Second, 4 * time.Second, 8 * time.Second} {
		if got := Backoff(attempt, time.Second, time.Minute); got != want {
			t.Errorf("Backoff(%d) = %v, want %v", attempt, got, want)
		}
	}
}

func TestBackoffCapped(t *testing.T) {
	for _, attempt := range []int{5, 6, 10} {
		t.Run(fmt.Sprintf("attempt_%d", attempt), func(t *testing.T) {
			if got := Backoff(attempt, time.Second, 30*time.Second); got != 30*time.Second {
				t.Errorf("Backoff(%d) = %v, want the 30s cap", attempt, got)
			}
		})
	}
}

func TestBackoffNegativeAttempt(t *testing.T) {
	if got := Backoff(-3, time.Second, time.Minute); got != time.Second {
		t.Errorf("Backoff(-3) = %v, want the base wait", got)
	}
}

func TestShouldRetryServerErrors(t *testing.T) {
	for _, status := range []int{500, 502, 503} {
		if !ShouldRetry(status) {
			t.Errorf("ShouldRetry(%d) = false, want true", status)
		}
	}
	for _, status := range []int{200, 301, 404} {
		if ShouldRetry(status) {
			t.Errorf("ShouldRetry(%d) = true, want false", status)
		}
	}
}

func TestShouldRetryRateLimit(t *testing.T) {
	if !ShouldRetry(429) {
		t.Error("ShouldRetry(429) = false, want true: a rate limit is worth another try")
	}
}
