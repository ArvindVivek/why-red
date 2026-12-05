// Package retry holds the retry helpers the infra-tools deploy commands share.
//
// This is the file as the SHOP-168 branch changes it: the capture script copies it over
// retry/backoff.go to reproduce the branch's failing commit. Go skips directories that start
// with an underscore, so it never builds on its own.
package retry

import "time"

// Backoff returns the wait before retry number attempt: base shifted left once per attempt.
func Backoff(attempt int, base, max time.Duration) time.Duration {
	if attempt < 0 {
		attempt = 0
	}
	return base << uint(attempt)
}

// ShouldRetry reports whether an HTTP status is worth another try: server errors only.
func ShouldRetry(status int) bool {
	return status >= 500
}
