package repository

import (
	"errors"
	"strings"
	"time"

	"fpreg/internal/models"

	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

type ReminderRepository struct {
	db *gorm.DB
}

func NewReminderRepository(db *gorm.DB) *ReminderRepository {
	return &ReminderRepository{db: db}
}

// FindPreference returns the person's saved schedule, or nil when they have never saved one.
func (r *ReminderRepository) FindPreference(userID uuid.UUID) (*models.ReminderPreference, error) {
	var p models.ReminderPreference
	err := r.db.Where("user_id = ?", userID).First(&p).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &p, nil
}

// SavePreference inserts or replaces the person's schedule (one row per user).
func (r *ReminderRepository) SavePreference(p *models.ReminderPreference) error {
	return r.db.Clauses(clause.OnConflict{
		Columns:   []clause.Column{{Name: "user_id"}},
		DoUpdates: clause.AssignmentColumns([]string{"enabled", "due_day", "lead_days", "repeat_days", "dismissed_on", "updated_at"}),
	}).Create(p).Error
}

// ReminderFacility is a facility in a reminder's scope with the DHIS2 org unit its report is sent to.
type ReminderFacility struct {
	ID   uuid.UUID
	Name string
	Code string
	// OrgUnitUID is empty when the facility cannot be sent to DHIS2 yet.
	OrgUnitUID string
}

// FacilitiesInDistrict lists a district's facilities with the org unit DHIS2 sync
// uses for each: the active org unit mapping, else the facility's own uid.
func (r *ReminderRepository) FacilitiesInDistrict(district string) ([]ReminderFacility, error) {
	d := strings.TrimSpace(district)
	if d == "" {
		return []ReminderFacility{}, nil
	}
	var rows []ReminderFacility
	err := r.db.Raw(`
		SELECT f.id, f.name, f.code,
			COALESCE(NULLIF(TRIM(m.dhis2_org_unit_uid), ''), TRIM(COALESCE(f.uid, ''))) AS org_unit_uid
		FROM facilities f
		LEFT JOIN org_unit_mappings m ON m.local_facility_id = f.id AND m.active = TRUE
		WHERE f.deleted_at IS NULL AND LOWER(TRIM(f.district)) = LOWER(?)
		ORDER BY f.name ASC`, d).Scan(&rows).Error
	return rows, err
}

// SyncAttempt is the most recent DHIS2 send of one outcome for a period and org unit.
type SyncAttempt struct {
	Period     string
	OrgUnitUID string `gorm:"column:org_unit_uid"`
	Success    bool
	At         time.Time
}

// LatestSyncAttempts returns, per period, org unit and outcome, when the monthly
// report was last sent to DHIS2.
func (r *ReminderRepository) LatestSyncAttempts(periods, orgUnits []string) ([]SyncAttempt, error) {
	if len(periods) == 0 || len(orgUnits) == 0 {
		return []SyncAttempt{}, nil
	}
	var rows []SyncAttempt
	err := r.db.Model(&models.ReportSyncLog{}).
		Select("period, org_unit_uid, COALESCE(success, FALSE) AS success, MAX(created_at) AS at").
		Where("period IN ? AND org_unit_uid IN ?", periods, orgUnits).
		Group("period, org_unit_uid, COALESCE(success, FALSE)").
		Scan(&rows).Error
	return rows, err
}
