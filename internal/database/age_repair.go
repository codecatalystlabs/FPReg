package database

import (
	"errors"
	"fmt"
	"sort"

	"fpreg/internal/models"

	"gorm.io/gorm"
)

// AgeRepairResult says what RepairRegistrationAgeGroups changed (or, for a dry
// run, would change). Counts include soft-deleted rows.
type AgeRepairResult struct {
	Total      int64            // registrations in the table
	Normalized int64            // legacy spelling rewritten to its canonical group ("15–19" -> "15-19")
	FromAge    int64            // missing/unrecognised group set from the exact age
	Corrected  int64            // group contradicted the exact age; the age won
	Unresolved map[string]int64 // unrecognised group and no exact age: left untouched, by stored value
	ByGroup    map[string]int64 // final distribution of age_group
}

var errDryRun = errors.New("dry run")

// RepairRegistrationAgeGroups brings every fp_registrations.age_group in line
// with models.AgeGroups, which is what the dashboard, the submissions filters and
// the monthly report read. It is idempotent and safe to run on a live database.
//
//  1. a legacy spelling of a group is rewritten to the canonical code;
//  2. a row with no usable group but an exact age gets its group from the age;
//  3. a row whose group disagrees with its exact age takes the group of the age
//     (the age is only stored when it was captured in years).
//
// A row with neither a usable group nor an age cannot be derived; it is reported
// in Unresolved, not guessed. With dryRun nothing is written.
func RepairRegistrationAgeGroups(db *gorm.DB, dryRun bool) (*AgeRepairResult, error) {
	res := &AgeRepairResult{Unresolved: map[string]int64{}, ByGroup: map[string]int64{}}

	err := db.Transaction(func(tx *gorm.DB) error {
		if err := tx.Raw(`SELECT COUNT(*) FROM fp_registrations`).Scan(&res.Total).Error; err != nil {
			return err
		}

		// 1. Legacy spellings, one UPDATE per distinct stored value.
		var seen []struct {
			AgeGroup string
			N        int64
		}
		if err := tx.Raw(`SELECT COALESCE(age_group, '') AS age_group, COUNT(*) AS n
			FROM fp_registrations GROUP BY 1`).Scan(&seen).Error; err != nil {
			return err
		}
		for _, s := range seen {
			if s.AgeGroup == "" || models.NormalizeAgeGroup(s.AgeGroup) == s.AgeGroup {
				continue
			}
			canon := models.LegacyAgeGroup(s.AgeGroup)
			if canon == "" {
				continue
			}
			r := tx.Exec(`UPDATE fp_registrations SET age_group = ? WHERE age_group = ?`, canon, s.AgeGroup)
			if r.Error != nil {
				return r.Error
			}
			res.Normalized += r.RowsAffected
		}

		// 2. No usable group, but an exact age.
		r := tx.Exec(`UPDATE fp_registrations SET age_group = `+ageGroupFromAgeSQL+`
			WHERE age > 0 AND COALESCE(age_group, '') NOT IN ?`, models.AgeGroups)
		if r.Error != nil {
			return r.Error
		}
		res.FromAge = r.RowsAffected

		// 3. A group that contradicts the exact age.
		r = tx.Exec(`UPDATE fp_registrations SET age_group = ` + ageGroupFromAgeSQL + `
			WHERE age > 0 AND age_group <> ` + ageGroupFromAgeSQL)
		if r.Error != nil {
			return r.Error
		}
		res.Corrected = r.RowsAffected

		// What is left, for the summary.
		var after []struct {
			AgeGroup string
			N        int64
		}
		if err := tx.Raw(`SELECT COALESCE(age_group, '') AS age_group, COUNT(*) AS n
			FROM fp_registrations GROUP BY 1`).Scan(&after).Error; err != nil {
			return err
		}
		for _, a := range after {
			if models.NormalizeAgeGroup(a.AgeGroup) == a.AgeGroup && a.AgeGroup != "" {
				res.ByGroup[a.AgeGroup] = a.N
			} else {
				res.Unresolved[a.AgeGroup] = a.N
			}
		}

		if dryRun {
			return errDryRun // roll back
		}
		return nil
	})
	if err != nil && !errors.Is(err, errDryRun) {
		return nil, err
	}
	return res, nil
}

// ageGroupFromAgeSQL derives the group from the age column; keep it in step with
// models.AgeGroupForAge.
const ageGroupFromAgeSQL = `CASE WHEN age < 15 THEN '<15' WHEN age <= 19 THEN '15-19'
	WHEN age <= 24 THEN '20-24' WHEN age <= 49 THEN '25-49' ELSE '50+' END`

// String renders the result for a terminal.
func (r *AgeRepairResult) String() string {
	out := fmt.Sprintf("registrations:                    %d\n", r.Total)
	out += fmt.Sprintf("legacy spelling normalised:       %d\n", r.Normalized)
	out += fmt.Sprintf("group set from exact age:         %d\n", r.FromAge)
	out += fmt.Sprintf("group corrected to match the age: %d\n", r.Corrected)
	out += "age_group now:\n"
	for _, g := range models.AgeGroups {
		out += fmt.Sprintf("  %-6s %d\n", g, r.ByGroup[g])
	}
	if len(r.Unresolved) > 0 {
		keys := make([]string, 0, len(r.Unresolved))
		for k := range r.Unresolved {
			keys = append(keys, k)
		}
		sort.Strings(keys)
		out += "unresolved (no usable group and no exact age; fix these by editing the entries):\n"
		for _, k := range keys {
			label := k
			if label == "" {
				label = "(empty)"
			}
			out += fmt.Sprintf("  %-12s %d\n", label, r.Unresolved[k])
		}
	}
	return out
}
