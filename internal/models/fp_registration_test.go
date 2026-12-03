package models

import "testing"

func TestLegacyAgeGroup(t *testing.T) {
	cases := map[string]string{
		"<15": "<15", "15-19": "15-19", "50+": "50+", // already canonical
		"15–19": "15-19", " 25-49 ": "25-49", // en dash, padding
		"15_19": "15-19", "16_19": "15-19", "16-19": "15-19",
		"BELOW_15": "<15", "10-14": "<15", "0-14": "<15",
		"20_24": "20-24", "25 - 49": "25-49",
		"50_PLUS": "50+", "50 plus": "50+", "50-": "50+",
		"": "", "30-34": "", "adult": "",
	}
	for in, want := range cases {
		if got := LegacyAgeGroup(in); got != want {
			t.Errorf("LegacyAgeGroup(%q) = %q, want %q", in, got, want)
		}
	}
}
