package repository

import (
	"strings"

	"fpreg/internal/models"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

type RegistrationRepository struct {
	db *gorm.DB
}

func NewRegistrationRepository(db *gorm.DB) *RegistrationRepository {
	return &RegistrationRepository{db: db}
}

func (r *RegistrationRepository) Create(tx *gorm.DB, reg *models.FPRegistration) error {
	if tx == nil {
		tx = r.db
	}
	return tx.Create(reg).Error
}

func (r *RegistrationRepository) FindByID(id uuid.UUID) (*models.FPRegistration, error) {
	var reg models.FPRegistration
	err := r.db.Preload("Facility").Preload("Creator").
		First(&reg, "id = ?", id).Error
	return &reg, err
}

func (r *RegistrationRepository) Update(reg *models.FPRegistration) error {
	return r.db.Save(reg).Error
}

// FindByClientRef finds the entry a phone saved under ref, including one deleted since.
func (r *RegistrationRepository) FindByClientRef(ref uuid.UUID) (*models.FPRegistration, error) {
	var reg models.FPRegistration
	err := r.db.Unscoped().Preload("Facility").Preload("Creator").
		First(&reg, "client_ref = ?", ref).Error
	return &reg, err
}

// UpdateVersioned writes reg only if the stored row is still at version `expected`, and
// moves it to expected+1. It reports false when the row changed or was deleted meanwhile,
// so two edits can never both be applied on top of the same version.
func (r *RegistrationRepository) UpdateVersioned(reg *models.FPRegistration, expected int) (bool, error) {
	reg.Version = expected + 1
	res := r.db.Model(reg).Where("version = ?", expected).
		Select("*").Omit("ID", "CreatedAt", "DeletedAt", "Facility", "Creator").
		Updates(reg)
	if res.Error != nil {
		reg.Version = expected
		return false, res.Error
	}
	if res.RowsAffected != 1 {
		reg.Version = expected
		return false, nil
	}
	return true, nil
}

func (r *RegistrationRepository) SoftDelete(id uuid.UUID) error {
	return r.db.Delete(&models.FPRegistration{}, "id = ?", id).Error
}

type RegistrationFilter struct {
	FacilityID *uuid.UUID
	// District filters registrations to facilities in this district (trimmed, case-insensitive match).
	District  string
	VisitDate string
	Search    string
	Sex       string
	IsNewUser *bool
	DateFrom  string
	DateTo    string

	// Advanced filters (Submissions page).
	IsVisitor   *bool    // true: visitors only; false: registered clients only
	AgeGroups   []string // HMIS age bands (models.AgeGroups); a row matches if it is in ANY of them
	Named       *bool    // true: a client name was recorded; false: recorded without a name
	Methods     []string // FP method codes (option set "fp_method"); a row matches if it received ANY of them
	HTSCodes    []string // HTS result codes; "NONE" matches rows with no HTS code
	Counseled   *bool    // any counseling flag set
	Switching   *bool
	SideEffects *bool
	Referred    *bool
	CreatedBy   *uuid.UUID
	Sort        string // see registrationSorts
}

// methodConditions maps fp_method option codes to the register columns that record them
// (column names are GORM's snake_case of the model fields, e.g. Implant3Years → implant3_years).
// Keys are matched case-insensitively; unknown codes are ignored.
var methodConditions = map[string]string{
	"COC":     "pills_coc_cycles > 0",
	"POP":     "pills_pop_cycles > 0",
	"ECP":     "pills_ecp_pieces > 0",
	"MC":      "condoms_male_units > 0",
	"FC":      "condoms_female_units > 0",
	"DMPA_IM": "injectable_dmpaim_doses > 0",
	"DMPA_SC": "(injectable_dmpascpa_doses > 0 OR injectable_dmpascs_idoses > 0)",
	"IMP3":    "implant3_years",
	"IMP5":    "implant5_years",
	"IUD_CU":  "iud_copper_t",
	"IUD_H3":  "iud_hormonal3_years",
	"IUD_H5":  "iud_hormonal5_years",
	"TL":      "tubal_ligation",
	"VAS":     "vasectomy",
	"SDM":     "fam_standard_days",
	"LAM":     "famlam",
	"TDM":     "fam_two_day",
}

// registrationSorts whitelists ORDER BY clauses; the default is newest visit first.
var registrationSorts = map[string]string{
	"visit_desc": "visit_date DESC, serial_number DESC",
	"visit_asc":  "visit_date ASC, serial_number ASC",
	// Entries recorded without a name sort after the named ones.
	"name_asc": "(surname = '' AND given_name = '') ASC, LOWER(surname) ASC, LOWER(given_name) ASC, visit_date DESC",
	"age_asc":  models.AgeGroupOrderSQL + " ASC, visit_date DESC",
	"age_desc": models.AgeGroupOrderSQL + " DESC, visit_date DESC",
	"recent":   "created_at DESC",
}

// applyFilter adds the WHERE clauses for f to q. Shared by List and Summary so
// counts always agree with the rows shown.
func (r *RegistrationRepository) applyFilter(q *gorm.DB, f RegistrationFilter) *gorm.DB {
	if f.FacilityID != nil {
		q = q.Where("facility_id = ?", *f.FacilityID)
	}
	if strings.TrimSpace(f.District) != "" {
		d := strings.TrimSpace(f.District)
		q = q.Where("facility_id IN (?)",
			r.db.Model(&models.Facility{}).Select("id").Where("LOWER(TRIM(district)) = LOWER(?)", d))
	}
	if f.VisitDate != "" {
		q = q.Where("visit_date = ?", f.VisitDate)
	}
	if f.Sex != "" {
		q = q.Where("sex = ?", f.Sex)
	}
	if f.IsNewUser != nil {
		q = q.Where("is_new_user = ?", *f.IsNewUser)
	}
	if f.DateFrom != "" {
		q = q.Where("visit_date >= ?", f.DateFrom)
	}
	if f.DateTo != "" {
		q = q.Where("visit_date <= ?", f.DateTo)
	}
	if s := strings.TrimSpace(f.Search); s != "" {
		like := "%" + s + "%"
		q = q.Where(`(surname ILIKE ? OR given_name ILIKE ? OR client_number ILIKE ? OR nin ILIKE ? OR phone_number ILIKE ?
			OR (surname || ' ' || given_name) ILIKE ? OR (given_name || ' ' || surname) ILIKE ?)`,
			like, like, like, like, like, like, like)
	}
	if f.IsVisitor != nil {
		q = q.Where("is_visitor = ?", *f.IsVisitor)
	}
	if len(f.AgeGroups) > 0 {
		var groups []string
		for _, g := range f.AgeGroups {
			if n := models.NormalizeAgeGroup(g); n != "" {
				groups = append(groups, n)
			}
		}
		if len(groups) > 0 {
			q = q.Where("age_group IN ?", groups)
		}
	}
	if f.Named != nil {
		cond := "(TRIM(surname) <> '' OR TRIM(given_name) <> '')"
		if *f.Named {
			q = q.Where(cond)
		} else {
			q = q.Where("NOT " + cond)
		}
	}
	if len(f.Methods) > 0 {
		var conds []string
		seen := map[string]bool{}
		for _, m := range f.Methods {
			key := strings.ToUpper(strings.TrimSpace(m))
			if c, ok := methodConditions[key]; ok && !seen[key] {
				seen[key] = true
				conds = append(conds, c)
			}
		}
		if len(conds) > 0 {
			q = q.Where("(" + strings.Join(conds, " OR ") + ")")
		}
	}
	if len(f.HTSCodes) > 0 {
		var codes []string
		none := false
		for _, c := range f.HTSCodes {
			c = strings.ToUpper(strings.TrimSpace(c))
			if c == "NONE" {
				none = true
			} else if c != "" {
				codes = append(codes, c)
			}
		}
		switch {
		case none && len(codes) > 0:
			q = q.Where("(hts_code IN ? OR hts_code IS NULL OR hts_code = '')", codes)
		case none:
			q = q.Where("(hts_code IS NULL OR hts_code = '')")
		case len(codes) > 0:
			q = q.Where("hts_code IN ?", codes)
		}
	}
	if f.Counseled != nil {
		cond := "(counseling_individual OR counseling_as_couple OR counseling_om OR counseling_se OR counseling_wd OR counseling_ms)"
		if *f.Counseled {
			q = q.Where(cond)
		} else {
			q = q.Where("NOT " + cond)
		}
	}
	if f.Switching != nil {
		q = q.Where("is_switching = ?", *f.Switching)
	}
	if f.SideEffects != nil {
		if *f.SideEffects {
			q = q.Where("COALESCE(side_effects, '') <> ''")
		} else {
			q = q.Where("COALESCE(side_effects, '') = ''")
		}
	}
	if f.Referred != nil {
		cond := "(COALESCE(referral_number, '') <> '' OR COALESCE(referral_reason, '') <> '')"
		if *f.Referred {
			q = q.Where(cond)
		} else {
			q = q.Where("NOT " + cond)
		}
	}
	if f.CreatedBy != nil {
		q = q.Where("created_by = ?", *f.CreatedBy)
	}
	return q
}

func (r *RegistrationRepository) List(page, perPage int, f RegistrationFilter) ([]models.FPRegistration, int64, error) {
	var items []models.FPRegistration
	var total int64

	q := r.applyFilter(r.db.Model(&models.FPRegistration{}), f)

	if err := q.Count(&total).Error; err != nil {
		return nil, 0, err
	}

	order, ok := registrationSorts[f.Sort]
	if !ok {
		order = registrationSorts["visit_desc"]
	}

	err := q.Preload("Facility").Preload("Creator").
		Offset((page - 1) * perPage).Limit(perPage).
		Order(order).
		Find(&items).Error

	return items, total, err
}

// RegistrationSummary breaks a filtered result set down by client type.
type RegistrationSummary struct {
	Total    int64 `json:"total"`
	NewUsers int64 `json:"new_users"`
	Revisits int64 `json:"revisits"`
	Visitors int64 `json:"visitors"`
}

// Summary counts rows matching f, split by new user / revisit / visitor.
// Callers usually clear IsNewUser first so the split covers both types.
func (r *RegistrationRepository) Summary(f RegistrationFilter) (RegistrationSummary, error) {
	var out RegistrationSummary
	err := r.applyFilter(r.db.Model(&models.FPRegistration{}), f).
		Select(`COUNT(*) AS total,
			COALESCE(SUM(CASE WHEN is_new_user THEN 1 ELSE 0 END), 0) AS new_users,
			COALESCE(SUM(CASE WHEN NOT is_new_user THEN 1 ELSE 0 END), 0) AS revisits,
			COALESCE(SUM(CASE WHEN is_visitor THEN 1 ELSE 0 END), 0) AS visitors`).
		Scan(&out).Error
	return out, err
}

func (r *RegistrationRepository) NextSerialNumber(tx *gorm.DB, facilityID uuid.UUID, visitDate string) (int, error) {
	if tx == nil {
		tx = r.db
	}
	var maxSerial *int
	err := tx.Model(&models.FPRegistration{}).
		Where("facility_id = ? AND visit_date = ?", facilityID, visitDate).
		Select("MAX(serial_number)").
		Scan(&maxSerial).Error
	if err != nil {
		return 0, err
	}
	if maxSerial == nil {
		return 1, nil
	}
	return *maxSerial + 1, nil
}

func (r *RegistrationRepository) DB() *gorm.DB {
	return r.db
}
