package repository

import (
	"strings"

	"fpreg/internal/models"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

type FacilityRepository struct {
	db *gorm.DB
}

func NewFacilityRepository(db *gorm.DB) *FacilityRepository {
	return &FacilityRepository{db: db}
}

func (r *FacilityRepository) Create(f *models.Facility) error {
	return r.db.Create(f).Error
}

func (r *FacilityRepository) FindByID(id uuid.UUID) (*models.Facility, error) {
	var f models.Facility
	err := r.db.First(&f, "id = ?", id).Error
	return &f, err
}

func (r *FacilityRepository) FindByIDs(ids []uuid.UUID) ([]models.Facility, error) {
	var items []models.Facility
	if len(ids) == 0 {
		return items, nil
	}
	err := r.db.Where("id IN ?", ids).Find(&items).Error
	return items, err
}

func (r *FacilityRepository) FindByCode(code string) (*models.Facility, error) {
	var f models.Facility
	err := r.db.First(&f, "code = ?", code).Error
	return &f, err
}

func (r *FacilityRepository) FindByUID(uid string) (*models.Facility, error) {
	if uid == "" {
		return nil, gorm.ErrRecordNotFound
	}
	var f models.Facility
	err := r.db.First(&f, "uid = ?", uid).Error
	return &f, err
}

func (r *FacilityRepository) UpsertByUID(f *models.Facility) error {
	existing, err := r.FindByUID(f.UID)
	if err == nil {
		f.ID = existing.ID
		return r.db.Save(f).Error
	}
	return r.db.Create(f).Error
}

func (r *FacilityRepository) Update(f *models.Facility) error {
	return r.db.Save(f).Error
}

func (r *FacilityRepository) Delete(id uuid.UUID) error {
	return r.db.Delete(&models.Facility{}, "id = ?", id).Error
}

// FacilityFilter narrows a facility listing. Empty fields do not filter.
type FacilityFilter struct {
	Search    string
	Levels    []string // any of; "NONE" matches facilities with no level
	Districts []string // any of (case-insensitive)
	Sort      string   // name (default), district, level, newest
}

var facilitySorts = map[string]string{
	"name":     "name ASC",
	"district": "LOWER(district) ASC, name ASC",
	"level":    "level ASC, name ASC",
	"newest":   "created_at DESC",
}

func (r *FacilityRepository) applyFilter(q *gorm.DB, scopeDistrict string, f FacilityFilter) *gorm.DB {
	if d := strings.TrimSpace(scopeDistrict); d != "" {
		q = q.Where("LOWER(TRIM(district)) = LOWER(?)", d)
	}
	if s := strings.TrimSpace(f.Search); s != "" {
		like := "%" + s + "%"
		q = q.Where(
			r.db.Where("name ILIKE ?", like).
				Or("code ILIKE ?", like).
				Or("district ILIKE ?", like).
				Or("subcounty ILIKE ?", like),
		)
	}
	if len(f.Levels) > 0 {
		var levels []string
		none := false
		for _, l := range f.Levels {
			if strings.EqualFold(strings.TrimSpace(l), "NONE") {
				none = true
			} else if l = strings.TrimSpace(l); l != "" {
				levels = append(levels, l)
			}
		}
		switch {
		case none && len(levels) > 0:
			q = q.Where("(TRIM(level) IN ? OR COALESCE(TRIM(level), '') = '')", levels)
		case none:
			q = q.Where("COALESCE(TRIM(level), '') = ''")
		case len(levels) > 0:
			q = q.Where("TRIM(level) IN ?", levels)
		}
	}
	if len(f.Districts) > 0 {
		var ds []string
		for _, d := range f.Districts {
			if d = strings.ToLower(strings.TrimSpace(d)); d != "" {
				ds = append(ds, d)
			}
		}
		if len(ds) > 0 {
			q = q.Where("LOWER(TRIM(district)) IN ?", ds)
		}
	}
	return q
}

// ListFiltered lists facilities matching f. A non-empty scopeDistrict limits the
// listing to that district whatever f says.
func (r *FacilityRepository) ListFiltered(page, perPage int, scopeDistrict string, f FacilityFilter) ([]models.Facility, int64, error) {
	var facilities []models.Facility
	var total int64

	q := r.applyFilter(r.db.Model(&models.Facility{}), scopeDistrict, f)
	if err := q.Count(&total).Error; err != nil {
		return nil, 0, err
	}
	order, ok := facilitySorts[f.Sort]
	if !ok {
		order = facilitySorts["name"]
	}
	err := q.Order(order).
		Offset((page - 1) * perPage).
		Limit(perPage).
		Find(&facilities).Error
	return facilities, total, err
}

func (r *FacilityRepository) List(page, perPage int, search string) ([]models.Facility, int64, error) {
	return r.ListFiltered(page, perPage, "", FacilityFilter{Search: search})
}

// ListByDistrict lists facilities whose district matches (case-insensitive, trimmed).
func (r *FacilityRepository) ListByDistrict(page, perPage int, district, search string) ([]models.Facility, int64, error) {
	return r.ListFiltered(page, perPage, district, FacilityFilter{Search: search})
}

// FacetCount is one distinct value of a column and how many rows have it.
type FacetCount struct {
	Value string `json:"value"`
	Total int64  `json:"total"`
}

// FacilityFacets holds the distinct levels and districts in a scope, for filter menus.
type FacilityFacets struct {
	Levels    []FacetCount `json:"levels"`
	Districts []FacetCount `json:"districts"`
}

// Facets counts facilities by level and by district within scopeDistrict (all facilities when empty).
func (r *FacilityRepository) Facets(scopeDistrict string) (FacilityFacets, error) {
	out := FacilityFacets{Levels: []FacetCount{}, Districts: []FacetCount{}}
	base := func() *gorm.DB {
		return r.applyFilter(r.db.Model(&models.Facility{}), scopeDistrict, FacilityFilter{})
	}
	if err := base().Select("COALESCE(TRIM(level), '') AS value, COUNT(*) AS total").
		Group("value").Order("value").Scan(&out.Levels).Error; err != nil {
		return out, err
	}
	err := base().Select("COALESCE(TRIM(district), '') AS value, COUNT(*) AS total").
		Group("value").Order("value").Scan(&out.Districts).Error
	return out, err
}

// FindIDsByDistrict returns all facility IDs in the given district.
func (r *FacilityRepository) FindIDsByDistrict(district string) ([]uuid.UUID, error) {
	d := strings.TrimSpace(district)
	var ids []uuid.UUID
	err := r.db.Model(&models.Facility{}).
		Where("LOWER(TRIM(district)) = LOWER(?)", d).
		Pluck("id", &ids).Error
	return ids, err
}

// ListDistinctDistricts returns unique district names from facilities (trimmed),
// one canonical spelling per case-insensitive group, sorted A–Z.
func (r *FacilityRepository) ListDistinctDistricts() ([]string, error) {
	var rows []struct {
		D string `gorm:"column:d"`
	}
	err := r.db.Raw(`
		SELECT MIN(TRIM(district)) AS d
		FROM facilities
		WHERE district IS NOT NULL AND TRIM(district) <> ''
		GROUP BY LOWER(TRIM(district))
		ORDER BY MIN(TRIM(district)) ASC
	`).Scan(&rows).Error
	if err != nil {
		return nil, err
	}
	out := make([]string, 0, len(rows))
	for _, row := range rows {
		if row.D != "" {
			out = append(out, row.D)
		}
	}
	return out, nil
}

// FacilityBelongsToDistrict returns true if the facility's district matches (case-insensitive).
func (r *FacilityRepository) FacilityBelongsToDistrict(facilityID uuid.UUID, district string) (bool, error) {
	d := strings.TrimSpace(district)
	if d == "" {
		return false, nil
	}
	var f models.Facility
	err := r.db.Select("id", "district").First(&f, "id = ?", facilityID).Error
	if err != nil {
		return false, err
	}
	return strings.EqualFold(strings.TrimSpace(f.District), d), nil
}
