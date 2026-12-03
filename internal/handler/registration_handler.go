package handler

import (
	"errors"
	"net/http"
	"strings"

	"fpreg/internal/middleware"
	"fpreg/internal/models"
	"fpreg/internal/repository"
	"fpreg/internal/service"
	"fpreg/internal/utils"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

type RegistrationHandler struct {
	regSvc       *service.RegistrationService
	facilityRepo *repository.FacilityRepository
}

func NewRegistrationHandler(regSvc *service.RegistrationService, facilityRepo *repository.FacilityRepository) *RegistrationHandler {
	return &RegistrationHandler{regSvc: regSvc, facilityRepo: facilityRepo}
}

func (h *RegistrationHandler) registrationFacilityID(c *gin.Context) (uuid.UUID, bool) {
	roleVal, _ := c.Get("user_role")
	role, _ := roleVal.(models.Role)

	if role == models.RoleDistrictBiostatistician {
		d := middleware.GetUserDistrict(c)
		if d == "" {
			return uuid.Nil, false
		}
		raw := c.Query("facility_id")
		if raw == "" {
			return uuid.Nil, false
		}
		id, err := uuid.Parse(raw)
		if err != nil {
			return uuid.Nil, false
		}
		ok, ferr := h.facilityRepo.FacilityBelongsToDistrict(id, d)
		if ferr != nil || !ok {
			return uuid.Nil, false
		}
		return id, true
	}

	if role == models.RoleSuperAdmin {
		if raw := strings.TrimSpace(c.Query("facility_id")); raw != "" {
			id, err := uuid.Parse(raw)
			if err != nil {
				return uuid.Nil, false
			}
			return id, true
		}
	}

	fid := middleware.GetScopedFacilityID(c)
	if fid == nil {
		return uuid.Nil, false
	}
	return *fid, true
}

func (h *RegistrationHandler) canAccessRegistration(c *gin.Context, reg *models.FPRegistration) bool {
	roleVal, _ := c.Get("user_role")
	role, _ := roleVal.(models.Role)
	if role == models.RoleSuperAdmin {
		return true
	}
	scoped := middleware.GetScopedFacilityID(c)
	if scoped != nil && reg.FacilityID == *scoped {
		return true
	}
	if role == models.RoleDistrictBiostatistician {
		d := middleware.GetUserDistrict(c)
		if d == "" {
			return false
		}
		ok, err := h.facilityRepo.FacilityBelongsToDistrict(reg.FacilityID, d)
		return err == nil && ok
	}
	return false
}

// CreateRegistration godoc
// @Summary      Create a new FP register entry
// @Tags         registrations
// @Accept       json
// @Produce      json
// @Security     BearerAuth
// @Param        facility_id query string false "Facility ID (required for district_biostatistician)"
// @Param        body body service.CreateRegistrationInput true "Registration data"
// @Description  Send a client_ref (a UUID made up by the client) to make the request safe to repeat:
// @Description  the same client_ref again returns the stored entry with 200 and replayed=true.
// @Success      201  {object} utils.APIResponse
// @Success      200  {object} utils.APIResponse "Repeated request: the entry already stored"
// @Failure      410  {object} utils.APIError "Repeated request for an entry deleted since"
// @Failure      422  {object} utils.APIError
// @Router       /api/v1/registrations [post]
func (h *RegistrationHandler) Create(c *gin.Context) {
	var input service.CreateRegistrationInput
	if err := c.ShouldBindJSON(&input); err != nil {
		utils.RespondError(c, http.StatusBadRequest, "Invalid request body")
		return
	}

	userID := middleware.GetUserID(c)
	facilityID, ok := h.registrationFacilityID(c)
	if !ok {
		roleVal, _ := c.Get("user_role")
		if roleVal == models.RoleDistrictBiostatistician {
			utils.RespondError(c, http.StatusBadRequest, "facility_id query parameter is required and must be a facility in your district")
		} else if roleVal == models.RoleSuperAdmin {
			utils.RespondError(c, http.StatusBadRequest, "facility_id query parameter is required to choose a reporting facility")
		} else {
			utils.RespondError(c, http.StatusBadRequest, "No facility associated with your account")
		}
		return
	}
	ip := utils.GetClientIP(c)
	ua := c.GetHeader("User-Agent")

	reg, errs, err := h.regSvc.Create(input, facilityID, userID, ip, ua)
	if errors.Is(err, service.ErrRegistrationGone) {
		utils.RespondError(c, http.StatusGone, "This entry was saved earlier and has since been deleted.")
		return
	}
	if errs != nil {
		utils.RespondValidationError(c, errs)
		return
	}
	if reg.Replayed {
		utils.RespondOK(c, reg)
		return
	}
	utils.RespondCreated(c, reg)
}

// registrationFilterFromQuery builds a filter from query params and applies the
// caller's data scope. It writes the error response and returns ok=false on failure.
func (h *RegistrationHandler) registrationFilterFromQuery(c *gin.Context) (repository.RegistrationFilter, bool) {
	f := repository.RegistrationFilter{
		VisitDate: c.Query("visit_date"),
		Search:    c.Query("search"),
		Sex:       strings.ToUpper(c.Query("sex")),
		DateFrom:  c.Query("date_from"),
		DateTo:    c.Query("date_to"),
		Sort:      c.Query("sort"),
	}
	if f.Sex != "" && f.Sex != "M" && f.Sex != "F" {
		utils.RespondError(c, http.StatusBadRequest, "sex must be M or F")
		return f, false
	}
	for _, ptr := range []*string{&f.VisitDate, &f.DateFrom, &f.DateTo} {
		if *ptr == "" {
			continue
		}
		norm, ok := utils.NormalizeDate(*ptr)
		if !ok {
			utils.RespondError(c, http.StatusBadRequest, "Dates must be valid calendar dates (YYYY-MM-DD)")
			return f, false
		}
		*ptr = norm
	}

	switch c.Query("visit_type") {
	case "new":
		f.IsNewUser = boolPtr(true)
	case "revisit":
		f.IsNewUser = boolPtr(false)
	}
	switch c.Query("visitor") {
	case "only":
		f.IsVisitor = boolPtr(true)
	case "exclude":
		f.IsVisitor = boolPtr(false)
	}
	for _, g := range csvParam(c.Query("age_group")) {
		n := models.NormalizeAgeGroup(g)
		if n == "" {
			utils.RespondError(c, http.StatusBadRequest, "age_group must be one of "+strings.Join(models.AgeGroups, ", "))
			return f, false
		}
		f.AgeGroups = append(f.AgeGroups, n)
	}
	f.Named = yesNoParam(c.Query("named"))
	f.Methods = csvParam(c.Query("method"))
	f.HTSCodes = csvParam(c.Query("hts"))
	f.Counseled = yesNoParam(c.Query("counseled"))
	f.Switching = yesNoParam(c.Query("switching"))
	f.SideEffects = yesNoParam(c.Query("side_effects"))
	f.Referred = yesNoParam(c.Query("referred"))
	if c.Query("created_by") == "me" {
		uid := middleware.GetUserID(c)
		f.CreatedBy = &uid
	}

	roleVal, _ := c.Get("user_role")
	role, _ := roleVal.(models.Role)

	if role == models.RoleDistrictBiostatistician {
		d := middleware.GetUserDistrict(c)
		if d == "" {
			utils.RespondError(c, http.StatusForbidden, "No district assigned to your account")
			return f, false
		}
		if fid := c.Query("facility_id"); fid != "" {
			id, err := uuid.Parse(fid)
			if err != nil {
				utils.RespondError(c, http.StatusBadRequest, "Invalid facility_id")
				return f, false
			}
			ok, ferr := h.facilityRepo.FacilityBelongsToDistrict(id, d)
			if ferr != nil || !ok {
				utils.RespondForbidden(c)
				return f, false
			}
			f.FacilityID = &id
		} else {
			f.District = d
		}
	} else {
		f.FacilityID = middleware.GetScopedFacilityID(c)
	}
	return f, true
}

func boolPtr(b bool) *bool { return &b }

// yesNoParam maps "yes"/"no" to a bool pointer; anything else means "don't filter".
func yesNoParam(v string) *bool {
	switch strings.ToLower(v) {
	case "yes", "true", "1":
		return boolPtr(true)
	case "no", "false", "0":
		return boolPtr(false)
	}
	return nil
}

func csvParam(v string) []string {
	if strings.TrimSpace(v) == "" {
		return nil
	}
	var out []string
	for _, p := range strings.Split(v, ",") {
		if p = strings.TrimSpace(p); p != "" {
			out = append(out, p)
		}
	}
	return out
}

// ListRegistrations godoc
// @Summary      List FP register entries
// @Tags         registrations
// @Produce      json
// @Security     BearerAuth
// @Param        page query int false "Page"
// @Param        per_page query int false "Per page (max 100)"
// @Param        visit_date query string false "Filter by visit date (YYYY-MM-DD)"
// @Param        search query string false "Search by name, NIN, client number or phone"
// @Param        sex query string false "Filter by sex (M/F)"
// @Param        date_from query string false "From date (YYYY-MM-DD)"
// @Param        date_to query string false "To date (YYYY-MM-DD)"
// @Param        visit_type query string false "new or revisit"
// @Param        visitor query string false "only or exclude"
// @Param        age_group query string false "Comma-separated age groups (any of): <15, 15-19, 20-24, 25-49, 50+"
// @Param        named query string false "yes = a client name was recorded, no = recorded without a name"
// @Param        method query string false "Comma-separated fp_method codes (any of), e.g. COC,DMPA_SC,IMP3"
// @Param        hts query string false "Comma-separated HTS codes (any of); NONE = not recorded"
// @Param        counseled query string false "yes or no"
// @Param        switching query string false "yes or no"
// @Param        side_effects query string false "yes or no"
// @Param        referred query string false "yes or no"
// @Param        created_by query string false "me = entries you recorded"
// @Param        sort query string false "visit_desc (default), visit_asc, name_asc, age_asc, age_desc (by age group), recent"
// @Param        facility_id query string false "Filter by facility (district_biostatistician: must be in your district)"
// @Success      200  {object} utils.APIResponse
// @Router       /api/v1/registrations [get]
func (h *RegistrationHandler) List(c *gin.Context) {
	page, perPage := utils.GetPagination(c)

	f, ok := h.registrationFilterFromQuery(c)
	if !ok {
		return
	}

	items, total, err := h.regSvc.List(page, perPage, f)
	if err != nil {
		utils.RespondError(c, http.StatusInternalServerError, "Failed to list registrations")
		return
	}

	utils.RespondPaginated(c, items, utils.Meta{
		Page: page, PerPage: perPage, Total: total,
		TotalPages: utils.CalcTotalPages(total, perPage),
	})
}

// SummarizeRegistrations godoc
// @Summary      Count FP register entries by client type
// @Description  Accepts the same filters as the list endpoint. visit_type is ignored so the
// @Description  new / revisit split always covers both types.
// @Tags         registrations
// @Produce      json
// @Security     BearerAuth
// @Success      200  {object} utils.APIResponse
// @Router       /api/v1/registrations/summary [get]
func (h *RegistrationHandler) Summary(c *gin.Context) {
	f, ok := h.registrationFilterFromQuery(c)
	if !ok {
		return
	}
	f.IsNewUser = nil
	sum, err := h.regSvc.Summary(f)
	if err != nil {
		utils.RespondError(c, http.StatusInternalServerError, "Failed to count registrations")
		return
	}
	utils.RespondOK(c, sum)
}

// RegistrationStats godoc
// @Summary      Dashboard breakdowns of FP register entries
// @Description  Accepts the same filters as the list endpoint (visit_type is ignored) and returns
// @Description  counts by visit date, age group and sex, method family, HTS code, counselling and facility.
// @Tags         registrations
// @Produce      json
// @Security     BearerAuth
// @Param        parts query string false "Comma-separated breakdowns: summary, by_date, by_age_sex, by_method, by_hts, counseling, by_facility (default: all)"
// @Success      200  {object} utils.APIResponse
// @Router       /api/v1/registrations/stats [get]
func (h *RegistrationHandler) Stats(c *gin.Context) {
	f, ok := h.registrationFilterFromQuery(c)
	if !ok {
		return
	}
	f.IsNewUser = nil
	stats, err := h.regSvc.Stats(f, csvParam(c.Query("parts")))
	if err != nil {
		utils.RespondError(c, http.StatusInternalServerError, "Failed to compute registration statistics")
		return
	}
	utils.RespondOK(c, stats)
}

// GetRegistration godoc
// @Summary      Get a single FP register entry
// @Tags         registrations
// @Produce      json
// @Security     BearerAuth
// @Param        id path string true "Registration ID"
// @Success      200  {object} utils.APIResponse
// @Router       /api/v1/registrations/{id} [get]
func (h *RegistrationHandler) GetByID(c *gin.Context) {
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		utils.RespondError(c, http.StatusBadRequest, "Invalid ID")
		return
	}

	reg, err := h.regSvc.GetByID(id)
	if err != nil {
		utils.RespondNotFound(c, "Registration")
		return
	}

	if !h.canAccessRegistration(c, reg) {
		utils.RespondForbidden(c)
		return
	}

	// Opening a client's record is recorded in the audit log.
	h.regSvc.LogView(reg, middleware.GetUserID(c), utils.GetClientIP(c), c.GetHeader("User-Agent"))

	utils.RespondOK(c, reg)
}

// UpdateRegistration godoc
// @Summary      Update an FP register entry
// @Tags         registrations
// @Accept       json
// @Produce      json
// @Security     BearerAuth
// @Param        id path string true "Registration ID"
// @Param        body body service.CreateRegistrationInput true "Updated data"
// @Description  Send base_version (the version the edit started from) to have the update refused
// @Description  with 409 when the entry has changed since; the 409 body's data is the entry as it is now.
// @Success      200  {object} utils.APIResponse
// @Failure      409  {object} utils.APIResponse "Changed since base_version; data holds the current entry"
// @Router       /api/v1/registrations/{id} [put]
func (h *RegistrationHandler) Update(c *gin.Context) {
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		utils.RespondError(c, http.StatusBadRequest, "Invalid ID")
		return
	}

	reg, err := h.regSvc.GetByID(id)
	if err != nil {
		utils.RespondNotFound(c, "Registration")
		return
	}
	if !h.canAccessRegistration(c, reg) {
		utils.RespondForbidden(c)
		return
	}

	var input service.CreateRegistrationInput
	if err := c.ShouldBindJSON(&input); err != nil {
		utils.RespondError(c, http.StatusBadRequest, "Invalid request body")
		return
	}

	userID := middleware.GetUserID(c)
	ip := utils.GetClientIP(c)
	ua := c.GetHeader("User-Agent")

	updated, errs, err := h.regSvc.Update(id, input, userID, ip, ua)
	var conflict *service.ConflictError
	if errors.As(err, &conflict) {
		utils.RespondConflict(c, conflict.Error(), conflict.Current)
		return
	}
	if errs != nil {
		utils.RespondValidationError(c, errs)
		return
	}
	utils.RespondOK(c, updated)
}

// DeleteRegistration godoc
// @Summary      Soft-delete an FP register entry
// @Tags         registrations
// @Produce      json
// @Security     BearerAuth
// @Param        id path string true "Registration ID"
// @Success      200  {object} utils.APIResponse
// @Router       /api/v1/registrations/{id} [delete]
func (h *RegistrationHandler) Delete(c *gin.Context) {
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		utils.RespondError(c, http.StatusBadRequest, "Invalid ID")
		return
	}

	reg, err := h.regSvc.GetByID(id)
	if err != nil {
		utils.RespondNotFound(c, "Registration")
		return
	}
	if !h.canAccessRegistration(c, reg) {
		utils.RespondForbidden(c)
		return
	}

	userID := middleware.GetUserID(c)
	ip := utils.GetClientIP(c)
	ua := c.GetHeader("User-Agent")

	if err := h.regSvc.Delete(id, userID, ip, ua); err != nil {
		utils.RespondError(c, http.StatusBadRequest, err.Error())
		return
	}
	utils.RespondMessage(c, "Registration deleted")
}
