package models

import (
	"time"

	"github.com/google/uuid"
)

// Limits and defaults for a person's report reminder schedule.
const (
	ReminderDefaultDueDay     = 15
	ReminderDefaultLeadDays   = 7
	ReminderDefaultRepeatDays = 1

	// ReminderMaxDueDay keeps the due date valid in every month, February included.
	ReminderMaxDueDay   = 28
	ReminderMaxLeadDays = ReminderMaxDueDay - 1
)

// ReminderRepeatOptions are the allowed gaps, in days, between two reminders.
var ReminderRepeatOptions = []int{1, 2, 3, 7}

// ReminderPreference is one person's own schedule for monthly report reminders.
// There is no system-wide schedule: every recipient sets theirs and may switch
// reminders off. A person without a row uses DefaultReminderPreference.
type ReminderPreference struct {
	ID     uuid.UUID `gorm:"type:uuid;primaryKey;default:gen_random_uuid()" json:"-"`
	UserID uuid.UUID `gorm:"type:uuid;not null;uniqueIndex" json:"-"`
	// No gorm default on Enabled: a default would turn a saved "false" back into "true".
	Enabled bool `gorm:"not null" json:"enabled"`
	// DueDay is the day of the month, after the reporting month, by which the report is due.
	DueDay int `gorm:"not null" json:"due_day"`
	// LeadDays is how many days before the due date reminders start.
	LeadDays int `gorm:"not null" json:"lead_days"`
	// RepeatDays is the gap between reminders once they have started.
	RepeatDays int `gorm:"not null" json:"repeat_days"`
	// DismissedOn is the local date (YYYY-MM-DD) the person last dismissed the
	// reminder. It stays hidden until the next reminder day after this date.
	DismissedOn string    `gorm:"size:10" json:"-"`
	CreatedAt   time.Time `json:"-"`
	UpdatedAt   time.Time `json:"-"`
}

func DefaultReminderPreference(userID uuid.UUID) ReminderPreference {
	return ReminderPreference{
		UserID:     userID,
		Enabled:    true,
		DueDay:     ReminderDefaultDueDay,
		LeadDays:   ReminderDefaultLeadDays,
		RepeatDays: ReminderDefaultRepeatDays,
	}
}

// ReminderRoles lists who receives report reminders: the people whose job is to
// send each facility's monthly report on to DHIS2.
var ReminderRoles = []Role{RoleDistrictBiostatistician}
