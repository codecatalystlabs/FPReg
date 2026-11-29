package repository

import (
	"strings"

	"fpreg/internal/models"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

type AuditRepository struct {
	db *gorm.DB
}

func NewAuditRepository(db *gorm.DB) *AuditRepository {
	return &AuditRepository{db: db}
}

func (r *AuditRepository) Create(log *models.AuditLog) error {
	return r.db.Create(log).Error
}

type AuditFilter struct {
	UserID     *uuid.UUID
	FacilityID *uuid.UUID
	// DistrictScope, when non-empty, limits logs to facilities in this district or users assigned to it.
	DistrictScope string
	// FacilityScope limits logs to one facility: entries filed under it or made by its users.
	FacilityScope *uuid.UUID
	Actions       []string // any of
	Entities      []string // any of
	// Search matches the detail text, record ID, IP address, or the acting user's name or email.
	Search   string
	DateFrom string // YYYY-MM-DD, inclusive
	DateTo   string // YYYY-MM-DD, inclusive
	Sort     string // "oldest" for oldest first; anything else is newest first
}

func (r *AuditRepository) applyFilter(q *gorm.DB, f AuditFilter) *gorm.DB {
	if f.UserID != nil {
		q = q.Where("user_id = ?", *f.UserID)
	}
	if f.FacilityID != nil {
		q = q.Where("facility_id = ?", *f.FacilityID)
	}
	if d := strings.TrimSpace(f.DistrictScope); d != "" {
		q = q.Where(`(
			facility_id IN (SELECT id FROM facilities WHERE LOWER(TRIM(district)) = LOWER(?))
			OR user_id IN (
				SELECT id FROM users WHERE facility_id IN (
					SELECT id FROM facilities WHERE LOWER(TRIM(district)) = LOWER(?)
				)
				OR (role = ? AND LOWER(TRIM(COALESCE(district, ''))) = LOWER(?))
			)
		)`, d, d, models.RoleDistrictBiostatistician, d)
	}
	if f.FacilityScope != nil {
		q = q.Where("(facility_id = ? OR user_id IN (SELECT id FROM users WHERE facility_id = ?))",
			*f.FacilityScope, *f.FacilityScope)
	}
	if len(f.Actions) > 0 {
		q = q.Where("action IN ?", f.Actions)
	}
	if len(f.Entities) > 0 {
		q = q.Where("entity IN ?", f.Entities)
	}
	if s := strings.TrimSpace(f.Search); s != "" {
		like := "%" + s + "%"
		q = q.Where(`(detail ILIKE ? OR entity_id ILIKE ? OR ip_address ILIKE ?
			OR user_id IN (SELECT id FROM users WHERE full_name ILIKE ? OR email ILIKE ?))`,
			like, like, like, like, like)
	}
	if f.DateFrom != "" {
		q = q.Where("created_at >= ?::date", f.DateFrom)
	}
	if f.DateTo != "" {
		q = q.Where("created_at < ?::date + INTERVAL '1 day'", f.DateTo)
	}
	return q
}

func (r *AuditRepository) List(page, perPage int, f AuditFilter) ([]models.AuditLog, int64, error) {
	var logs []models.AuditLog
	var total int64

	q := r.applyFilter(r.db.Model(&models.AuditLog{}), f)
	if err := q.Count(&total).Error; err != nil {
		return nil, 0, err
	}

	order := "created_at DESC, id DESC"
	if f.Sort == "oldest" {
		order = "created_at ASC, id ASC"
	}
	err := q.Offset((page - 1) * perPage).Limit(perPage).Order(order).Find(&logs).Error
	return logs, total, err
}

// FindByID returns one entry if it is inside the scope f describes.
func (r *AuditRepository) FindByID(id uuid.UUID, f AuditFilter) (*models.AuditLog, error) {
	var entry models.AuditLog
	err := r.applyFilter(r.db.Model(&models.AuditLog{}), f).First(&entry, "id = ?", id).Error
	if err != nil {
		return nil, err
	}
	return &entry, nil
}

// AuditActionCount is how many entries in a result set have one action.
type AuditActionCount struct {
	Action string `json:"action"`
	Total  int64  `json:"total"`
}

// CountByAction counts the entries matching f per action.
func (r *AuditRepository) CountByAction(f AuditFilter) ([]AuditActionCount, error) {
	out := []AuditActionCount{}
	err := r.applyFilter(r.db.Model(&models.AuditLog{}), f).
		Select("action, COUNT(*) AS total").Group("action").Order("total DESC, action").
		Scan(&out).Error
	return out, err
}

// AuditActor is the part of a user shown next to an audit entry.
type AuditActor struct {
	ID       uuid.UUID   `json:"id"`
	FullName string      `json:"full_name"`
	Email    string      `json:"email"`
	Role     models.Role `json:"role"`
	IsActive bool        `json:"is_active"`
	Removed  bool        `json:"removed"`
}

// AuditFacility is the part of a facility shown next to an audit entry.
type AuditFacility struct {
	ID       uuid.UUID `json:"id"`
	Name     string    `json:"name"`
	Code     string    `json:"code"`
	Level    string    `json:"level"`
	District string    `json:"district"`
}

// Actors looks up users by ID, including removed ones: the log outlives accounts.
func (r *AuditRepository) Actors(ids []uuid.UUID) (map[uuid.UUID]AuditActor, error) {
	out := map[uuid.UUID]AuditActor{}
	if len(ids) == 0 {
		return out, nil
	}
	var users []models.User
	if err := r.db.Unscoped().Select("id, full_name, email, role, is_active, deleted_at").
		Where("id IN ?", ids).Find(&users).Error; err != nil {
		return nil, err
	}
	for _, u := range users {
		out[u.ID] = AuditActor{ID: u.ID, FullName: u.FullName, Email: u.Email, Role: u.Role,
			IsActive: u.IsActive, Removed: u.DeletedAt.Valid}
	}
	return out, nil
}

// Facilities looks up facilities by ID, including removed ones.
func (r *AuditRepository) Facilities(ids []uuid.UUID) (map[uuid.UUID]AuditFacility, error) {
	out := map[uuid.UUID]AuditFacility{}
	if len(ids) == 0 {
		return out, nil
	}
	var rows []models.Facility
	if err := r.db.Unscoped().Select("id, name, code, level, district").
		Where("id IN ?", ids).Find(&rows).Error; err != nil {
		return nil, err
	}
	for _, f := range rows {
		out[f.ID] = AuditFacility{ID: f.ID, Name: f.Name, Code: f.Code, Level: f.Level, District: f.District}
	}
	return out, nil
}

// EntityExists reports whether the record an entry points at can still be opened.
func (r *AuditRepository) EntityExists(entity, entityID string) bool {
	id, err := uuid.Parse(entityID)
	if err != nil {
		return false
	}
	var model interface{}
	switch entity {
	case "fp_registration":
		model = &models.FPRegistration{}
	case "user":
		model = &models.User{}
	case "facility":
		model = &models.Facility{}
	default:
		return false
	}
	var n int64
	r.db.Model(model).Where("id = ?", id).Count(&n)
	return n > 0
}
