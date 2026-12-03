package service

import (
	"encoding/json"
	"errors"
	"strings"
	"testing"
	"time"

	"fpreg/internal/models"

	"github.com/google/uuid"
	"gorm.io/gorm"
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

func TestValidateInputVisitDate(t *testing.T) {
	cases := []struct {
		name      string
		date      string
		wantError bool
	}{
		{"valid YYYY-MM-DD", "2026-12-03", false},
		{"valid ISO timestamp", "2026-12-03T10:15:00Z", false},
		{"leap day on leap year", "2024-02-29", false},
		{"non-existent calendar date", "2026-02-30", true},
		{"leap day on non-leap year", "2026-02-29", true},
		{"empty date", "", true},
		{"garbage string", "not-a-date", true},
	}
	for _, tc := range cases {
		in := validInput()
		in.VisitDate = tc.date
		errs := errorFields(sanitizeRegistrationInput(in))
		hasErr := errs["visit_date"] != ""
		if hasErr != tc.wantError {
			t.Errorf("%s (%q): hasErr=%v, want %v (errs=%v)", tc.name, tc.date, hasErr, tc.wantError, errs)
		}
	}
}

func TestSanitizeRegistrationInput(t *testing.T) {
	// Male client with stale female-only fields + stale revisit/switching/LARC/CC fields
	in := CreateRegistrationInput{
		VisitDate:               "2026-12-03T00:00:00Z",
		Sex:                     " m ",
		AgeGroup:                "25-49",
		IsNewUser:               true,
		IsRevisit:               false,
		PreviousMethod:          "COC",
		IsSwitching:             false,
		SwitchingReason:         "SE",
		PillsCOCCycles:          3,
		CondomsFemaleUnits:      10,
		CondomsMaleUnits:        20,
		Implant3Years:           true,
		TubalLigation:           true,
		Vasectomy:               true,
		PostPartumFPTiming:      "1",
		ImplantRemovalReason:    "1",
		ImplantRemovalTiming:    "1",
		CervicalCancerStatus:    "2",
		CervicalCancerTreatment: "1",
		SideEffects:             "IB",
	}
	got := sanitizeRegistrationInput(in)
	if got.VisitDate != "2026-12-03" {
		t.Errorf("VisitDate = %q, want 2026-12-03", got.VisitDate)
	}
	if got.Sex != "M" {
		t.Errorf("Sex = %q, want M", got.Sex)
	}
	if got.PreviousMethod != "" || got.SwitchingReason != "" {
		t.Errorf("expected previous_method and switching_reason cleared, got %q / %q", got.PreviousMethod, got.SwitchingReason)
	}
	if got.PillsCOCCycles != 0 || got.CondomsFemaleUnits != 0 || got.Implant3Years || got.TubalLigation {
		t.Errorf("expected female-only methods cleared for M")
	}
	if got.CondomsMaleUnits != 20 || !got.Vasectomy {
		t.Errorf("expected male methods preserved for M")
	}
	if got.PostPartumFPTiming != "" || got.ImplantRemovalReason != "" || got.CervicalCancerTreatment != "" || got.SideEffects != "" {
		t.Errorf("expected female-only sections cleared for M")
	}

	// Female client with stale vasectomy & non-positive cervical status
	inF := CreateRegistrationInput{
		VisitDate:               "2026-12-03",
		Sex:                     "F",
		AgeGroup:                "20-24",
		IsNewUser:               true,
		Vasectomy:               true,
		CervicalCancerStatus:    "1",
		CervicalCancerTreatment: "1",
	}
	gotF := sanitizeRegistrationInput(inF)
	if gotF.Vasectomy {
		t.Errorf("expected vasectomy cleared for F")
	}
	if gotF.CervicalCancerTreatment != "" {
		t.Errorf("expected cervical_cancer_treatment cleared when status != 2")
	}
}

func TestValidateInputLengthsAndQuantities(t *testing.T) {
	in := validInput()
	in.PhoneNumber = strings.Repeat("7", 25)
	in.PillsCOCCycles = -1
	in.PostPartumFPTiming = "1"
	in.PostAbortionFPTiming = "1"
	errs := errorFields(in)
	for _, field := range []string{"phone_number", "pills_coc_cycles", "postpartum_fp_timing"} {
		if errs[field] == "" {
			t.Errorf("expected validation error on %q, got %v", field, errs)
		}
	}
}

func TestModelsDateJSONAndSQL(t *testing.T) {
	var d models.Date
	if err := json.Unmarshal([]byte(`"2026-12-03T14:22:00Z"`), &d); err != nil {
		t.Fatalf("Unmarshal ISO date failed: %v", err)
	}
	if string(d) != "2026-12-03" {
		t.Fatalf("got %q, want 2026-12-03", d)
	}
	b, err := json.Marshal(d)
	if err != nil || string(b) != `"2026-12-03"` {
		t.Fatalf("Marshal = (%s, %v), want \"2026-12-03\"", string(b), err)
	}
	val, err := d.Value()
	if err != nil {
		t.Fatalf("Value() error: %v", err)
	}
	if s, ok := val.(string); !ok || s != "2026-12-03" {
		t.Fatalf("Value() = %#v, want \"2026-12-03\"", val)
	}
	var scanned models.Date
	if err := scanned.Scan(time.Date(2026, 12, 3, 0, 0, 0, 0, time.UTC)); err != nil {
		t.Fatalf("Scan(time.Time) failed: %v", err)
	}
	if string(scanned) != "2026-12-03" {
		t.Fatalf("scanned = %q, want 2026-12-03", scanned)
	}
}

func TestReplayedCreate(t *testing.T) {
	owner := uuid.New()

	stored := &models.FPRegistration{CreatedBy: owner}
	reg, errs, err := replayedCreate(stored, owner)
	if err != nil || errs != nil || reg == nil || !reg.Replayed {
		t.Fatalf("same user repeating a create should get the stored entry back, got reg=%v errs=%v err=%v", reg, errs, err)
	}

	other := &models.FPRegistration{CreatedBy: uuid.New()}
	if _, errs, err := replayedCreate(other, owner); err != nil || len(errs) != 1 || errs[0].Field != "client_ref" {
		t.Fatalf("a client_ref stored by someone else must be refused as a field error, got errs=%v err=%v", errs, err)
	}

	deleted := &models.FPRegistration{CreatedBy: owner}
	deleted.DeletedAt = gorm.DeletedAt{Time: time.Now(), Valid: true}
	if _, _, err := replayedCreate(deleted, owner); !errors.Is(err, ErrRegistrationGone) {
		t.Fatalf("repeating a create for a deleted entry should be ErrRegistrationGone, got %v", err)
	}
}
