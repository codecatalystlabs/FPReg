package database

import (
	"log"

	"fpreg/internal/models"
	"fpreg/internal/repository"
	"fpreg/internal/service"

	"gorm.io/gorm"
)

func Migrate(db *gorm.DB) {
	db.Exec(`CREATE EXTENSION IF NOT EXISTS "pgcrypto"`)

	migrateVisitDateToDate(db)

	err := db.AutoMigrate(
		&models.Facility{},
		&models.User{},
		&models.RefreshToken{},
		&models.OptionSet{},
		&models.ClientNumberSeq{},
		&models.FPRegistration{},
		&models.AuditLog{},
		&models.DHIS2MappingItem{},
		&models.DHIS2SyncSetting{},
		&models.OrgUnitMapping{},
		&models.ReportSyncLog{},
		&models.ReportCellSyncStatus{},
		&models.AggregationExclusionLog{},
		&models.ReminderPreference{},
	)
	if err != nil {
		log.Fatalf("Migration failed: %v", err)
	}

	createIndexes(db)

	renameFPAgeBand15to19(db)
	backfillRegistrationAgeGroups(db)

	dhisRepo := repository.NewDHIS2Repository(db)
	if n, err := dhisRepo.SyncOrgUnitMappingsFromFacilities(); err != nil {
		log.Printf("Warning: org_unit_mappings sync from facilities: %v", err)
	} else if n > 0 {
		log.Printf("org_unit_mappings: upserted %d row(s) from facilities (uid non-empty)", n)
	}

	if n, err := dhisRepo.SeedFPIndicatorMappingStubs(service.StubDHIS2MappingItems()); err != nil {
		log.Printf("Warning: dhis2_mapping_item stubs: %v", err)
	} else if n > 0 {
		log.Printf("dhis2_mapping_item: inserted %d stub row(s) — set DHIS2 data element + category option combo UIDs to enable sync", n)
	}

	if items, err := service.OfficialDHIS2MappingItemsFromEmbeddedCSV(); err != nil {
		log.Printf("Warning: dhis2 official CSV mapping: %v", err)
	} else {
		ok := 0
		for i := range items {
			if err := dhisRepo.UpsertMappingItem(&items[i]); err != nil {
				log.Printf("Warning: dhis2_mapping_item upsert %q: %v", items[i].LocalIndicatorKey, err)
			} else {
				ok++
			}
		}
		if ok > 0 {
			log.Printf("dhis2_mapping_item: upserted %d row(s) from embedded dhis2_mapping_official.csv", ok)
		}
	}

	log.Println("Database migration completed")
}

// renameFPAgeBand15to19 normalises the 15–19 age band key from legacy "16_19" to "15_19"
// (tallies always included 15-year-olds; the old name and UI label mis‑matched DHIS2 "15-19Yrs").
func renameFPAgeBand15to19(db *gorm.DB) {
	r := db.Exec(`
		UPDATE dhis2_mapping_items SET
			local_indicator_key = REPLACE(local_indicator_key, '_16_19', '_15_19'),
			age_group = CASE WHEN TRIM(BOTH FROM age_group) = '16_19' THEN '15_19' ELSE age_group END
		WHERE position('_16_19' in local_indicator_key) > 0 OR TRIM(BOTH FROM age_group) = '16_19'`)
	if r.Error != nil {
		log.Printf("Warning: dhis2_mapping_items age band rename: %v", r.Error)
	} else if r.RowsAffected > 0 {
		log.Printf("dhis2_mapping_item: normalised age band 16_19 -> 15_19 on %d row(s)", r.RowsAffected)
	}
	r2 := db.Exec(`
		UPDATE report_cell_sync_status SET
			local_indicator_key = REPLACE(local_indicator_key, '_16_19', '_15_19')
		WHERE position('_16_19' in local_indicator_key) > 0`)
	if r2.Error != nil {
		log.Printf("Warning: report_cell_sync_status age band rename: %v", r2.Error)
	} else if r2.RowsAffected > 0 {
		log.Printf("report_cell_sync_status: normalised local_indicator_key 16_19 -> 15_19 on %d row(s)", r2.RowsAffected)
	}
}

// backfillRegistrationAgeGroups fills age_group on registrations captured with an
// exact age, before the entry form switched to age groups. Soft-deleted rows are
// included so every row carries a group.
func backfillRegistrationAgeGroups(db *gorm.DB) {
	r := db.Exec(`
		UPDATE fp_registrations SET age_group = CASE
			WHEN age < 15 THEN '<15' WHEN age <= 19 THEN '15-19' WHEN age <= 24 THEN '20-24'
			WHEN age <= 49 THEN '25-49' ELSE '50+' END
		WHERE COALESCE(age_group, '') = ''`)
	if r.Error != nil {
		log.Printf("Warning: fp_registrations age_group backfill: %v", r.Error)
	} else if r.RowsAffected > 0 {
		log.Printf("fp_registrations: set age_group from age on %d row(s)", r.RowsAffected)
	}
}

// migrateVisitDateToDate converts legacy VARCHAR(10) fp_registrations.visit_date
// to PostgreSQL DATE before AutoMigrate runs (Postgres requires an explicit USING
// clause when changing varchar to date). Safe and idempotent on fresh or already
// migrated databases.
func migrateVisitDateToDate(db *gorm.DB) {
	var dataType string
	err := db.Raw(`
		SELECT data_type FROM information_schema.columns
		WHERE table_schema = current_schema()
		  AND table_name = 'fp_registrations'
		  AND column_name = 'visit_date'`).Scan(&dataType).Error
	if err != nil || dataType == "" || dataType == "date" {
		return
	}
	if r := db.Exec(`ALTER TABLE fp_registrations ALTER COLUMN visit_date TYPE DATE USING visit_date::date`); r.Error != nil {
		log.Printf("Warning: fp_registrations.visit_date -> DATE migration: %v", r.Error)
	} else {
		log.Printf("fp_registrations: converted visit_date column from %s to DATE", dataType)
	}
}

func createIndexes(db *gorm.DB) {
	db.Exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_client_number_seq_unique
		ON client_number_seqs (facility_id, seq_date)`)
	db.Exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_option_set_cat_code
		ON option_sets (category, code) WHERE deleted_at IS NULL`)
	db.Exec(`CREATE INDEX IF NOT EXISTS idx_fp_reg_visit_date
		ON fp_registrations (facility_id, visit_date)`)
	db.Exec(`CREATE INDEX IF NOT EXISTS idx_fp_reg_client_number
		ON fp_registrations (client_number) WHERE client_number IS NOT NULL`)
	db.Exec(`CREATE INDEX IF NOT EXISTS idx_audit_created
		ON audit_logs (created_at DESC)`)
	db.Exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_org_unit_mappings_local_facility
		ON org_unit_mappings (local_facility_id)`)
}
