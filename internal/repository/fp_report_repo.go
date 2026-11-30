package repository

import (
	"time"

	"fpreg/internal/models"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

type FPReportRepository struct {
	db *gorm.DB
}

func NewFPReportRepository(db *gorm.DB) *FPReportRepository {
	return &FPReportRepository{db: db}
}

// ListForRange returns all FPRegistration rows between [from, to) optionally filtered by facility IDs.
func (r *FPReportRepository) ListForRange(from, to time.Time, facilityIDs []uuid.UUID) ([]models.FPRegistration, error) {
	var regs []models.FPRegistration

	q := r.db.Model(&models.FPRegistration{}).
		Where("visit_date >= ? AND visit_date < ?", from.Format("2006-01-02"), to.Format("2006-01-02"))

	if len(facilityIDs) > 0 {
		q = q.Where("facility_id IN ?", facilityIDs)
	}

	err := q.Find(&regs).Error
	return regs, err
}


// methodFields are the register fields that decide which FP methods a visit
// counts towards in the monthly report. They are Go field names: GORM resolves
// each to its column, so this list cannot drift from the table.
var methodFields = []string{
	"FacilityID", "VisitDate",
	"PillsCOCCycles", "PillsPOPCycles", "PillsECPPieces",
	"CondomsMaleUnits", "CondomsFemaleUnits",
	"InjectableDMPAIMDoses", "InjectableDMPASCPADoses", "InjectableDMPASCSIDoses",
	"Implant3Years", "Implant5Years",
	"IUDCopperT", "IUDHormonal3Years", "IUDHormonal5Years",
	"FAMStandardDays", "FAMLAM", "FAMTwoDay",
}

// ListMethodsForRange returns the registrations between [from, to) for the given
// facilities with only the facility, visit date and FP method columns filled.
// It is the light read behind report status checks; facilityIDs must not be empty.
func (r *FPReportRepository) ListMethodsForRange(from, to time.Time, facilityIDs []uuid.UUID) ([]models.FPRegistration, error) {
	var regs []models.FPRegistration
	if len(facilityIDs) == 0 {
		return regs, nil
	}
	err := r.db.Model(&models.FPRegistration{}).
		Select(methodFields).
		Where("visit_date >= ? AND visit_date < ?", from.Format("2006-01-02"), to.Format("2006-01-02")).
		Where("facility_id IN ?", facilityIDs).
		Find(&regs).Error
	return regs, err
}
