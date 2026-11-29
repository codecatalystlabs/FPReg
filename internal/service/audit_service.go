package service

import (
	"encoding/json"
	"fmt"
	"reflect"
	"sort"
	"strings"
	"time"

	"fpreg/internal/models"
	"fpreg/internal/repository"

	"github.com/google/uuid"
)

type AuditService struct {
	repo *repository.AuditRepository
}

func NewAuditService(repo *repository.AuditRepository) *AuditService {
	return &AuditService{repo: repo}
}

func (s *AuditService) Log(userID *uuid.UUID, facilityID *uuid.UUID, action models.AuditAction, entity, entityID, ip, ua, detail string) {
	s.LogChange(userID, facilityID, action, entity, entityID, ip, ua, detail, nil, nil)
}

func (s *AuditService) LogWithValues(userID *uuid.UUID, facilityID *uuid.UUID, action models.AuditAction, entity, entityID, ip, ua string, oldVal, newVal interface{}) {
	s.LogChange(userID, facilityID, action, entity, entityID, ip, ua, "", oldVal, newVal)
}

// LogChange records an action with a short description and, when given, the
// record's values before and after.
func (s *AuditService) LogChange(userID *uuid.UUID, facilityID *uuid.UUID, action models.AuditAction, entity, entityID, ip, ua, detail string, oldVal, newVal interface{}) {
	entry := models.AuditLog{
		UserID:     userID,
		FacilityID: facilityID,
		Action:     action,
		Entity:     entity,
		EntityID:   entityID,
		IPAddress:  ip,
		UserAgent:  truncateRunes(ua, 500),
		Detail:     truncateRunes(detail, 500),
		CreatedAt:  time.Now(),
	}
	if oldVal != nil {
		b, _ := json.Marshal(oldVal)
		entry.OldValues = string(b)
	}
	if newVal != nil {
		b, _ := json.Marshal(newVal)
		entry.NewValues = string(b)
	}
	_ = s.repo.Create(&entry)
}

func truncateRunes(s string, max int) string {
	r := []rune(s)
	if len(r) <= max {
		return s
	}
	return string(r[:max])
}

// AuditChange is one field that differs between the before and after values.
type AuditChange struct {
	Field string      `json:"field"`
	Old   interface{} `json:"old"`
	New   interface{} `json:"new"`
}

// AuditEntry is an audit log row with the people and places it refers to resolved.
type AuditEntry struct {
	ID        uuid.UUID                 `json:"id"`
	CreatedAt time.Time                 `json:"created_at"`
	Action    models.AuditAction        `json:"action"`
	Entity    string                    `json:"entity"`
	EntityID  string                    `json:"entity_id,omitempty"`
	Detail    string                    `json:"detail,omitempty"`
	IPAddress string                    `json:"ip_address"`
	UserAgent string                    `json:"user_agent"`
	User      *repository.AuditActor    `json:"user"`
	Facility  *repository.AuditFacility `json:"facility"`
	// ChangedFields names what an update changed; HasValues says the entry kept
	// the record's values (created, updated or deleted records).
	ChangedFields []string `json:"changed_fields"`
	HasValues     bool     `json:"has_values"`
}

// AuditEntryDetail adds the recorded values to an entry.
type AuditEntryDetail struct {
	AuditEntry
	// Changes lists each field an update changed, with its old and new value.
	Changes []AuditChange `json:"changes"`
	// Values is the record as created, or as it was when deleted.
	Values map[string]interface{} `json:"values,omitempty"`
	// EntityExists says whether the record can still be opened.
	EntityExists bool `json:"entity_exists"`
}

// auditNoiseFields never count as a change: identifiers, timestamps and the
// related records embedded in the stored JSON.
var auditNoiseFields = map[string]bool{
	"id": true, "created_at": true, "updated_at": true, "deleted_at": true,
	"facility": true, "creator": true, "created_by": true, "facility_id": true,
}

func parseAuditValues(raw string) map[string]interface{} {
	if strings.TrimSpace(raw) == "" {
		return nil
	}
	var m map[string]interface{}
	if err := json.Unmarshal([]byte(raw), &m); err != nil {
		return nil
	}
	return m
}

// auditValue normalises a stored value for comparison. Fields tagged omitempty
// vanish from the JSON when empty, so a missing key and "" mean the same.
func auditValue(m map[string]interface{}, key string) interface{} {
	v, ok := m[key]
	if !ok || v == nil {
		return nil
	}
	if s, isString := v.(string); isString && strings.TrimSpace(s) == "" {
		return nil
	}
	return v
}

func diffAuditValues(oldVals, newVals map[string]interface{}) []AuditChange {
	if oldVals == nil || newVals == nil {
		return nil
	}
	keys := map[string]bool{}
	for k := range oldVals {
		keys[k] = true
	}
	for k := range newVals {
		keys[k] = true
	}
	out := []AuditChange{}
	for k := range keys {
		if auditNoiseFields[k] {
			continue
		}
		a, b := auditValue(oldVals, k), auditValue(newVals, k)
		if isNested(a) || isNested(b) || reflect.DeepEqual(a, b) {
			continue
		}
		out = append(out, AuditChange{Field: k, Old: a, New: b})
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Field < out[j].Field })
	return out
}

func isNested(v interface{}) bool {
	switch v.(type) {
	case map[string]interface{}, []interface{}:
		return true
	}
	return false
}

// cleanAuditValues drops noise and empty fields so a created or deleted record
// lists only what was actually recorded.
func cleanAuditValues(m map[string]interface{}) map[string]interface{} {
	out := map[string]interface{}{}
	for k := range m {
		if auditNoiseFields[k] {
			continue
		}
		v := auditValue(m, k)
		if v == nil || isNested(v) {
			continue
		}
		if b, isBool := v.(bool); isBool && !b {
			continue
		}
		if n, isNum := v.(float64); isNum && n == 0 {
			continue
		}
		out[k] = v
	}
	return out
}

// registrationLabelFromValues rebuilds the entry label for register rows logged
// before labels were stored.
func registrationLabelFromValues(m map[string]interface{}) string {
	if m == nil {
		return ""
	}
	who := "Visitor"
	if cn, _ := m["client_number"].(string); cn != "" {
		who = "Client " + cn
	}
	visit, _ := m["visit_date"].(string)
	if visit == "" {
		return who
	}
	label := who + " · visit " + visit
	if sn, ok := m["serial_number"].(float64); ok && sn > 0 {
		label += fmt.Sprintf(" · S/N %d", int(sn))
	}
	return label
}

func (s *AuditService) resolve(logs []models.AuditLog) ([]AuditEntry, error) {
	userIDs := []uuid.UUID{}
	facilityIDs := []uuid.UUID{}
	seenU, seenF := map[uuid.UUID]bool{}, map[uuid.UUID]bool{}
	for _, l := range logs {
		if l.UserID != nil && !seenU[*l.UserID] {
			seenU[*l.UserID] = true
			userIDs = append(userIDs, *l.UserID)
		}
		if l.FacilityID != nil && !seenF[*l.FacilityID] {
			seenF[*l.FacilityID] = true
			facilityIDs = append(facilityIDs, *l.FacilityID)
		}
	}
	actors, err := s.repo.Actors(userIDs)
	if err != nil {
		return nil, err
	}
	facilities, err := s.repo.Facilities(facilityIDs)
	if err != nil {
		return nil, err
	}

	out := make([]AuditEntry, len(logs))
	for i, l := range logs {
		e := AuditEntry{
			ID: l.ID, CreatedAt: l.CreatedAt, Action: l.Action, Entity: l.Entity, EntityID: l.EntityID,
			Detail: l.Detail, IPAddress: l.IPAddress, UserAgent: l.UserAgent,
			ChangedFields: []string{},
			HasValues:     l.OldValues != "" || l.NewValues != "",
		}
		if l.UserID != nil {
			if a, ok := actors[*l.UserID]; ok {
				e.User = &a
			}
		}
		if l.FacilityID != nil {
			if f, ok := facilities[*l.FacilityID]; ok {
				e.Facility = &f
			}
		}
		if e.HasValues {
			oldVals, newVals := parseAuditValues(l.OldValues), parseAuditValues(l.NewValues)
			for _, c := range diffAuditValues(oldVals, newVals) {
				e.ChangedFields = append(e.ChangedFields, c.Field)
			}
			if e.Detail == "" && l.Entity == "fp_registration" {
				if newVals != nil {
					e.Detail = registrationLabelFromValues(newVals)
				} else {
					e.Detail = registrationLabelFromValues(oldVals)
				}
			}
		}
		out[i] = e
	}
	return out, nil
}

func (s *AuditService) List(page, perPage int, f repository.AuditFilter) ([]AuditEntry, int64, error) {
	logs, total, err := s.repo.List(page, perPage, f)
	if err != nil {
		return nil, 0, err
	}
	entries, err := s.resolve(logs)
	return entries, total, err
}

// Get returns one entry with its values, if it is inside scope.
func (s *AuditService) Get(id uuid.UUID, scope repository.AuditFilter) (*AuditEntryDetail, error) {
	l, err := s.repo.FindByID(id, scope)
	if err != nil {
		return nil, err
	}
	entries, err := s.resolve([]models.AuditLog{*l})
	if err != nil {
		return nil, err
	}
	d := AuditEntryDetail{AuditEntry: entries[0], Changes: []AuditChange{}}
	oldVals, newVals := parseAuditValues(l.OldValues), parseAuditValues(l.NewValues)
	switch {
	case oldVals != nil && newVals != nil:
		d.Changes = diffAuditValues(oldVals, newVals)
	case newVals != nil:
		d.Values = cleanAuditValues(newVals)
	case oldVals != nil:
		d.Values = cleanAuditValues(oldVals)
	}
	d.EntityExists = l.Action != models.AuditDelete && s.repo.EntityExists(l.Entity, l.EntityID)
	return &d, nil
}

// AuditSummary counts a filtered result set by action.
type AuditSummary struct {
	Total    int64                         `json:"total"`
	ByAction []repository.AuditActionCount `json:"by_action"`
}

func (s *AuditService) Summary(f repository.AuditFilter) (AuditSummary, error) {
	rows, err := s.repo.CountByAction(f)
	if err != nil {
		return AuditSummary{}, err
	}
	sum := AuditSummary{ByAction: rows}
	for _, r := range rows {
		sum.Total += r.Total
	}
	return sum, nil
}
