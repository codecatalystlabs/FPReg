package service

import (
	"reflect"
	"testing"
)

func TestDiffAuditValues(t *testing.T) {
	oldVals := parseAuditValues(`{"id":"a","updated_at":"2026-11-01","surname":"Nakato","nin":"CF123","age_group":"15-19",
		"is_switching":false,"pills_coc_cycles":0,"facility":{"name":"Demo HC"}}`)
	// nin is tagged omitempty, so clearing it removes the key.
	newVals := parseAuditValues(`{"id":"a","updated_at":"2026-11-29","surname":"Nakato","age_group":"20-24",
		"is_switching":true,"pills_coc_cycles":0,"facility":{"name":"Other HC"}}`)

	got := diffAuditValues(oldVals, newVals)
	want := []AuditChange{
		{Field: "age_group", Old: "15-19", New: "20-24"},
		{Field: "is_switching", Old: false, New: true},
		{Field: "nin", Old: "CF123", New: nil},
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("diffAuditValues = %#v, want %#v", got, want)
	}
}

func TestDiffAuditValuesNeedsBothSides(t *testing.T) {
	vals := parseAuditValues(`{"surname":"Nakato"}`)
	if got := diffAuditValues(nil, vals); got != nil {
		t.Fatalf("created record: want no changes, got %#v", got)
	}
	if got := diffAuditValues(vals, nil); got != nil {
		t.Fatalf("deleted record: want no changes, got %#v", got)
	}
}

func TestCleanAuditValues(t *testing.T) {
	got := cleanAuditValues(parseAuditValues(`{"id":"a","surname":"","given_name":"Sarah","age":0,
		"is_new_user":true,"is_revisit":false,"condoms_male_units":24,"creator":{"email":"x"}}`))
	want := map[string]interface{}{"given_name": "Sarah", "is_new_user": true, "condoms_male_units": float64(24)}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("cleanAuditValues = %#v, want %#v", got, want)
	}
}

func TestRegistrationLabelFromValues(t *testing.T) {
	cases := map[string]string{
		`{"client_number":"DHC261117008","visit_date":"2026-11-17","serial_number":8}`: "Client DHC261117008 · visit 2026-11-17 · S/N 8",
		`{"is_visitor":true,"visit_date":"2026-11-17","serial_number":2}`:              "Visitor · visit 2026-11-17 · S/N 2",
	}
	for raw, want := range cases {
		if got := registrationLabelFromValues(parseAuditValues(raw)); got != want {
			t.Errorf("label(%s) = %q, want %q", raw, got, want)
		}
	}
}
