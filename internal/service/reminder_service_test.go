package service

import (
	"testing"
	"time"

	"fpreg/internal/models"
	"fpreg/internal/repository"

	"github.com/google/uuid"
)

func day(s string) time.Time {
	t, err := time.Parse(reminderDateLayout, s)
	if err != nil {
		panic(err)
	}
	return t
}

func pref(due, lead, repeat int) models.ReminderPreference {
	return models.ReminderPreference{Enabled: true, DueDay: due, LeadDays: lead, RepeatDays: repeat}
}

func TestReminderPeriods(t *testing.T) {
	cases := []struct {
		today string
		want  []string
	}{
		{"2026-11-30", []string{"202610", "202609", "202608"}},
		{"2026-12-01", []string{"202611", "202610", "202609"}},
		{"2027-01-15", []string{"202612", "202611", "202610"}}, // across the year end
		{"2027-03-31", []string{"202702", "202701", "202612"}}, // 31st into a short month
	}
	for _, tc := range cases {
		got := reminderPeriods(day(tc.today))
		if len(got) != len(tc.want) {
			t.Fatalf("%s: got %d periods, want %d", tc.today, len(got), len(tc.want))
		}
		for i, p := range got {
			if p.Format("200601") != tc.want[i] {
				t.Errorf("%s: period %d = %s, want %s", tc.today, i, p.Format("200601"), tc.want[i])
			}
		}
	}
}

func TestScheduleForPeriod(t *testing.T) {
	cases := []struct {
		name               string
		period             string
		pref               models.ReminderPreference
		wantDue, wantStart string
	}{
		{"due on the 15th, a week of notice", "2026-10-01", pref(15, 7, 1), "2026-11-15", "2026-11-08"},
		{"no notice starts on the due date", "2026-10-01", pref(15, 0, 1), "2026-11-15", "2026-11-15"},
		{"notice longer than the month so far starts on the 1st", "2026-10-01", pref(5, 14, 1), "2026-11-05", "2026-11-01"},
		{"December's report is due in January", "2026-12-01", pref(7, 3, 1), "2027-01-07", "2027-01-04"},
		{"January's report is due in a 28-day February", "2027-01-01", pref(28, 27, 1), "2027-02-28", "2027-02-01"},
		{"out-of-range values are clamped", "2026-10-01", pref(40, -3, 1), "2026-11-28", "2026-11-28"},
	}
	for _, tc := range cases {
		got := scheduleForPeriod(day(tc.period), tc.pref)
		if got.Due != day(tc.wantDue) || got.Start != day(tc.wantStart) {
			t.Errorf("%s: due %s start %s, want due %s start %s", tc.name,
				got.Due.Format(reminderDateLayout), got.Start.Format(reminderDateLayout), tc.wantDue, tc.wantStart)
		}
	}
}

func TestReportState(t *testing.T) {
	sched := reminderSchedule{Due: day("2026-11-15"), Start: day("2026-11-08")}
	cases := []struct {
		today          string
		total, pending int
		want           string
	}{
		{"2026-11-10", 0, 0, ReminderStateNoData},
		{"2026-11-20", 3, 0, ReminderStateSubmitted},
		{"2026-11-07", 3, 2, ReminderStateUpcoming},
		{"2026-11-08", 3, 2, ReminderStateDueSoon},
		{"2026-11-14", 3, 2, ReminderStateDueSoon},
		{"2026-11-15", 3, 2, ReminderStateDueToday},
		{"2026-11-16", 3, 1, ReminderStateOverdue},
	}
	for _, tc := range cases {
		if got := reportState(day(tc.today), sched, tc.total, tc.pending); got != tc.want {
			t.Errorf("%s total=%d pending=%d: got %s, want %s", tc.today, tc.total, tc.pending, got, tc.want)
		}
	}
}

func TestReminderDays(t *testing.T) {
	start, due := day("2026-11-05"), day("2026-11-15")
	cases := []struct {
		name       string
		repeat     int
		today      string
		wantLatest string // "" when reminders have not started
		wantNext   string
	}{
		{"before the window", 7, "2026-11-04", "", "2026-11-05"},
		{"first day", 7, "2026-11-05", "2026-11-05", "2026-11-12"},
		{"between weekly reminders", 7, "2026-11-11", "2026-11-05", "2026-11-12"},
		{"weekly rhythm would skip the due date, so the due date is a reminder day", 7, "2026-11-14", "2026-11-12", "2026-11-15"},
		{"on the due date", 7, "2026-11-15", "2026-11-15", "2026-11-19"},
		{"after the due date the rhythm carries on", 7, "2026-11-20", "2026-11-19", "2026-11-26"},
		{"daily", 1, "2026-11-20", "2026-11-20", "2026-11-21"},
		{"month end hands over to the 1st", 7, "2026-11-28", "2026-11-26", "2026-12-01"},
		{"daily on the last day", 1, "2026-11-30", "2026-11-30", "2026-12-01"},
	}
	for _, tc := range cases {
		latest, ok := latestReminderDay(start, due, tc.repeat, day(tc.today))
		if tc.wantLatest == "" {
			if ok {
				t.Errorf("%s: reminders should not have started, got %s", tc.name, latest.Format(reminderDateLayout))
			}
		} else if !ok || latest != day(tc.wantLatest) {
			t.Errorf("%s: latest = %s (started %v), want %s", tc.name, latest.Format(reminderDateLayout), ok, tc.wantLatest)
		}
		if next := nextReminderDay(start, due, tc.repeat, day(tc.today)); next != day(tc.wantNext) {
			t.Errorf("%s: next = %s, want %s", tc.name, next.Format(reminderDateLayout), tc.wantNext)
		}
	}
}

// Three facilities: A has been sent, B has not, C has no DHIS2 org unit, and D
// recorded visits with nothing reportable.
func reminderFixture() ([]repository.ReminderFacility, map[string]map[uuid.UUID]FPReportTally, []repository.SyncAttempt, map[string]uuid.UUID) {
	ids := map[string]uuid.UUID{"A": uuid.New(), "B": uuid.New(), "C": uuid.New(), "D": uuid.New()}
	facilities := []repository.ReminderFacility{
		{ID: ids["A"], Name: "A HC III", Code: "A", OrgUnitUID: "ouA"},
		{ID: ids["B"], Name: "B HC II", Code: "B", OrgUnitUID: "ouB"},
		{ID: ids["C"], Name: "C HC IV", Code: "C"},
		{ID: ids["D"], Name: "D HC II", Code: "D", OrgUnitUID: "ouD"},
	}
	tallies := map[string]map[uuid.UUID]FPReportTally{
		"202610": {
			ids["A"]: {Entries: 12, Reportable: 10},
			ids["B"]: {Entries: 5, Reportable: 5},
			ids["C"]: {Entries: 3, Reportable: 2},
			ids["D"]: {Entries: 4, Reportable: 0},
		},
	}
	attempts := []repository.SyncAttempt{
		{Period: "202610", OrgUnitUID: "ouA", Success: true, At: time.Date(2026, 11, 3, 9, 0, 0, 0, time.UTC)},
		{Period: "202610", OrgUnitUID: "ouB", Success: false, At: time.Date(2026, 11, 4, 9, 0, 0, 0, time.UTC)},
	}
	return facilities, tallies, attempts, ids
}

func TestBuildReminderStateCurrentReport(t *testing.T) {
	facilities, tallies, attempts, ids := reminderFixture()
	st := buildReminderState(pref(15, 7, 1), day("2026-11-10"), facilities, tallies, attempts)

	if len(st.Reports) != 1 {
		t.Fatalf("got %d reports, want only the current month", len(st.Reports))
	}
	r := st.Reports[0]
	if r.Period != "202610" || r.Label != "October 2026" || r.DueDate != "2026-11-15" || r.RemindersStart != "2026-11-08" {
		t.Errorf("unexpected report header: %+v", r)
	}
	if r.State != ReminderStateDueSoon || r.DaysToDue != 5 {
		t.Errorf("state = %s, days to due = %d; want due_soon, 5", r.State, r.DaysToDue)
	}
	if r.FacilitiesTotal != 3 || r.SubmittedCount != 1 || r.PendingCount != 2 {
		t.Errorf("counts total=%d submitted=%d pending=%d; want 3, 1, 2 (D has nothing to send)", r.FacilitiesTotal, r.SubmittedCount, r.PendingCount)
	}
	got := map[uuid.UUID]ReminderFacilityStatus{}
	for _, f := range r.Facilities {
		got[f.ID] = f
	}
	if f := got[ids["A"]]; f.State != ReminderFacilitySubmitted || f.SubmittedAt == nil {
		t.Errorf("A should be submitted with a time, got %+v", f)
	}
	if f := got[ids["B"]]; f.State != ReminderFacilityFailed || f.LastFailedAt == nil {
		t.Errorf("B's only send failed, got %+v", f)
	}
	if f := got[ids["C"]]; f.State != ReminderFacilityPending || f.Blocker != ReminderBlockerNoOrgUnit {
		t.Errorf("C has no org unit, got %+v", f)
	}
	if last := r.Facilities[len(r.Facilities)-1]; last.ID != ids["A"] {
		t.Errorf("submitted facilities should be listed last, got %s", last.Name)
	}
	if !st.Alert || st.PendingCount != 2 || st.NextReminderOn != "" {
		t.Errorf("alert=%v pending=%d next=%q; want an alert for 2 facilities", st.Alert, st.PendingCount, st.NextReminderOn)
	}
}

func TestBuildReminderStateAlertRules(t *testing.T) {
	facilities, tallies, attempts, _ := reminderFixture()
	with := func(edit func(*models.ReminderPreference)) models.ReminderPreference {
		p := pref(15, 7, 3)
		edit(&p)
		return p
	}
	cases := []struct {
		name      string
		pref      models.ReminderPreference
		today     string
		wantAlert bool
		wantNext  string
	}{
		{"before the window: quiet, next reminder is the first day", pref(15, 7, 3), "2026-11-05", false, "2026-11-08"},
		{"inside the window", pref(15, 7, 3), "2026-11-09", true, ""},
		{"dismissed on a reminder day stays quiet until the next one",
			with(func(p *models.ReminderPreference) { p.DismissedOn = "2026-11-08" }), "2026-11-10", false, "2026-11-11"},
		{"comes back on the next reminder day",
			with(func(p *models.ReminderPreference) { p.DismissedOn = "2026-11-08" }), "2026-11-11", true, ""},
		{"a dismissal from last month does not hide this month's reminder",
			with(func(p *models.ReminderPreference) { p.DismissedOn = "2026-10-20" }), "2026-11-08", true, ""},
		{"switched off: never alerts and promises no reminder",
			with(func(p *models.ReminderPreference) { p.Enabled = false }), "2026-11-20", false, ""},
	}
	for _, tc := range cases {
		st := buildReminderState(tc.pref, day(tc.today), facilities, tallies, attempts)
		if st.Alert != tc.wantAlert || st.NextReminderOn != tc.wantNext {
			t.Errorf("%s: alert=%v next=%q, want alert=%v next=%q", tc.name, st.Alert, st.NextReminderOn, tc.wantAlert, tc.wantNext)
		}
		if st.PendingCount != 2 {
			t.Errorf("%s: what is outstanding is reported whatever the schedule, got %d", tc.name, st.PendingCount)
		}
	}
}

func TestBuildReminderStateAllSubmitted(t *testing.T) {
	facilities, tallies, attempts, _ := reminderFixture()
	attempts = append(attempts,
		repository.SyncAttempt{Period: "202610", OrgUnitUID: "ouB", Success: true, At: time.Date(2026, 11, 9, 9, 0, 0, 0, time.UTC)})
	facilities[2].OrgUnitUID = "ouC"
	attempts = append(attempts,
		repository.SyncAttempt{Period: "202610", OrgUnitUID: "ouC", Success: true, At: time.Date(2026, 11, 9, 9, 5, 0, 0, time.UTC)})

	st := buildReminderState(pref(15, 7, 1), day("2026-11-20"), facilities, tallies, attempts)
	if st.Alert || st.PendingCount != 0 || st.NextReminderOn != "" {
		t.Errorf("nothing outstanding: alert=%v pending=%d next=%q", st.Alert, st.PendingCount, st.NextReminderOn)
	}
	if len(st.Reports) != 1 || st.Reports[0].State != ReminderStateSubmitted {
		t.Fatalf("the current month stays listed as submitted, got %+v", st.Reports)
	}
	// B failed first and succeeded later: the success wins.
	for _, f := range st.Reports[0].Facilities {
		if f.State != ReminderFacilitySubmitted {
			t.Errorf("%s should be submitted, got %s", f.Name, f.State)
		}
	}
}

func TestBuildReminderStateEarlierMonthStillUnsent(t *testing.T) {
	facilities, tallies, attempts, ids := reminderFixture()
	// September: only B recorded anything, and it was never sent.
	tallies["202609"] = map[uuid.UUID]FPReportTally{ids["B"]: {Entries: 7, Reportable: 7}}
	// August: A recorded and was sent, so August is not listed.
	tallies["202608"] = map[uuid.UUID]FPReportTally{ids["A"]: {Entries: 2, Reportable: 2}}
	attempts = append(attempts,
		repository.SyncAttempt{Period: "202608", OrgUnitUID: "ouA", Success: true, At: time.Date(2026, 9, 2, 9, 0, 0, 0, time.UTC)})

	// The 3rd is before October's reminder window (8th), but September is already late.
	st := buildReminderState(pref(15, 7, 1), day("2026-11-03"), facilities, tallies, attempts)
	if len(st.Reports) != 2 || st.Reports[0].Period != "202610" || st.Reports[1].Period != "202609" {
		t.Fatalf("want October then September, got %+v", st.Reports)
	}
	if st.Reports[0].State != ReminderStateUpcoming || st.Reports[1].State != ReminderStateOverdue {
		t.Errorf("states = %s, %s; want upcoming, overdue", st.Reports[0].State, st.Reports[1].State)
	}
	if st.Reports[1].DueDate != "2026-10-15" || st.Reports[1].DaysToDue != -19 {
		t.Errorf("September was due 15 Oct, 19 days ago; got %s, %d", st.Reports[1].DueDate, st.Reports[1].DaysToDue)
	}
	if !st.Alert || st.PendingCount != 3 {
		t.Errorf("an overdue earlier month alerts from the 1st: alert=%v pending=%d", st.Alert, st.PendingCount)
	}
}

func TestBuildReminderStateNoFacilities(t *testing.T) {
	st := buildReminderState(pref(15, 7, 1), day("2026-11-20"), nil, nil, nil)
	if st.Alert || st.PendingCount != 0 || len(st.Reports) != 1 || st.Reports[0].State != ReminderStateNoData {
		t.Errorf("an empty district has nothing to remind about, got %+v", st)
	}
	if st.Reports[0].Facilities == nil {
		t.Error("facilities should encode as an empty list, not null")
	}
}
