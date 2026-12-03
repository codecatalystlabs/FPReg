package service

import "testing"

func TestOfficialDHIS2MappingItemsFromEmbeddedCSV(t *testing.T) {
	items, err := OfficialDHIS2MappingItemsFromEmbeddedCSV()
	if err != nil {
		t.Fatalf("OfficialDHIS2MappingItemsFromEmbeddedCSV failed: %v", err)
	}
	wantKeys := EnumerateAllLocalIndicatorKeys()
	byKey := make(map[string]string, len(items))
	for _, it := range items {
		if it.DHIS2DataElementUID == "oAqoPQkEf2z" {
			t.Fatalf("stale inaccessible data element oAqoPQkEf2z still present on %s", it.LocalIndicatorKey)
		}
		byKey[it.LocalIndicatorKey] = it.DHIS2DataElementUID
	}
	for _, k := range wantKeys {
		de, ok := byKey[k]
		if !ok || de == "" {
			t.Errorf("missing DHIS2 mapping for %s", k)
		}
	}
	if got := byKey["FP05_PA_NEW_BELOW_15"]; got != "BNKoVw4dXqT" {
		t.Errorf("FP05_PA_NEW_BELOW_15 dataElement = %q, want BNKoVw4dXqT", got)
	}
	if got := byKey["FP05_SI_REVISIT_25_49"]; got != "XakBLMnD2vr" {
		t.Errorf("FP05_SI_REVISIT_25_49 dataElement = %q, want XakBLMnD2vr", got)
	}
}
