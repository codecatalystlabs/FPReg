package handler

import (
	"errors"
	"net/http"
	"strings"
	"time"

	"fpreg/internal/middleware"
	"fpreg/internal/models"
	"fpreg/internal/repository"
	"fpreg/internal/service"
	"fpreg/internal/utils"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

type AuditHandler struct {
	auditSvc     *service.AuditService
	facilityRepo *repository.FacilityRepository
	userSvc      *service.UserService
}

func NewAuditHandler(auditSvc *service.AuditService, facilityRepo *repository.FacilityRepository, userSvc *service.UserService) *AuditHandler {
	return &AuditHandler{auditSvc: auditSvc, facilityRepo: facilityRepo, userSvc: userSvc}
}

// auditScope returns the part of the log the caller may see: everything for a
// superadmin, their district for a district biostatistician, their own facility
// for everyone else. It writes the error response and returns ok=false on failure.
func (h *AuditHandler) auditScope(c *gin.Context) (repository.AuditFilter, bool) {
	var f repository.AuditFilter
	roleVal, _ := c.Get("user_role")
	role, _ := roleVal.(models.Role)
	switch role {
	case models.RoleSuperAdmin:
	case models.RoleDistrictBiostatistician:
		d := middleware.GetUserDistrict(c)
		if d == "" {
			utils.RespondError(c, http.StatusForbidden, "No district assigned to your account")
			return f, false
		}
		f.DistrictScope = d
	default:
		fid := middleware.GetFacilityID(c)
		if fid == nil {
			utils.RespondForbidden(c)
			return f, false
		}
		f.FacilityScope = fid
	}
	return f, true
}

// auditFilterFromQuery adds the query-string filters to the caller's scope.
func (h *AuditHandler) auditFilterFromQuery(c *gin.Context) (repository.AuditFilter, bool) {
	f, ok := h.auditScope(c)
	if !ok {
		return f, false
	}
	f.Search = c.Query("search")
	f.DateFrom = c.Query("date_from")
	f.DateTo = c.Query("date_to")
	f.Sort = c.Query("sort")
	for _, d := range []string{f.DateFrom, f.DateTo} {
		if d == "" {
			continue
		}
		if _, err := time.Parse("2006-01-02", d); err != nil {
			utils.RespondError(c, http.StatusBadRequest, "Dates must be YYYY-MM-DD")
			return f, false
		}
	}
	for _, a := range csvParam(c.Query("action")) {
		f.Actions = append(f.Actions, strings.ToUpper(a))
	}
	for _, e := range csvParam(c.Query("entity")) {
		f.Entities = append(f.Entities, strings.ToLower(e))
	}

	if uid := c.Query("user_id"); uid != "" {
		id, err := uuid.Parse(uid)
		if err != nil {
			utils.RespondError(c, http.StatusBadRequest, "Invalid user_id")
			return f, false
		}
		if f.DistrictScope != "" && !h.userSvc.CanActorAccessUser(middleware.GetUserID(c), id) {
			utils.RespondForbidden(c)
			return f, false
		}
		f.UserID = &id
	}
	if fid := c.Query("facility_id"); fid != "" {
		id, err := uuid.Parse(fid)
		if err != nil {
			utils.RespondError(c, http.StatusBadRequest, "Invalid facility_id")
			return f, false
		}
		if f.DistrictScope != "" {
			inDistrict, ferr := h.facilityRepo.FacilityBelongsToDistrict(id, f.DistrictScope)
			if ferr != nil || !inDistrict {
				utils.RespondForbidden(c)
				return f, false
			}
		}
		f.FacilityID = &id
	}
	return f, true
}

// ListAuditLogs godoc
// @Summary      List audit logs (admin only)
// @Description  Each entry carries the acting user and facility. A superadmin sees everything, a district
// @Description  biostatistician their district, a facility admin their own facility.
// @Tags         audit
// @Produce      json
// @Security     BearerAuth
// @Param        page query int false "Page"
// @Param        per_page query int false "Per page"
// @Param        search query string false "Search detail, record ID, IP address, user name or email"
// @Param        action query string false "Comma-separated actions (any of), e.g. LOGIN,UPDATE"
// @Param        entity query string false "Comma-separated record types (any of): fp_registration, user, facility, auth"
// @Param        user_id query string false "Filter by acting user"
// @Param        facility_id query string false "Filter by facility"
// @Param        date_from query string false "From date (YYYY-MM-DD)"
// @Param        date_to query string false "To date (YYYY-MM-DD)"
// @Param        sort query string false "newest (default) or oldest"
// @Success      200  {object} utils.APIResponse
// @Router       /api/v1/audit-logs [get]
func (h *AuditHandler) List(c *gin.Context) {
	page, perPage := utils.GetPagination(c)
	f, ok := h.auditFilterFromQuery(c)
	if !ok {
		return
	}

	logs, total, err := h.auditSvc.List(page, perPage, f)
	if err != nil {
		utils.RespondError(c, http.StatusInternalServerError, "Failed to list audit logs")
		return
	}

	utils.RespondPaginated(c, logs, utils.Meta{
		Page: page, PerPage: perPage, Total: total,
		TotalPages: utils.CalcTotalPages(total, perPage),
	})
}

// SummarizeAuditLogs godoc
// @Summary      Count audit logs by action
// @Description  Accepts the same filters as the list endpoint. The action filter is ignored so
// @Description  the counts always cover every action.
// @Tags         audit
// @Produce      json
// @Security     BearerAuth
// @Success      200  {object} utils.APIResponse
// @Router       /api/v1/audit-logs/summary [get]
func (h *AuditHandler) Summary(c *gin.Context) {
	f, ok := h.auditFilterFromQuery(c)
	if !ok {
		return
	}
	f.Actions = nil
	sum, err := h.auditSvc.Summary(f)
	if err != nil {
		utils.RespondError(c, http.StatusInternalServerError, "Failed to count audit logs")
		return
	}
	utils.RespondOK(c, sum)
}

// GetAuditLog godoc
// @Summary      Get one audit log entry with its recorded values
// @Description  Updates list each changed field with its old and new value; created and deleted
// @Description  records list the values that were stored.
// @Tags         audit
// @Produce      json
// @Security     BearerAuth
// @Param        id path string true "Audit log ID"
// @Success      200  {object} utils.APIResponse
// @Router       /api/v1/audit-logs/{id} [get]
func (h *AuditHandler) GetByID(c *gin.Context) {
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		utils.RespondError(c, http.StatusBadRequest, "Invalid ID")
		return
	}
	scope, ok := h.auditScope(c)
	if !ok {
		return
	}
	entry, err := h.auditSvc.Get(id, scope)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			utils.RespondNotFound(c, "Audit log entry")
			return
		}
		utils.RespondError(c, http.StatusInternalServerError, "Failed to load audit log entry")
		return
	}
	utils.RespondOK(c, entry)
}
