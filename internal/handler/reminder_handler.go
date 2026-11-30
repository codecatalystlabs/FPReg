package handler

import (
	"net/http"

	"fpreg/internal/middleware"
	"fpreg/internal/service"
	"fpreg/internal/utils"

	"github.com/gin-gonic/gin"
)

type ReminderHandler struct {
	reminderSvc *service.ReminderService
}

func NewReminderHandler(reminderSvc *service.ReminderService) *ReminderHandler {
	return &ReminderHandler{reminderSvc: reminderSvc}
}

// Get godoc
// @Summary      Report reminders for the signed-in user
// @Description  Which monthly reports are still to be sent to DHIS2 for the user's district, and whether to remind them now under their own schedule.
// @Tags         reminders
// @Produce      json
// @Security     BearerAuth
// @Success      200  {object} utils.APIResponse
// @Router       /api/v1/reminders [get]
func (h *ReminderHandler) Get(c *gin.Context) {
	state, err := h.reminderSvc.State(middleware.GetUserID(c), middleware.GetUserDistrict(c))
	if err != nil {
		utils.RespondError(c, http.StatusInternalServerError, "Failed to load reminders")
		return
	}
	utils.RespondOK(c, state)
}

// SavePreferences godoc
// @Summary      Save the signed-in user's reminder schedule
// @Tags         reminders
// @Accept       json
// @Produce      json
// @Security     BearerAuth
// @Param        body body service.ReminderPreferenceInput true "Reminder schedule"
// @Success      200  {object} utils.APIResponse
// @Failure      422  {object} utils.APIError
// @Router       /api/v1/reminders/preferences [put]
func (h *ReminderHandler) SavePreferences(c *gin.Context) {
	var input service.ReminderPreferenceInput
	if err := c.ShouldBindJSON(&input); err != nil {
		utils.RespondError(c, http.StatusBadRequest, "Invalid request body")
		return
	}
	state, errs := h.reminderSvc.SavePreference(
		middleware.GetUserID(c), middleware.GetUserDistrict(c), input,
		utils.GetClientIP(c), c.GetHeader("User-Agent"),
	)
	if errs != nil {
		utils.RespondValidationError(c, errs)
		return
	}
	utils.RespondOK(c, state)
}

// Dismiss godoc
// @Summary      Dismiss the reminder until the next reminder day
// @Tags         reminders
// @Produce      json
// @Security     BearerAuth
// @Success      200  {object} utils.APIResponse
// @Router       /api/v1/reminders/dismiss [post]
func (h *ReminderHandler) Dismiss(c *gin.Context) {
	state, err := h.reminderSvc.Dismiss(middleware.GetUserID(c), middleware.GetUserDistrict(c))
	if err != nil {
		utils.RespondError(c, http.StatusInternalServerError, "Failed to dismiss the reminder")
		return
	}
	utils.RespondOK(c, state)
}
