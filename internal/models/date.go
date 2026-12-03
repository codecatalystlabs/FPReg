package models

import (
	"database/sql/driver"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"fpreg/internal/utils"
)

// Date is a calendar date stored as PostgreSQL DATE and serialized in JSON as
// "YYYY-MM-DD". Unmarshaling accepts "YYYY-MM-DD" as well as ISO-8601 timestamps
// (e.g. "2026-12-03T00:00:00Z"), normalizing them to the calendar date.
type Date string

func (d Date) String() string { return string(d) }

// Value implements driver.Valuer so GORM/pgx writes a clean YYYY-MM-DD date.
func (d Date) Value() (driver.Value, error) {
	s := strings.TrimSpace(string(d))
	if s == "" {
		return nil, nil
	}
	norm, ok := utils.NormalizeDate(s)
	if !ok {
		return nil, fmt.Errorf("invalid date %q", s)
	}
	return norm, nil
}

// Scan implements sql.Scanner so PostgreSQL DATE values (returned as time.Time
// by pgx) and legacy VARCHAR values both scan cleanly to "YYYY-MM-DD".
func (d *Date) Scan(src interface{}) error {
	if src == nil {
		*d = ""
		return nil
	}
	switch v := src.(type) {
	case time.Time:
		*d = Date(v.Format("2006-01-02"))
		return nil
	case []byte:
		return d.parseInto(string(v))
	case string:
		return d.parseInto(v)
	default:
		return fmt.Errorf("cannot scan %T into models.Date", src)
	}
}

func (d *Date) parseInto(s string) error {
	s = strings.TrimSpace(s)
	if s == "" {
		*d = ""
		return nil
	}
	if norm, ok := utils.NormalizeDate(s); ok {
		*d = Date(norm)
		return nil
	}
	// Preserve any legacy unparseable string rather than crashing reads.
	*d = Date(s)
	return nil
}

// MarshalJSON always emits "YYYY-MM-DD".
func (d Date) MarshalJSON() ([]byte, error) {
	return json.Marshal(string(d))
}

// UnmarshalJSON accepts "YYYY-MM-DD" or ISO-8601 timestamps and normalizes to "YYYY-MM-DD".
func (d *Date) UnmarshalJSON(b []byte) error {
	var s string
	if err := json.Unmarshal(b, &s); err != nil {
		return err
	}
	s = strings.TrimSpace(s)
	if s == "" {
		*d = ""
		return nil
	}
	if norm, ok := utils.NormalizeDate(s); ok {
		*d = Date(norm)
		return nil
	}
	*d = Date(s)
	return nil
}
