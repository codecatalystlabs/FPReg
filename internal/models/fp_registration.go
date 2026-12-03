package models

import (
	"strings"

	"github.com/google/uuid"
)

// AgeGroups are the HMIS / DHIS2 age bands used by the register, the monthly
// report and the dashboard, youngest first.
var AgeGroups = []string{"<15", "15-19", "20-24", "25-49", "50+"}

// AgeGroupForAge returns the band an age in years falls in.
func AgeGroupForAge(age int) string {
	switch {
	case age < 15:
		return "<15"
	case age <= 19:
		return "15-19"
	case age <= 24:
		return "20-24"
	case age <= 49:
		return "25-49"
	default:
		return "50+"
	}
}

// NormalizeAgeGroup returns the canonical code for g, or "" if g is not an age group.
func NormalizeAgeGroup(g string) string {
	g = strings.ReplaceAll(strings.TrimSpace(g), "–", "-")
	for _, known := range AgeGroups {
		if g == known {
			return known
		}
	}
	return ""
}

// LegacyAgeGroup maps the spellings older entries, imports and API clients used
// for an age band (e.g. "15–19", "15_19", "16-19", "10-14", "50 plus", "50_PLUS",
// "BELOW_15") to its canonical code. It returns "" when g is not recognisable.
// Unlike NormalizeAgeGroup it is for reading stored data, not validating input.
func LegacyAgeGroup(g string) string {
	if n := NormalizeAgeGroup(g); n != "" {
		return n
	}
	s := strings.ToLower(g)
	for _, r := range []string{" ", "years", "year", "yrs", "yr"} {
		s = strings.ReplaceAll(s, r, "")
	}
	for _, r := range []string{"–", "—", "_"} {
		s = strings.ReplaceAll(s, r, "-")
	}
	switch s {
	case "<15", "<=14", "below-15", "below15", "under-15", "under15", "0-14", "10-14", "-14":
		return "<15"
	case "15-19", "16-19":
		return "15-19"
	case "20-24":
		return "20-24"
	case "25-49":
		return "25-49"
	case "50+", "50-", "50plus", "50-plus", "50-120", "50-+", ">=50", ">49":
		return "50+"
	}
	return ""
}

// AgeGroupOrderSQL sorts rows youngest band first; unknown bands sort last.
const AgeGroupOrderSQL = `CASE age_group WHEN '<15' THEN 0 WHEN '15-19' THEN 1 WHEN '20-24' THEN 2 WHEN '25-49' THEN 3 WHEN '50+' THEN 4 ELSE 5 END`

type FPRegistration struct {
	BaseModel

	// Facility & user context
	FacilityID uuid.UUID `gorm:"type:uuid;not null;index" json:"facility_id"`
	Facility   Facility  `gorm:"foreignKey:FacilityID" json:"facility,omitempty"`
	CreatedBy  uuid.UUID `gorm:"type:uuid;not null;index" json:"created_by"`
	Creator    User      `gorm:"foreignKey:CreatedBy" json:"creator,omitempty"`

	// Offline sync (mobile app). ClientRef is the id the phone gave an entry when it saved
	// it; sending the same entry again (say after the first answer was lost) returns the
	// stored row instead of recording the visit twice. Version goes up by one on every
	// change; an edit sends the version it started from and is refused with 409 when the
	// entry has changed since.
	ClientRef *uuid.UUID `gorm:"type:uuid;uniqueIndex" json:"client_ref,omitempty"`
	Version   int        `gorm:"not null;default:1" json:"version"`
	// Replayed is set on the answer to a create that matched an entry already stored.
	Replayed bool `gorm:"-" json:"replayed,omitempty"`

	// Column 1 – Serial number (resets monthly)
	VisitDate    Date `gorm:"type:date;not null;index" json:"visit_date"`
	SerialNumber int  `gorm:"not null" json:"serial_number"`

	// Column 2 – Client number (auto-generated, nullable for visitors)
	ClientNumber *string `gorm:"size:30;index" json:"client_number,omitempty"`
	IsVisitor    bool    `gorm:"default:false" json:"is_visitor"`

	// Column 3 – NIN
	NIN string `gorm:"size:30" json:"nin,omitempty"`

	// Column 4 – Client name & contact. The name is optional: an entry may be recorded
	// without one, in which case both parts are empty strings.
	Surname     string `gorm:"size:100;not null" json:"surname"`
	GivenName   string `gorm:"size:100;not null" json:"given_name"`
	PhoneNumber string `gorm:"size:20" json:"phone_number,omitempty"`

	// Column 5 – Physical address
	Village   string `gorm:"size:100" json:"village,omitempty"`
	Parish    string `gorm:"size:100" json:"parish,omitempty"`
	Subcounty string `gorm:"size:100" json:"subcounty,omitempty"`
	District  string `gorm:"size:100" json:"district,omitempty"`

	// Column 6 – Sex
	Sex string `gorm:"size:1;not null" json:"sex"`

	// Column 7 – Age. The entry form records the HMIS age group (see AgeGroups).
	// Age holds the exact age only for entries captured in years (older entries and
	// the mobile app); it is 0 when only the group is known.
	AgeGroup string `gorm:"size:10;index" json:"age_group"`
	Age      int    `gorm:"not null;default:0" json:"age"`

	// Column 8 – New user (first time FP user)
	IsNewUser bool `gorm:"default:false" json:"is_new_user"`

	// Column 9 – Revisit
	IsRevisit bool `gorm:"default:false" json:"is_revisit"`

	// Column 10 – Previous method used (if revisit)
	PreviousMethod string `gorm:"size:50" json:"previous_method,omitempty"`

	// Column 11 – HTS code
	HTSCode string `gorm:"size:10" json:"hts_code,omitempty"`

	// Column 12 – FP counseling
	CounselingIndividual bool `gorm:"default:false" json:"counseling_individual"`
	CounselingAsCouple   bool `gorm:"default:false" json:"counseling_as_couple"`
	CounselingOM         bool `gorm:"default:false" json:"counseling_om"`
	CounselingSE         bool `gorm:"default:false" json:"counseling_se"`
	CounselingWD         bool `gorm:"default:false" json:"counseling_wd"`
	CounselingMS         bool `gorm:"default:false" json:"counseling_ms"`

	// Column 13 – Switching method
	IsSwitching     bool   `gorm:"default:false" json:"is_switching"`
	SwitchingReason string `gorm:"size:10" json:"switching_reason,omitempty"`

	// Column 14 – Oral pills
	PillsCOCCycles int `gorm:"default:0" json:"pills_coc_cycles"`
	PillsPOPCycles int `gorm:"default:0" json:"pills_pop_cycles"`
	PillsECPPieces int `gorm:"default:0" json:"pills_ecp_pieces"`

	// Column 15 – Condoms
	CondomsMaleUnits   int `gorm:"default:0" json:"condoms_male_units"`
	CondomsFemaleUnits int `gorm:"default:0" json:"condoms_female_units"`

	// Column 16 – Injectables
	InjectableDMPAIMDoses  int `gorm:"default:0" json:"injectable_dmpa_im_doses"`
	InjectableDMPASCPADoses int `gorm:"default:0" json:"injectable_dmpa_sc_pa_doses"`
	InjectableDMPASCSIDoses int `gorm:"default:0" json:"injectable_dmpa_sc_si_doses"`

	// Column 17 – Implants
	Implant3Years bool `gorm:"default:false" json:"implant_3_years"`
	Implant5Years bool `gorm:"default:false" json:"implant_5_years"`

	// Column 18 – IUDs
	IUDCopperT         bool `gorm:"default:false" json:"iud_copper_t"`
	IUDHormonal3Years  bool `gorm:"default:false" json:"iud_hormonal_3_years"`
	IUDHormonal5Years  bool `gorm:"default:false" json:"iud_hormonal_5_years"`

	// Column 19 – Sterilization
	TubalLigation bool `gorm:"default:false" json:"tubal_ligation"`
	Vasectomy     bool `gorm:"default:false" json:"vasectomy"`

	// Column 20 – Fertility awareness methods
	FAMStandardDays bool `gorm:"default:false" json:"fam_standard_days"`
	FAMLAM          bool `gorm:"default:false" json:"fam_lam"`
	FAMTwoDay       bool `gorm:"default:false" json:"fam_two_day"`

	// Column 21 – Post-pregnancy FP
	PostPartumFPTiming  string `gorm:"size:5" json:"postpartum_fp_timing,omitempty"`
	PostAbortionFPTiming string `gorm:"size:5" json:"post_abortion_fp_timing,omitempty"`

	// Column 22 – LARC removal
	ImplantRemovalReason string `gorm:"size:5" json:"implant_removal_reason,omitempty"`
	ImplantRemovalTiming string `gorm:"size:5" json:"implant_removal_timing,omitempty"`
	IUDRemovalReason     string `gorm:"size:5" json:"iud_removal_reason,omitempty"`
	IUDRemovalTiming     string `gorm:"size:5" json:"iud_removal_timing,omitempty"`

	// Column 23 – Side effects (comma-separated codes)
	SideEffects string `gorm:"size:200" json:"side_effects,omitempty"`

	// Column 24 – Cancer screening
	CervicalCancerScreeningMethod string `gorm:"size:5" json:"cervical_screening_method,omitempty"`
	CervicalCancerStatus          string `gorm:"size:5" json:"cervical_cancer_status,omitempty"`
	CervicalCancerTreatment       string `gorm:"size:5" json:"cervical_cancer_treatment,omitempty"`
	BreastCancerScreening         string `gorm:"size:10" json:"breast_cancer_screening,omitempty"`

	// Column 25 – STI screening
	ScreenedForSTI *bool `gorm:"" json:"screened_for_sti,omitempty"`

	// Column 26 – Referral
	ReferralNumber string `gorm:"size:50" json:"referral_number,omitempty"`
	ReferralReason string `gorm:"size:300" json:"referral_reason,omitempty"`

	// Column 27 – Remarks
	Remarks string `gorm:"type:text" json:"remarks,omitempty"`
}
