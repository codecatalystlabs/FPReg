package service

import (
	"testing"

	"fpreg/internal/models"
)

func validInput() CreateRegistrationInput {
	return CreateRegistrationInput{
		VisitDate: "2026-11-29", Sex: "F", AgeGroup: "20-24", IsNewUser: true,
	}
}

func errorFields(in CreateRegistrationInput) map[string]string {
	out := map[string]string{}
	for _, e := range (&RegistrationService{}).validateInput(in) {
		out[e.Field] = e.Message
	}
	return out
}

func TestValidateInputNameIsOptional(t *testing.T) {
	if errs := errorFields(validInput()); len(errs) != 0 {
		t.Fatalf("entry without a client name should be valid, got %v", errs)
	}
}

func TestValidateInputAgeGroup(t *testing.T) {
	cases := []struct {
		name      string
		edit      func(*CreateRegistrationInput)
		wantField string
	}{
		{"every band is accepted for males", func(in *CreateRegistrationInput) { in.Sex = "M"; in.AgeGroup = "50+" }, ""},
		{"en dash from the form label is accepted", func(in *CreateRegistrationInput) { in.AgeGroup = "25–49" }, ""},
		{"missing age", func(in *CreateRegistrationInput) { in.AgeGroup = "" }, "age_group"},
		{"unknown band", func(in *CreateRegistrationInput) { in.AgeGroup = "30-34" }, "age_group"},
		{"females stop at 25-49", func(in *CreateRegistrationInput) { in.AgeGroup = "50+" }, "age_group"},
		{"exact age still accepted", func(in *CreateRegistrationInput) { in.AgeGroup = ""; in.Age = 31 }, ""},
		{"exact age below 10", func(in *CreateRegistrationInput) { in.AgeGroup = ""; in.Age = 9 }, "age"},
		{"exact age above 49 for a female", func(in *CreateRegistrationInput) { in.AgeGroup = ""; in.Age = 50 }, "age"},
	}
	for _, tc := range cases {
		in := validInput()
		tc.edit(&in)
		errs := errorFields(in)
		if tc.wantField == "" && len(errs) != 0 {
			t.Errorf("%s: want valid, got %v", tc.name, errs)
		}
		if tc.wantField != "" && errs[tc.wantField] == "" {
			t.Errorf("%s: want an error on %q, got %v", tc.name, tc.wantField, errs)
		}
	}
}

func TestResolveAge(t *testing.T) {
	cases := []struct {
		in        CreateRegistrationInput
		wantGroup string
		wantAge   int
	}{
		{CreateRegistrationInput{AgeGroup: "15-19"}, "15-19", 0},
		{CreateRegistrationInput{Age: 31}, "25-49", 31},
		{CreateRegistrationInput{AgeGroup: "25–49", Age: 31}, "25-49", 31},
		// The group wins when the two disagree; the stale exact age is dropped.
		{CreateRegistrationInput{AgeGroup: "20-24", Age: 31}, "20-24", 0},
	}
	for _, tc := range cases {
		g, a := resolveAge(tc.in)
		if g != tc.wantGroup || a != tc.wantAge {
			t.Errorf("resolveAge(%+v) = (%q, %d), want (%q, %d)", tc.in, g, a, tc.wantGroup, tc.wantAge)
		}
	}
}

func TestAgeGroupForAgeMatchesReportBands(t *testing.T) {
	for age, want := range map[int]string{10: "<15", 14: "<15", 15: "15-19", 19: "15-19", 20: "20-24", 24: "20-24", 25: "25-49", 49: "25-49", 50: "50+"} {
		if got := models.AgeGroupForAge(age); got != want {
			t.Errorf("AgeGroupForAge(%d) = %q, want %q", age, got, want)
		}
		reg := models.FPRegistration{AgeGroup: models.AgeGroupForAge(age)}
		if reportAgeBand(&reg) != classifyAge(age) {
			t.Errorf("age %d: report band from group %q is %q, from age %q", age, reg.AgeGroup, reportAgeBand(&reg), classifyAge(age))
		}
	}
}
