package service

import (
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"fpreg/internal/models"
	"fpreg/internal/repository"
	"fpreg/internal/utils"

	"github.com/google/uuid"
)

type RegistrationService struct {
	regRepo      *repository.RegistrationRepository
	clientNumRepo *repository.ClientNumberRepository
	facilityRepo *repository.FacilityRepository
	auditSvc     *AuditService
}

func NewRegistrationService(
	regRepo *repository.RegistrationRepository,
	clientNumRepo *repository.ClientNumberRepository,
	facilityRepo *repository.FacilityRepository,
	auditSvc *AuditService,
) *RegistrationService {
	return &RegistrationService{
		regRepo:       regRepo,
		clientNumRepo: clientNumRepo,
		facilityRepo:  facilityRepo,
		auditSvc:      auditSvc,
	}
}

type CreateRegistrationInput struct {
	VisitDate   string `json:"visit_date"`
	IsVisitor   bool   `json:"is_visitor"`
	NIN         string `json:"nin"`
	Surname     string `json:"surname"`
	GivenName   string `json:"given_name"`
	PhoneNumber string `json:"phone_number"`
	Village     string `json:"village"`
	Parish      string `json:"parish"`
	Subcounty   string `json:"subcounty"`
	District    string `json:"district"`
	Sex         string `json:"sex"`
	// AgeGroup is one of models.AgeGroups. Clients that still capture the age in
	// years may send Age instead; the group is then derived from it.
	AgeGroup string `json:"age_group"`
	Age      int    `json:"age"`

	IsNewUser      bool   `json:"is_new_user"`
	IsRevisit      bool   `json:"is_revisit"`
	PreviousMethod string `json:"previous_method"`

	HTSCode              string `json:"hts_code"`
	CounselingIndividual bool   `json:"counseling_individual"`
	CounselingAsCouple   bool   `json:"counseling_as_couple"`
	CounselingOM         bool   `json:"counseling_om"`
	CounselingSE         bool   `json:"counseling_se"`
	CounselingWD         bool   `json:"counseling_wd"`
	CounselingMS         bool   `json:"counseling_ms"`

	IsSwitching     bool   `json:"is_switching"`
	SwitchingReason string `json:"switching_reason"`

	PillsCOCCycles int `json:"pills_coc_cycles"`
	PillsPOPCycles int `json:"pills_pop_cycles"`
	PillsECPPieces int `json:"pills_ecp_pieces"`

	CondomsMaleUnits   int `json:"condoms_male_units"`
	CondomsFemaleUnits int `json:"condoms_female_units"`

	InjectableDMPAIMDoses   int `json:"injectable_dmpa_im_doses"`
	InjectableDMPASCPADoses int `json:"injectable_dmpa_sc_pa_doses"`
	InjectableDMPASCSIDoses int `json:"injectable_dmpa_sc_si_doses"`

	Implant3Years bool `json:"implant_3_years"`
	Implant5Years bool `json:"implant_5_years"`

	IUDCopperT        bool `json:"iud_copper_t"`
	IUDHormonal3Years bool `json:"iud_hormonal_3_years"`
	IUDHormonal5Years bool `json:"iud_hormonal_5_years"`

	TubalLigation bool `json:"tubal_ligation"`
	Vasectomy     bool `json:"vasectomy"`

	FAMStandardDays bool `json:"fam_standard_days"`
	FAMLAM          bool `json:"fam_lam"`
	FAMTwoDay       bool `json:"fam_two_day"`

	PostPartumFPTiming   string `json:"postpartum_fp_timing"`
	PostAbortionFPTiming string `json:"post_abortion_fp_timing"`

	ImplantRemovalReason string `json:"implant_removal_reason"`
	ImplantRemovalTiming string `json:"implant_removal_timing"`
	IUDRemovalReason     string `json:"iud_removal_reason"`
	IUDRemovalTiming     string `json:"iud_removal_timing"`

	SideEffects string `json:"side_effects"`

	CervicalScreeningMethod string `json:"cervical_screening_method"`
	CervicalCancerStatus    string `json:"cervical_cancer_status"`
	CervicalCancerTreatment string `json:"cervical_cancer_treatment"`
	BreastCancerScreening   string `json:"breast_cancer_screening"`

	ScreenedForSTI *bool `json:"screened_for_sti"`

	ReferralNumber string `json:"referral_number"`
	ReferralReason string `json:"referral_reason"`
	Remarks        string `json:"remarks"`

	// ClientRef (create only): a UUID the client made up for this entry. Sending the same
	// value again returns the entry already stored instead of a second one.
	ClientRef string `json:"client_ref"`
	// BaseVersion (update only): the version the edit started from. When the entry has
	// changed since, the update is refused with 409 and the entry as it is now.
	BaseVersion *int `json:"base_version"`
}

// ErrRegistrationGone answers a repeated create whose entry has been deleted since it was stored.
var ErrRegistrationGone = errors.New("this entry was deleted after it was saved")

// ConflictError refuses an update made on top of an older version of the entry.
// Current is the entry as it is now, so the client can merge or ask the user.
type ConflictError struct {
	Current *models.FPRegistration
}

func (e *ConflictError) Error() string {
	return "This entry was changed by someone else after you opened it."
}

// Create stores a new entry. When input.ClientRef matches an entry this user already
// stored, that entry is returned with Replayed set and nothing new is written; when that
// entry has since been deleted the error is ErrRegistrationGone.
func (s *RegistrationService) Create(input CreateRegistrationInput, facilityID, userID uuid.UUID, ip, ua string) (*models.FPRegistration, []utils.ErrorDetail, error) {
	input = sanitizeRegistrationInput(input)
	var clientRef *uuid.UUID
	if raw := strings.TrimSpace(input.ClientRef); raw != "" {
		ref, err := uuid.Parse(raw)
		if err != nil {
			return nil, []utils.ErrorDetail{{Field: "client_ref", Message: "client_ref must be a UUID"}}, nil
		}
		if prior, err := s.regRepo.FindByClientRef(ref); err == nil {
			return replayedCreate(prior, userID)
		}
		clientRef = &ref
	}

	errs := s.validateInput(input)
	if len(errs) > 0 {
		return nil, errs, nil
	}
	visitDate, _ := utils.ParseDate(input.VisitDate)
	visitDateStr := visitDate.Format("2006-01-02")
	ageGroup, age := resolveAge(input)

	facility, err := s.facilityRepo.FindByID(facilityID)
	if err != nil {
		return nil, []utils.ErrorDetail{{Message: "Facility not found"}}, nil
	}

	tx := s.regRepo.DB().Begin()

	serialNum, err := s.regRepo.NextSerialNumber(tx, facilityID, visitDateStr)
	if err != nil {
		tx.Rollback()
		return nil, []utils.ErrorDetail{{Message: "Failed to generate serial number"}}, nil
	}

	var clientNumber *string
	if !input.IsVisitor {
		cn, err := s.clientNumRepo.NextClientNumber(tx, facilityID, facility.ClientCodePrefix, visitDate)
		if err != nil {
			tx.Rollback()
			return nil, []utils.ErrorDetail{{Message: "Failed to generate client number"}}, nil
		}
		clientNumber = &cn
	}

	reg := models.FPRegistration{
		FacilityID:   facilityID,
		CreatedBy:    userID,
		VisitDate:    models.Date(visitDateStr),
		SerialNumber: serialNum,
		ClientNumber: clientNumber,
		IsVisitor:    input.IsVisitor,
		ClientRef:    clientRef,
		Version:      1,

		NIN:         input.NIN,
		Surname:     input.Surname,
		GivenName:   input.GivenName,
		PhoneNumber: input.PhoneNumber,
		Village:     input.Village,
		Parish:      input.Parish,
		Subcounty:   input.Subcounty,
		District:    input.District,
		Sex:         input.Sex,
		AgeGroup:    ageGroup,
		Age:         age,

		IsNewUser:      input.IsNewUser,
		IsRevisit:      input.IsRevisit,
		PreviousMethod: input.PreviousMethod,
		HTSCode:        input.HTSCode,

		CounselingIndividual: input.CounselingIndividual,
		CounselingAsCouple:   input.CounselingAsCouple,
		CounselingOM:         input.CounselingOM,
		CounselingSE:         input.CounselingSE,
		CounselingWD:         input.CounselingWD,
		CounselingMS:         input.CounselingMS,

		IsSwitching:     input.IsSwitching,
		SwitchingReason: input.SwitchingReason,

		PillsCOCCycles: input.PillsCOCCycles,
		PillsPOPCycles: input.PillsPOPCycles,
		PillsECPPieces: input.PillsECPPieces,

		CondomsMaleUnits:   input.CondomsMaleUnits,
		CondomsFemaleUnits: input.CondomsFemaleUnits,

		InjectableDMPAIMDoses:   input.InjectableDMPAIMDoses,
		InjectableDMPASCPADoses: input.InjectableDMPASCPADoses,
		InjectableDMPASCSIDoses: input.InjectableDMPASCSIDoses,

		Implant3Years:     input.Implant3Years,
		Implant5Years:     input.Implant5Years,
		IUDCopperT:        input.IUDCopperT,
		IUDHormonal3Years: input.IUDHormonal3Years,
		IUDHormonal5Years: input.IUDHormonal5Years,
		TubalLigation:     input.TubalLigation,
		Vasectomy:         input.Vasectomy,

		FAMStandardDays: input.FAMStandardDays,
		FAMLAM:          input.FAMLAM,
		FAMTwoDay:       input.FAMTwoDay,

		PostPartumFPTiming:   input.PostPartumFPTiming,
		PostAbortionFPTiming: input.PostAbortionFPTiming,

		ImplantRemovalReason: input.ImplantRemovalReason,
		ImplantRemovalTiming: input.ImplantRemovalTiming,
		IUDRemovalReason:     input.IUDRemovalReason,
		IUDRemovalTiming:     input.IUDRemovalTiming,

		SideEffects: input.SideEffects,

		CervicalCancerScreeningMethod: input.CervicalScreeningMethod,
		CervicalCancerStatus:          input.CervicalCancerStatus,
		CervicalCancerTreatment:       input.CervicalCancerTreatment,
		BreastCancerScreening:         input.BreastCancerScreening,

		ScreenedForSTI: input.ScreenedForSTI,
		ReferralNumber: input.ReferralNumber,
		ReferralReason: input.ReferralReason,
		Remarks:        input.Remarks,
	}

	if err := s.regRepo.Create(tx, &reg); err != nil {
		tx.Rollback()
		// The same entry sent twice at once: the other request stored it first.
		if clientRef != nil {
			if prior, ferr := s.regRepo.FindByClientRef(*clientRef); ferr == nil {
				return replayedCreate(prior, userID)
			}
		}
		return nil, []utils.ErrorDetail{{Message: "Failed to save registration"}}, nil
	}

	if err := tx.Commit().Error; err != nil {
		return nil, []utils.ErrorDetail{{Message: "Failed to commit registration"}}, nil
	}

	s.auditSvc.LogChange(&userID, &facilityID, models.AuditCreate,
		"fp_registration", reg.ID.String(), ip, ua, registrationAuditLabel(&reg), nil, reg)

	return &reg, nil, nil
}

// replayedCreate answers a create whose client_ref is already stored.
func replayedCreate(prior *models.FPRegistration, userID uuid.UUID) (*models.FPRegistration, []utils.ErrorDetail, error) {
	if prior.CreatedBy != userID {
		return nil, []utils.ErrorDetail{{Field: "client_ref", Message: "client_ref is already used by another entry"}}, nil
	}
	if prior.DeletedAt.Valid {
		return nil, nil, ErrRegistrationGone
	}
	prior.Replayed = true
	return prior, nil, nil
}

// Update applies input to the entry. With input.BaseVersion set, an entry that has changed
// since that version is not touched and the error is a *ConflictError carrying the entry
// as it is now. Without it the update still never lands on top of a concurrent one.
func (s *RegistrationService) Update(id uuid.UUID, input CreateRegistrationInput, userID uuid.UUID, ip, ua string) (*models.FPRegistration, []utils.ErrorDetail, error) {
	existing, err := s.regRepo.FindByID(id)
	if err != nil {
		return nil, []utils.ErrorDetail{{Message: "Registration not found"}}, nil
	}
	if input.BaseVersion != nil && *input.BaseVersion != existing.Version {
		return nil, nil, &ConflictError{Current: existing}
	}

	input = sanitizeRegistrationInput(input)
	errs := s.validateInput(input)
	if len(errs) > 0 {
		return nil, errs, nil
	}

	expected := existing.Version
	oldJSON, _ := json.Marshal(existing)

	visitDateStr, _ := utils.NormalizeDate(input.VisitDate)
	existing.VisitDate = models.Date(visitDateStr)
	existing.NIN = input.NIN
	existing.Surname = input.Surname
	existing.GivenName = input.GivenName
	existing.PhoneNumber = input.PhoneNumber
	existing.Village = input.Village
	existing.Parish = input.Parish
	existing.Subcounty = input.Subcounty
	existing.District = input.District
	existing.Sex = input.Sex
	ageGroup, age := resolveAge(input)
	if age == 0 && ageGroup == existing.AgeGroup {
		// Same band as before: keep the exact age if one was recorded.
		age = existing.Age
	}
	existing.AgeGroup = ageGroup
	existing.Age = age
	existing.IsNewUser = input.IsNewUser
	existing.IsRevisit = input.IsRevisit
	existing.PreviousMethod = input.PreviousMethod
	existing.HTSCode = input.HTSCode
	existing.CounselingIndividual = input.CounselingIndividual
	existing.CounselingAsCouple = input.CounselingAsCouple
	existing.CounselingOM = input.CounselingOM
	existing.CounselingSE = input.CounselingSE
	existing.CounselingWD = input.CounselingWD
	existing.CounselingMS = input.CounselingMS
	existing.IsSwitching = input.IsSwitching
	existing.SwitchingReason = input.SwitchingReason
	existing.PillsCOCCycles = input.PillsCOCCycles
	existing.PillsPOPCycles = input.PillsPOPCycles
	existing.PillsECPPieces = input.PillsECPPieces
	existing.CondomsMaleUnits = input.CondomsMaleUnits
	existing.CondomsFemaleUnits = input.CondomsFemaleUnits
	existing.InjectableDMPAIMDoses = input.InjectableDMPAIMDoses
	existing.InjectableDMPASCPADoses = input.InjectableDMPASCPADoses
	existing.InjectableDMPASCSIDoses = input.InjectableDMPASCSIDoses
	existing.Implant3Years = input.Implant3Years
	existing.Implant5Years = input.Implant5Years
	existing.IUDCopperT = input.IUDCopperT
	existing.IUDHormonal3Years = input.IUDHormonal3Years
	existing.IUDHormonal5Years = input.IUDHormonal5Years
	existing.TubalLigation = input.TubalLigation
	existing.Vasectomy = input.Vasectomy
	existing.FAMStandardDays = input.FAMStandardDays
	existing.FAMLAM = input.FAMLAM
	existing.FAMTwoDay = input.FAMTwoDay
	existing.PostPartumFPTiming = input.PostPartumFPTiming
	existing.PostAbortionFPTiming = input.PostAbortionFPTiming
	existing.ImplantRemovalReason = input.ImplantRemovalReason
	existing.ImplantRemovalTiming = input.ImplantRemovalTiming
	existing.IUDRemovalReason = input.IUDRemovalReason
	existing.IUDRemovalTiming = input.IUDRemovalTiming
	existing.SideEffects = input.SideEffects
	existing.CervicalCancerScreeningMethod = input.CervicalScreeningMethod
	existing.CervicalCancerStatus = input.CervicalCancerStatus
	existing.CervicalCancerTreatment = input.CervicalCancerTreatment
	existing.BreastCancerScreening = input.BreastCancerScreening
	existing.ScreenedForSTI = input.ScreenedForSTI
	existing.ReferralNumber = input.ReferralNumber
	existing.ReferralReason = input.ReferralReason
	existing.Remarks = input.Remarks

	ok, err := s.regRepo.UpdateVersioned(existing, expected)
	if err != nil {
		return nil, []utils.ErrorDetail{{Message: "Failed to update registration"}}, nil
	}
	if !ok {
		// Changed (or deleted) between reading it and writing it
		current, ferr := s.regRepo.FindByID(id)
		if ferr != nil {
			return nil, []utils.ErrorDetail{{Message: "Registration not found"}}, nil
		}
		return nil, nil, &ConflictError{Current: current}
	}

	var oldMap interface{}
	_ = json.Unmarshal(oldJSON, &oldMap)
	s.auditSvc.LogChange(&userID, &existing.FacilityID, models.AuditUpdate,
		"fp_registration", existing.ID.String(), ip, ua, registrationAuditLabel(existing), oldMap, existing)

	return existing, nil, nil
}

func (s *RegistrationService) GetByID(id uuid.UUID) (*models.FPRegistration, error) {
	return s.regRepo.FindByID(id)
}

func (s *RegistrationService) List(page, perPage int, f repository.RegistrationFilter) ([]models.FPRegistration, int64, error) {
	return s.regRepo.List(page, perPage, f)
}

func (s *RegistrationService) Summary(f repository.RegistrationFilter) (repository.RegistrationSummary, error) {
	return s.regRepo.Summary(f)
}

func (s *RegistrationService) Stats(f repository.RegistrationFilter, parts []string) (repository.RegistrationStats, error) {
	return s.regRepo.Stats(f, parts)
}

func (s *RegistrationService) Delete(id uuid.UUID, userID uuid.UUID, ip, ua string) error {
	reg, err := s.regRepo.FindByID(id)
	if err != nil {
		return errors.New("registration not found")
	}
	if err := s.regRepo.SoftDelete(id); err != nil {
		return err
	}
	s.auditSvc.LogChange(&userID, &reg.FacilityID, models.AuditDelete,
		"fp_registration", id.String(), ip, ua, registrationAuditLabel(reg), reg, nil)
	return nil
}

// LogView records that a user opened a client's register entry.
func (s *RegistrationService) LogView(reg *models.FPRegistration, userID uuid.UUID, ip, ua string) {
	s.auditSvc.Log(&userID, &reg.FacilityID, models.AuditView,
		"fp_registration", reg.ID.String(), ip, ua, registrationAuditLabel(reg))
}

// registrationAuditLabel identifies an entry in the audit log without repeating
// the client's name: client number (or "Visitor"), visit date and serial number.
func registrationAuditLabel(reg *models.FPRegistration) string {
	who := "Visitor"
	if reg.ClientNumber != nil && *reg.ClientNumber != "" {
		who = "Client " + *reg.ClientNumber
	}
	return fmt.Sprintf("%s · visit %s · S/N %d", who, reg.VisitDate, reg.SerialNumber)
}

// resolveAge returns the age group to store and the exact age, if one was sent.
// Call it only after validateInput has passed.
func resolveAge(input CreateRegistrationInput) (string, int) {
	if g := models.NormalizeAgeGroup(input.AgeGroup); g != "" {
		if input.Age > 0 && models.AgeGroupForAge(input.Age) == g {
			return g, input.Age
		}
		return g, 0
	}
	return models.AgeGroupForAge(input.Age), input.Age
}

// sanitizeRegistrationInput trims strings, normalizes sex/date, and clears
// fields that skip logic makes inapplicable so stale hidden values from clients
// can never corrupt a record or trigger spurious errors.
func sanitizeRegistrationInput(in CreateRegistrationInput) CreateRegistrationInput {
	in.VisitDate = strings.TrimSpace(in.VisitDate)
	if norm, ok := utils.NormalizeDate(in.VisitDate); ok {
		in.VisitDate = norm
	}
	in.NIN = strings.TrimSpace(in.NIN)
	in.Surname = strings.TrimSpace(in.Surname)
	in.GivenName = strings.TrimSpace(in.GivenName)
	in.PhoneNumber = strings.TrimSpace(in.PhoneNumber)
	in.Village = strings.TrimSpace(in.Village)
	in.Parish = strings.TrimSpace(in.Parish)
	in.Subcounty = strings.TrimSpace(in.Subcounty)
	in.District = strings.TrimSpace(in.District)
	in.Sex = strings.ToUpper(strings.TrimSpace(in.Sex))
	in.AgeGroup = strings.TrimSpace(in.AgeGroup)
	in.PreviousMethod = strings.TrimSpace(in.PreviousMethod)
	in.HTSCode = strings.TrimSpace(in.HTSCode)
	in.SwitchingReason = strings.TrimSpace(in.SwitchingReason)
	in.PostPartumFPTiming = strings.TrimSpace(in.PostPartumFPTiming)
	in.PostAbortionFPTiming = strings.TrimSpace(in.PostAbortionFPTiming)
	in.ImplantRemovalReason = strings.TrimSpace(in.ImplantRemovalReason)
	in.ImplantRemovalTiming = strings.TrimSpace(in.ImplantRemovalTiming)
	in.IUDRemovalReason = strings.TrimSpace(in.IUDRemovalReason)
	in.IUDRemovalTiming = strings.TrimSpace(in.IUDRemovalTiming)
	in.SideEffects = strings.TrimSpace(in.SideEffects)
	in.CervicalScreeningMethod = strings.TrimSpace(in.CervicalScreeningMethod)
	in.CervicalCancerStatus = strings.TrimSpace(in.CervicalCancerStatus)
	in.CervicalCancerTreatment = strings.TrimSpace(in.CervicalCancerTreatment)
	in.BreastCancerScreening = strings.TrimSpace(in.BreastCancerScreening)
	in.ReferralNumber = strings.TrimSpace(in.ReferralNumber)
	in.ReferralReason = strings.TrimSpace(in.ReferralReason)
	in.Remarks = strings.TrimSpace(in.Remarks)

	// Dependent skip-logic cleanup
	if !in.IsRevisit {
		in.PreviousMethod = ""
	}
	if !in.IsSwitching {
		in.SwitchingReason = ""
	}
	if in.Sex == "M" {
		in.PillsCOCCycles = 0
		in.PillsPOPCycles = 0
		in.PillsECPPieces = 0
		in.CondomsFemaleUnits = 0
		in.InjectableDMPAIMDoses = 0
		in.InjectableDMPASCPADoses = 0
		in.InjectableDMPASCSIDoses = 0
		in.Implant3Years = false
		in.Implant5Years = false
		in.IUDCopperT = false
		in.IUDHormonal3Years = false
		in.IUDHormonal5Years = false
		in.TubalLigation = false
		in.FAMStandardDays = false
		in.FAMLAM = false
		in.FAMTwoDay = false
		in.PostPartumFPTiming = ""
		in.PostAbortionFPTiming = ""
		in.ImplantRemovalReason = ""
		in.ImplantRemovalTiming = ""
		in.IUDRemovalReason = ""
		in.IUDRemovalTiming = ""
		in.SideEffects = ""
		in.CervicalScreeningMethod = ""
		in.CervicalCancerStatus = ""
		in.CervicalCancerTreatment = ""
		in.BreastCancerScreening = ""
	} else if in.Sex == "F" {
		in.Vasectomy = false
	}
	if in.ImplantRemovalReason == "" {
		in.ImplantRemovalTiming = ""
	}
	if in.IUDRemovalReason == "" {
		in.IUDRemovalTiming = ""
	}
	if in.CervicalCancerStatus != "2" {
		in.CervicalCancerTreatment = ""
	}
	return in
}

func (s *RegistrationService) validateInput(input CreateRegistrationInput) []utils.ErrorDetail {
	var errs []utils.ErrorDetail

	if strings.TrimSpace(input.VisitDate) == "" {
		errs = append(errs, utils.ErrorDetail{Field: "visit_date", Message: "Visit date is required"})
	} else if !utils.IsValidDate(input.VisitDate) {
		errs = append(errs, utils.ErrorDetail{Field: "visit_date", Message: "Visit date must be a valid calendar date (YYYY-MM-DD)"})
	}
	// The client's name is optional.
	checkLen := func(val, field, label string, max int) {
		if len([]rune(strings.TrimSpace(val))) > max {
			errs = append(errs, utils.ErrorDetail{
				Field:   field,
				Message: fmt.Sprintf("%s must be %d characters or fewer", label, max),
			})
		}
	}
	checkLen(input.NIN, "nin", "NIN", 30)
	checkLen(input.Surname, "surname", "Surname", 100)
	checkLen(input.GivenName, "given_name", "Given name", 100)
	checkLen(input.PhoneNumber, "phone_number", "Phone number", 20)
	checkLen(input.Village, "village", "Village", 100)
	checkLen(input.Parish, "parish", "Parish", 100)
	checkLen(input.Subcounty, "subcounty", "Subcounty", 100)
	checkLen(input.District, "district", "District", 100)
	checkLen(input.SideEffects, "side_effects", "Side effects", 200)
	checkLen(input.ReferralNumber, "referral_number", "Referral number", 50)
	checkLen(input.ReferralReason, "referral_reason", "Referral reason", 300)

	if !utils.IsValidSex(input.Sex) {
		errs = append(errs, utils.ErrorDetail{Field: "sex", Message: "Sex must be M or F"})
	}
	sex := strings.ToUpper(strings.TrimSpace(input.Sex))
	switch {
	case strings.TrimSpace(input.AgeGroup) != "":
		g := models.NormalizeAgeGroup(input.AgeGroup)
		if g == "" {
			errs = append(errs, utils.ErrorDetail{Field: "age_group", Message: "Choose an age group from the list"})
		} else if sex == "F" && g == "50+" {
			errs = append(errs, utils.ErrorDetail{Field: "age_group", Message: "For females, the oldest age group is 25–49"})
		}
	case input.Age == 0:
		errs = append(errs, utils.ErrorDetail{Field: "age_group", Message: "Age group is required"})
	// Below: an age in years, sent by clients that do not use age groups yet.
	case input.Age < 10:
		errs = append(errs, utils.ErrorDetail{Field: "age", Message: "Age must be 10 years or above"})
	case sex == "F" && input.Age > 49:
		errs = append(errs, utils.ErrorDetail{Field: "age", Message: "For females, age must not exceed 49 years"})
	case input.Age > 120:
		errs = append(errs, utils.ErrorDetail{Field: "age", Message: "Age must be 10–120 years"})
	}
	if input.IsNewUser && input.IsRevisit {
		errs = append(errs, utils.ErrorDetail{Field: "is_new_user", Message: "Cannot be both new user and revisit"})
	}
	if !input.IsNewUser && !input.IsRevisit {
		errs = append(errs, utils.ErrorDetail{Field: "is_new_user", Message: "Must be either new user or revisit"})
	}
	if input.IsRevisit && strings.TrimSpace(input.PreviousMethod) == "" {
		errs = append(errs, utils.ErrorDetail{Field: "previous_method", Message: "Previous method required for revisit"})
	}
	if input.IsSwitching && strings.TrimSpace(input.SwitchingReason) == "" {
		errs = append(errs, utils.ErrorDetail{Field: "switching_reason", Message: "Reason required when switching method"})
	}
	if strings.TrimSpace(input.PostPartumFPTiming) != "" && strings.TrimSpace(input.PostAbortionFPTiming) != "" {
		errs = append(errs, utils.ErrorDetail{Field: "postpartum_fp_timing", Message: "Choose either postpartum or post-abortion timing, not both"})
	}
	for _, q := range []struct {
		v     int
		field string
		label string
	}{
		{input.PillsCOCCycles, "pills_coc_cycles", "CoC cycles"},
		{input.PillsPOPCycles, "pills_pop_cycles", "POP cycles"},
		{input.PillsECPPieces, "pills_ecp_pieces", "ECP pieces"},
		{input.CondomsMaleUnits, "condoms_male_units", "Male condoms"},
		{input.CondomsFemaleUnits, "condoms_female_units", "Female condoms"},
		{input.InjectableDMPAIMDoses, "injectable_dmpa_im_doses", "DMPA-IM doses"},
		{input.InjectableDMPASCPADoses, "injectable_dmpa_sc_pa_doses", "DMPA-SC PA doses"},
		{input.InjectableDMPASCSIDoses, "injectable_dmpa_sc_si_doses", "DMPA-SC SI doses"},
	} {
		if q.v < 0 {
			errs = append(errs, utils.ErrorDetail{Field: q.field, Message: q.label + " cannot be negative"})
		}
	}

	return errs
}
