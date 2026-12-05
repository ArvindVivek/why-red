// Package retry holds the retry helpers the infra-tools deploy commands share.
package retry

import "time"

// Backoff returns the wait before retry number attempt (0 is the first retry): base, doubled each
// time, never more than max.
func Backoff(attempt int, base, max time.Duration) time.Duration {
	if attempt < 0 {
		attempt = 0
	}
	d := base
	for i := 0; i < attempt; i++ {
		d *= 2
		if d >= max {
			return max
		}
	}
	if d > max {
		return max
	}
	return d
}

// ShouldRetry reports whether an HTTP status is worth another try: rate limits and server errors.
func ShouldRetry(status int) bool {
	return status == 429 || status >= 500
}
