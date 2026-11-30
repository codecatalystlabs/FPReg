package service

import (
	"fmt"
	"sort"
	"time"

	"fpreg/internal/models"
	"fpreg/internal/repository"
	"fpreg/internal/utils"

	"github.com/google/uuid"
)

// Report reminders tell a district biostatistician which facilities' monthly
// reports have not been sent to DHIS2 yet. Each person sets their own schedule
// (see models.ReminderPreference); the server works out what is outstanding and
// whether today is a day to remind them, and the web and mobile apps show it.

// reminderLookbackMonths is how many months before the current reporting month
// are still checked for unsent reports, so an overdue report is not forgotten
// when the month rolls over.
const reminderLookbackMonths = 2

const reminderDateLayout = "2006-01-02"

// Report states, from the reader's point of view.
const (
	ReminderStateNoData    = "no_data"   // no facility recorded anything reportable
	ReminderStateSubmitted = "submitted" // every facility's report has been sent
	ReminderStateUpcoming  = "upcoming"  // outstanding, reminders not started yet
	ReminderStateDueSoon   = "due_soon"  // outstanding, inside the reminder window
	ReminderStateDueToday  = "due_today"
	ReminderStateOverdue   = "overdue"
)

// Facility states within one report.
const (
	ReminderFacilityPending   = "pending"   // never sent
	ReminderFacilityFailed    = "failed"    // sent, but DHIS2 has not accepted it yet
	ReminderFacilitySubmitted = "submitted" // accepted by DHIS2 at least once
)

// ReminderBlockerNoOrgUnit marks a facility that cannot be sent until an
// administrator gives it a DHIS2 org unit.
const ReminderBlockerNoOrgUnit = "no_org_unit"

type ReminderFacilityStatus struct {
	ID      uuid.UUID `json:"id"`
	Name    string    `json:"name"`
	Code    string    `json:"code"`
	Entries int       `json:"entries"`
	State   string    `json:"state"`
	Blocker string    `json:"blocker,omitempty"`
	// SubmittedAt is when DHIS2 last accepted this facility's report.
	SubmittedAt *time.Time `json:"submitted_at,omitempty"`
	// LastFailedAt is the latest send DHIS2 did not accept.
	LastFailedAt *time.Time `json:"last_failed_at,omitempty"`
}

// ReminderReport is one month's report across the person's facilities.
type ReminderReport struct {
	Period string `json:"period"` // YYYYMM
	Label  string `json:"label"`  // "October 2026"
	// DueDate and RemindersStart follow the person's own schedule (YYYY-MM-DD).
	DueDate        string `json:"due_date"`
	RemindersStart string `json:"reminders_start"`
	State          string `json:"state"`
	// DaysToDue is negative once the due date has passed.
	DaysToDue int `json:"days_to_due"`
	// FacilitiesTotal counts facilities with something to report for the month.
	FacilitiesTotal int                      `json:"facilities_total"`
	SubmittedCount  int                      `json:"submitted_count"`
	PendingCount    int                      `json:"pending_count"`
	Facilities      []ReminderFacilityStatus `json:"facilities"`
}

// ReminderState is everything a client needs to show a person's reminders.
type ReminderState struct {
	Preference models.ReminderPreference `json:"preference"`
	Today      string                    `json:"today"`
	District   string                    `json:"district"`
	// Alert says the person should be reminded now: reminders are on, something
	// is outstanding, a reminder day has come and they have not dismissed it.
	Alert bool `json:"alert"`
	// PendingCount is the number of facility reports outstanding across Reports.
	PendingCount int `json:"pending_count"`
	// NextReminderOn is the next day Alert turns on again, when it is off for now.
	NextReminderOn string `json:"next_reminder_on,omitempty"`
	// Reports holds the current reporting month first, then earlier months that
	// still have unsent reports.
	Reports []ReminderReport `json:"reports"`
}

// ReminderPreferenceInput is the body for saving a schedule. Every field is required.
type ReminderPreferenceInput struct {
	Enabled    *bool `json:"enabled"`
	DueDay     *int  `json:"due_day"`
	LeadDays   *int  `json:"lead_days"`
	RepeatDays *int  `json:"repeat_days"`
}

type ReminderService struct {
	repo     *repository.ReminderRepository
	fpReport *FPReportService
	auditSvc *AuditService
	loc      *time.Location
	now      func() time.Time
}

// NewReminderService takes the location reporting dates are read in: "today"
// for a deadline is the date in Uganda, not on the server's clock.
func NewReminderService(repo *repository.ReminderRepository, fpReport *FPReportService, auditSvc *AuditService, loc *time.Location) *ReminderService {
	if loc == nil {
		loc = time.UTC
	}
	return &ReminderService{repo: repo, fpReport: fpReport, auditSvc: auditSvc, loc: loc, now: time.Now}
}

// today is the current calendar date in the reporting location, held as midnight UTC.
func (s *ReminderService) today() time.Time {
	n := s.now().In(s.loc)
	return civilDate(n.Year(), n.Month(), n.Day())
}

func civilDate(y int, m time.Month, d int) time.Time {
	return time.Date(y, m, d, 0, 0, 0, 0, time.UTC)
}

func daysBetween(from, to time.Time) int {
	return int(to.Sub(from).Hours() / 24)
}

func (s *ReminderService) preference(userID uuid.UUID) (models.ReminderPreference, error) {
	saved, err := s.repo.FindPreference(userID)
	if err != nil {
		return models.ReminderPreference{}, err
	}
	if saved == nil {
		return models.DefaultReminderPreference(userID), nil
	}
	return *saved, nil
}

// State works out the person's reminders for the facilities in their district.
func (s *ReminderService) State(userID uuid.UUID, district string) (*ReminderState, error) {
	pref, err := s.preference(userID)
	if err != nil {
		return nil, err
	}
	return s.stateFor(pref, district)
}

func (s *ReminderService) stateFor(pref models.ReminderPreference, district string) (*ReminderState, error) {
	today := s.today()
	periods := reminderPeriods(today)

	facilities, err := s.repo.FacilitiesInDistrict(district)
	if err != nil {
		return nil, err
	}
	ids := make([]uuid.UUID, 0, len(facilities))
	orgUnits := []string{}
	seenOrg := map[string]bool{}
	for _, f := range facilities {
		ids = append(ids, f.ID)
		if f.OrgUnitUID != "" && !seenOrg[f.OrgUnitUID] {
			seenOrg[f.OrgUnitUID] = true
			orgUnits = append(orgUnits, f.OrgUnitUID)
		}
	}

	tallies := map[string]map[uuid.UUID]FPReportTally{}
	attempts := []repository.SyncAttempt{}
	if len(ids) > 0 {
		codes := make([]string, len(periods))
		for i, p := range periods {
			codes[i] = p.Format("200601")
		}
		// periods runs newest first.
		if tallies, err = s.fpReport.TallyByFacility(codes[len(codes)-1], codes[0], ids); err != nil {
			return nil, err
		}
		if attempts, err = s.repo.LatestSyncAttempts(codes, orgUnits); err != nil {
			return nil, err
		}
	}

	state := buildReminderState(pref, today, facilities, tallies, attempts)
	state.District = district
	return &state, nil
}

// SavePreference validates and stores the person's schedule, then returns their
// reminders under it.
func (s *ReminderService) SavePreference(userID uuid.UUID, district string, in ReminderPreferenceInput, ip, ua string) (*ReminderState, []utils.ErrorDetail) {
	var errs []utils.ErrorDetail
	if in.Enabled == nil {
		errs = append(errs, utils.ErrorDetail{Field: "enabled", Message: "Say whether reminders are on or off"})
	}
	if in.DueDay == nil || *in.DueDay < 1 || *in.DueDay > models.ReminderMaxDueDay {
		errs = append(errs, utils.ErrorDetail{Field: "due_day", Message: fmt.Sprintf("Choose a due day from 1 to %d", models.ReminderMaxDueDay)})
	}
	if in.LeadDays == nil || *in.LeadDays < 0 || *in.LeadDays > models.ReminderMaxLeadDays {
		errs = append(errs, utils.ErrorDetail{Field: "lead_days", Message: fmt.Sprintf("Start reminders 0 to %d days before the due date", models.ReminderMaxLeadDays)})
	}
	if in.RepeatDays == nil || !validRepeatDays(*in.RepeatDays) {
		errs = append(errs, utils.ErrorDetail{Field: "repeat_days", Message: "Choose how often to repeat: every 1, 2, 3 or 7 days"})
	}
	if len(errs) > 0 {
		return nil, errs
	}

	old, err := s.preference(userID)
	if err != nil {
		return nil, []utils.ErrorDetail{{Message: "Failed to load reminder settings"}}
	}
	updated := old
	updated.UserID = userID
	updated.Enabled = *in.Enabled
	updated.DueDay = *in.DueDay
	updated.LeadDays = *in.LeadDays
	updated.RepeatDays = *in.RepeatDays
	if err := s.repo.SavePreference(&updated); err != nil {
		return nil, []utils.ErrorDetail{{Message: "Failed to save reminder settings"}}
	}

	if s.auditSvc != nil && (old.Enabled != updated.Enabled || old.DueDay != updated.DueDay ||
		old.LeadDays != updated.LeadDays || old.RepeatDays != updated.RepeatDays) {
		detail := "Changed report reminder settings"
		if old.Enabled != updated.Enabled {
			detail = "Turned report reminders " + map[bool]string{true: "on", false: "off"}[updated.Enabled]
		}
		s.auditSvc.LogChange(&userID, nil, models.AuditUpdate, "reminder_preference", userID.String(), ip, ua, detail, old, updated)
	}

	state, err := s.stateFor(updated, district)
	if err != nil {
		return nil, []utils.ErrorDetail{{Message: "Settings saved, but reminders could not be loaded"}}
	}
	return state, nil
}

// Dismiss hides the reminder until the person's next reminder day.
func (s *ReminderService) Dismiss(userID uuid.UUID, district string) (*ReminderState, error) {
	pref, err := s.preference(userID)
	if err != nil {
		return nil, err
	}
	pref.UserID = userID
	pref.DismissedOn = s.today().Format(reminderDateLayout)
	if err := s.repo.SavePreference(&pref); err != nil {
		return nil, err
	}
	return s.stateFor(pref, district)
}

func validRepeatDays(n int) bool {
	for _, o := range models.ReminderRepeatOptions {
		if o == n {
			return true
		}
	}
	return false
}

// ---- Schedule: pure functions of dates, so they can be tested without a database ----

// reminderPeriods returns the first day of each month whose report is checked
// on the given date: the month just ended, then the lookback months before it.
func reminderPeriods(today time.Time) []time.Time {
	current := civilDate(today.Year(), today.Month(), 1).AddDate(0, -1, 0)
	out := make([]time.Time, 0, reminderLookbackMonths+1)
	for i := 0; i <= reminderLookbackMonths; i++ {
		out = append(out, current.AddDate(0, -i, 0))
	}
	return out
}

// reminderSchedule is when one month's report is due and when reminders for it start.
type reminderSchedule struct {
	Due   time.Time
	Start time.Time
}

// scheduleForPeriod places the due date in the month after the reporting month.
// Reminders start LeadDays earlier, but never before that month begins: a
// report cannot be sent while its month is still being recorded.
func scheduleForPeriod(periodStart time.Time, pref models.ReminderPreference) reminderSchedule {
	next := periodStart.AddDate(0, 1, 0)
	day := pref.DueDay
	if day < 1 {
		day = 1
	}
	if day > models.ReminderMaxDueDay {
		day = models.ReminderMaxDueDay
	}
	due := civilDate(next.Year(), next.Month(), day)
	lead := pref.LeadDays
	if lead < 0 {
		lead = 0
	}
	start := due.AddDate(0, 0, -lead)
	if start.Before(next) {
		start = next
	}
	return reminderSchedule{Due: due, Start: start}
}

func reportState(today time.Time, sched reminderSchedule, total, pending int) string {
	switch {
	case total == 0:
		return ReminderStateNoData
	case pending == 0:
		return ReminderStateSubmitted
	case today.After(sched.Due):
		return ReminderStateOverdue
	case today.Equal(sched.Due):
		return ReminderStateDueToday
	case !today.Before(sched.Start):
		return ReminderStateDueSoon
	default:
		return ReminderStateUpcoming
	}
}

// latestReminderDay returns the most recent reminder day on or before today.
// Reminder days run from windowStart every repeat days; the due date is always
// one too, so a weekly rhythm cannot step over the deadline. ok is false before
// the window opens.
func latestReminderDay(windowStart, due time.Time, repeat int, today time.Time) (day time.Time, ok bool) {
	if today.Before(windowStart) {
		return time.Time{}, false
	}
	if repeat < 1 {
		repeat = 1
	}
	steps := daysBetween(windowStart, today) / repeat
	day = windowStart.AddDate(0, 0, steps*repeat)
	if !due.Before(windowStart) && !due.After(today) && due.After(day) {
		day = due
	}
	return day, true
}

// nextReminderDay returns the first reminder day after today. A reminder still
// outstanding when the month ends is raised again on the 1st, when its report
// becomes an earlier month's overdue report.
func nextReminderDay(windowStart, due time.Time, repeat int, today time.Time) time.Time {
	if today.Before(windowStart) {
		return windowStart
	}
	if repeat < 1 {
		repeat = 1
	}
	steps := daysBetween(windowStart, today)/repeat + 1
	next := windowStart.AddDate(0, 0, steps*repeat)
	if due.After(today) && due.Before(next) {
		next = due
	}
	nextMonth := civilDate(today.Year(), today.Month(), 1).AddDate(0, 1, 0)
	if !next.Before(nextMonth) {
		next = nextMonth
	}
	return next
}

// buildReminderState turns the person's schedule, their facilities, what each
// recorded and what has been sent into the reminders to show on the given day.
func buildReminderState(
	pref models.ReminderPreference,
	today time.Time,
	facilities []repository.ReminderFacility,
	tallies map[string]map[uuid.UUID]FPReportTally,
	attempts []repository.SyncAttempt,
) ReminderState {
	type attemptKey struct {
		period, orgUnit string
		success         bool
	}
	sent := map[attemptKey]time.Time{}
	for _, a := range attempts {
		sent[attemptKey{a.Period, a.OrgUnitUID, a.Success}] = a.At
	}

	state := ReminderState{
		Preference: pref,
		Today:      today.Format(reminderDateLayout),
		Reports:    []ReminderReport{},
	}

	var current reminderSchedule
	earlierPending := false

	for i, periodStart := range reminderPeriods(today) {
		code := periodStart.Format("200601")
		sched := scheduleForPeriod(periodStart, pref)
		report := ReminderReport{
			Period:         code,
			Label:          periodStart.Format("January 2006"),
			DueDate:        sched.Due.Format(reminderDateLayout),
			RemindersStart: sched.Start.Format(reminderDateLayout),
			DaysToDue:      daysBetween(today, sched.Due),
			Facilities:     []ReminderFacilityStatus{},
		}

		for _, f := range facilities {
			tally := tallies[code][f.ID]
			if tally.Reportable == 0 {
				// Nothing this facility recorded adds to the monthly report, so there is nothing to send.
				continue
			}
			fs := ReminderFacilityStatus{ID: f.ID, Name: f.Name, Code: f.Code, Entries: tally.Entries, State: ReminderFacilityPending}
			if f.OrgUnitUID == "" {
				fs.Blocker = ReminderBlockerNoOrgUnit
			} else {
				if at, ok := sent[attemptKey{code, f.OrgUnitUID, false}]; ok {
					t := at
					fs.LastFailedAt = &t
					fs.State = ReminderFacilityFailed
				}
				if at, ok := sent[attemptKey{code, f.OrgUnitUID, true}]; ok {
					t := at
					fs.SubmittedAt = &t
					fs.State = ReminderFacilitySubmitted
				}
			}
			report.FacilitiesTotal++
			if fs.State == ReminderFacilitySubmitted {
				report.SubmittedCount++
			} else {
				report.PendingCount++
			}
			report.Facilities = append(report.Facilities, fs)
		}
		// Outstanding facilities first; within each group the repository's A–Z order holds.
		sort.SliceStable(report.Facilities, func(a, b int) bool {
			return report.Facilities[a].State != ReminderFacilitySubmitted && report.Facilities[b].State == ReminderFacilitySubmitted
		})
		report.State = reportState(today, sched, report.FacilitiesTotal, report.PendingCount)

		if i == 0 {
			current = sched
		} else if report.PendingCount == 0 {
			// Earlier months are listed only while something is still unsent.
			continue
		} else {
			earlierPending = true
		}
		state.PendingCount += report.PendingCount
		state.Reports = append(state.Reports, report)
	}

	if !pref.Enabled || state.PendingCount == 0 {
		return state
	}

	// An unsent report from an earlier month is already late: remind from the
	// 1st instead of waiting for the current month's window.
	windowStart := current.Start
	if earlierPending {
		windowStart = civilDate(today.Year(), today.Month(), 1)
	}
	latest, started := latestReminderDay(windowStart, current.Due, pref.RepeatDays, today)
	if started {
		dismissed, err := time.Parse(reminderDateLayout, pref.DismissedOn)
		state.Alert = err != nil || dismissed.Before(latest)
	}
	if !state.Alert {
		state.NextReminderOn = nextReminderDay(windowStart, current.Due, pref.RepeatDays, today).Format(reminderDateLayout)
	}
	return state
}
