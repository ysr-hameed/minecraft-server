package main

import (
	"encoding/json"
	"golang.org/x/oauth2"
	"os"
	"path/filepath"
	"testing"
)

func TestRefreshReplacesPrivateCache(t *testing.T) {
	dir := t.TempDir()
	file := filepath.Join(dir, "account.json")
	for _, value := range []string{"initial", "refreshed"} {
		if err := save(file, &oauth2.Token{RefreshToken: value}); err != nil {
			t.Fatal(err)
		}
		info, err := os.Stat(file)
		if err != nil || info.Mode().Perm() != 0600 {
			t.Fatal("token must be owner-only")
		}
		raw, err := os.ReadFile(file)
		var token oauth2.Token
		if err != nil || json.Unmarshal(raw, &token) != nil || token.RefreshToken != value {
			t.Fatal("cache was not replaced")
		}
	}
	entries, err := os.ReadDir(dir)
	if err != nil || len(entries) != 1 {
		t.Fatal("unexpected temporary files")
	}
}
