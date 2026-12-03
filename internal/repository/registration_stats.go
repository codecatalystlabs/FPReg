package repository

import (
	"fmt"
	"strings"

	"fpreg/internal/models"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

// MethodFamily groups fp_method codes the way the dashboard charts them.
// A visit counts once per family, however many of the family's methods it received.
type MethodFamily struct {
	Key   string
	Name  string
	Codes []string
}

// MethodFamilies follows the register's method columns 14 to 20, in order.
var MethodFamilies = []MethodFamily{
	{"pills", "Oral pills", []string{"COC", "POP", "ECP"}},
	{"condoms", "Condoms", []string{"MC", "FC"}},
	{"injectables", "Injectables", []string{"DMPA_IM", "DMPA_SC"}},
	{"implants", "Implants", []string{"IMP3", "IMP5"}},
	{"iuds", "IUDs", []string{"IUD_CU", "IUD_H3", "IUD_H5"}},
	{"permanent", "Permanent methods", []string{"TL", "VAS"}},
	{"fam", "Fertility awareness", []string{"SDM", "LAM", "TDM"}},
}

// Every breakdown splits its count the way Summary does: revisits are all rows
// that are not new users, so new_users + revisits always equals total.
const statsSplitCols = `COUNT(*) AS total,
	COALESCE(SUM(CASE WHEN is_new_user THEN 1 ELSE 0 END), 0) AS new_users,
	COALESCE(SUM(CASE WHEN NOT is_new_user THEN 1 ELSE 0 END), 0) AS revisits`

// HMIS / DHIS2 age bands (models.AgeGroups), stored on every row.
const statsAgeGroupExpr = `age_group`

const statsFacilityLimit = 10

type StatsDate struct {
	Date     string `json:"date"`
	Total    int64  `json:"total"`
	NewUsers int64  `json:"new_users"`
	Revisits int64  `json:"revisits"`
}

type StatsAgeSex struct {
	AgeGroup string `json:"age_group"`
	Sex      string `json:"sex"`
	Total    int64  `json:"total"`
	NewUsers int64  `json:"new_users"`
	Revisits int64  `json:"revisits"`
}

type StatsMethod struct {
	Key      string   `json:"key"`
	Name     string   `json:"name"`
	Codes    []string `json:"codes"`
	Total    int64    `json:"total"`
	NewUsers int64    `json:"new_users"`
	Revisits int64    `json:"revisits"`
}

// StatsCode counts rows by an option-set code. An empty code means "not recorded".
type StatsCode struct {
	Code  string `json:"code"`
	Total int64  `json:"total"`
}

// StatsCounseling counts visits by counselling type and topic (register column 12).
// Counseled is visits with any of the six flags set.
type StatsCounseling struct {
	Counseled  int64 `json:"counseled"`
	Individual int64 `json:"individual"`
	AsCouple   int64 `json:"as_couple"`
	OM         int64 `json:"om"`
	SE         int64 `json:"se"`
	WD         int64 `json:"wd"`
	MS         int64 `json:"ms"`
}

type StatsFacility struct {
	FacilityID uuid.UUID `json:"facility_id"`
	Name       string    `json:"name"`
	Level      string    `json:"level"`
	Total      int64     `json:"total"`
	NewUsers   int64     `json:"new_users"`
	Revisits   int64     `json:"revisits"`
}

// RegistrationStats holds the dashboard's breakdowns of one filtered result set.
// Parts that were not requested stay nil.
type RegistrationStats struct {
	Summary    *RegistrationSummary `json:"summary"`
	ByDate     []StatsDate          `json:"by_date"`
	ByAgeSex   []StatsAgeSex        `json:"by_age_sex"`
	ByMethod   []StatsMethod        `json:"by_method"`
	ByHTS      []StatsCode          `json:"by_hts"`
	Counseling *StatsCounseling     `json:"counseling"`
	ByFacility []StatsFacility      `json:"by_facility"`
	// FacilityCount is how many facilities have rows in the result set; ByFacility
	// lists the busiest ones only.
	FacilityCount *int64 `json:"facility_count"`
}

// StatsParts names the breakdowns a caller can ask for.
var StatsParts = []string{"summary", "by_date", "by_age_sex", "by_method", "by_hts", "counseling", "by_facility"}

// Stats computes the requested breakdowns of the rows matching f. An empty
// parts list means all of them. Unknown part names are ignored.
func (r *RegistrationRepository) Stats(f RegistrationFilter, parts []string) (RegistrationStats, error) {
	var out RegistrationStats
	want := map[string]bool{}
	for _, p := range parts {
		want[strings.ToLower(strings.TrimSpace(p))] = true
	}
	if len(want) == 0 {
		for _, p := range StatsParts {
			want[p] = true
		}
	}
	base := func() *gorm.DB { return r.applyFilter(r.db.Model(&models.FPRegistration{}), f) }

	if want["summary"] {
		sum, err := r.Summary(f)
		if err != nil {
			return out, err
		}
		out.Summary = &sum
	}

	if want["by_date"] {
		out.ByDate = []StatsDate{}
		if err := base().Select("TO_CHAR(visit_date, 'YYYY-MM-DD') AS date, " + statsSplitCols).
			Group("visit_date").Order("visit_date").Scan(&out.ByDate).Error; err != nil {
			return out, err
		}
	}

	if want["by_age_sex"] {
		out.ByAgeSex = []StatsAgeSex{}
		if err := base().Select(statsAgeGroupExpr + ", sex, " + statsSplitCols).
			Group("age_group, sex").Scan(&out.ByAgeSex).Error; err != nil {
			return out, err
		}
	}

	if want["by_method"] {
		methods, err := r.statsByMethod(base())
		if err != nil {
			return out, err
		}
		out.ByMethod = methods
	}

	if want["by_hts"] {
		out.ByHTS = []StatsCode{}
		if err := base().Select("UPPER(TRIM(COALESCE(hts_code, ''))) AS code, COUNT(*) AS total").
			Group("code").Order("total DESC, code").Scan(&out.ByHTS).Error; err != nil {
			return out, err
		}
	}

	if want["counseling"] {
		sum := func(col, as string) string {
			return "COALESCE(SUM(CASE WHEN " + col + " THEN 1 ELSE 0 END), 0) AS " + as
		}
		var cs StatsCounseling
		if err := base().Select(strings.Join([]string{
			sum("(counseling_individual OR counseling_as_couple OR counseling_om OR counseling_se OR counseling_wd OR counseling_ms)", "counseled"),
			sum("counseling_individual", "individual"),
			sum("counseling_as_couple", "as_couple"),
			sum("counseling_om", "om"),
			sum("counseling_se", "se"),
			sum("counseling_wd", "wd"),
			sum("counseling_ms", "ms"),
		}, ", ")).Scan(&cs).Error; err != nil {
			return out, err
		}
		out.Counseling = &cs
	}

	if want["by_facility"] {
		facilities, count, err := r.statsByFacility(base)
		if err != nil {
			return out, err
		}
		out.ByFacility = facilities
		out.FacilityCount = &count
	}

	return out, nil
}

// statsByMethod counts visits per method family in one pass over the filtered rows.
func (r *RegistrationRepository) statsByMethod(q *gorm.DB) ([]StatsMethod, error) {
	cols := make([]string, 0, len(MethodFamilies)*2)
	for i, fam := range MethodFamilies {
		conds := make([]string, 0, len(fam.Codes))
		for _, code := range fam.Codes {
			conds = append(conds, methodConditions[code])
		}
		anyOf := "(" + strings.Join(conds, " OR ") + ")"
		cols = append(cols,
			fmt.Sprintf("COALESCE(SUM(CASE WHEN %s THEN 1 ELSE 0 END), 0) AS f%d_total", anyOf, i),
			fmt.Sprintf("COALESCE(SUM(CASE WHEN %s AND is_new_user THEN 1 ELSE 0 END), 0) AS f%d_new", anyOf, i))
	}

	vals := make([]int64, len(cols))
	rows, err := q.Select(strings.Join(cols, ", ")).Rows()
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	if rows.Next() {
		ptrs := make([]interface{}, len(vals))
		for i := range vals {
			ptrs[i] = &vals[i]
		}
		if err := rows.Scan(ptrs...); err != nil {
			return nil, err
		}
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	out := make([]StatsMethod, len(MethodFamilies))
	for i, fam := range MethodFamilies {
		total, newUsers := vals[i*2], vals[i*2+1]
		out[i] = StatsMethod{Key: fam.Key, Name: fam.Name, Codes: fam.Codes, Total: total, NewUsers: newUsers, Revisits: total - newUsers}
	}
	return out, nil
}

// statsByFacility returns the busiest facilities in the result set and how many
// facilities it spans in total.
func (r *RegistrationRepository) statsByFacility(base func() *gorm.DB) ([]StatsFacility, int64, error) {
	var count int64
	if err := base().Distinct("facility_id").Count(&count).Error; err != nil {
		return nil, 0, err
	}
	out := []StatsFacility{}
	if err := base().Select("facility_id, " + statsSplitCols).
		Group("facility_id").Order("total DESC, facility_id").Limit(statsFacilityLimit).
		Scan(&out).Error; err != nil {
		return nil, 0, err
	}
	if len(out) == 0 {
		return out, count, nil
	}

	ids := make([]uuid.UUID, len(out))
	for i, row := range out {
		ids[i] = row.FacilityID
	}
	var facilities []models.Facility
	// Unscoped: a facility removed after its entries were recorded still needs its name.
	if err := r.db.Unscoped().Select("id, name, level").Where("id IN ?", ids).Find(&facilities).Error; err != nil {
		return nil, 0, err
	}
	byID := make(map[uuid.UUID]models.Facility, len(facilities))
	for _, fac := range facilities {
		byID[fac.ID] = fac
	}
	for i := range out {
		if fac, ok := byID[out[i].FacilityID]; ok {
			out[i].Name, out[i].Level = fac.Name, fac.Level
		}
	}
	return out, count, nil
}
