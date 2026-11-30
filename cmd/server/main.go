package main

import (
	"log"
	"os"
	"time"

	"fpreg/docs"
	"fpreg/internal/config"
	"fpreg/internal/database"
	"fpreg/internal/handler"
	"fpreg/internal/middleware"
	"fpreg/internal/repository"
	"fpreg/internal/routes"
	"fpreg/internal/service"

	"github.com/gin-gonic/gin"
)

// @title HMIS MCH 007 – Integrated FP Register API
// @version 1.0
// @description Uganda MoH HMIS MCH 007 Integrated Family Planning Register
// @BasePath /
//
// @securityDefinitions.apikey BearerAuth
// @in header
// @name Authorization
func main() {
	cfg := config.Load()

	docs.SwaggerInfo.Title = "HMIS MCH 007 – Integrated FP Register API"
	docs.SwaggerInfo.Version = "1.0"
	docs.SwaggerInfo.Description = "Uganda MoH HMIS MCH 007 Integrated Family Planning Register"
	docs.SwaggerInfo.BasePath = cfg.BasePath
	docs.SwaggerInfo.Host = ""
	//docs.SwaggerInfo.Schemes = []string{"https", "http"}
	docs.SwaggerInfo.Schemes = []string{"http"}

	gin.SetMode(cfg.GinMode)

	if err := os.MkdirAll("logs", 0755); err != nil {
		log.Printf("Warning: could not create logs directory: %v", err)
	}

	db := database.Connect(cfg)
	database.Migrate(db)
	database.Seed(db, cfg.SeedAdminEmail, cfg.SeedAdminPassword, cfg.SeedAdminName)

	// Optionally seed facilities from CSV into the database (one-time or idempotent).
	if path := os.Getenv("FACILITIES_FILE"); path != "" {
		if n, err := database.LoadFacilitiesFromFile(db, path); err != nil {
			log.Printf("Failed to load facilities from %s: %v", path, err)
		} else if n > 0 {
			log.Printf("Loaded/updated %d facilities from %s", n, path)
		}
	}

	// Repositories
	userRepo := repository.NewUserRepository(db)
	facilityRepo := repository.NewFacilityRepository(db)
	optionSetRepo := repository.NewOptionSetRepository(db)
	refreshTokenRepo := repository.NewRefreshTokenRepository(db)
	clientNumberRepo := repository.NewClientNumberRepository(db)
	registrationRepo := repository.NewRegistrationRepository(db)
	auditRepo := repository.NewAuditRepository(db)
	dhisRepo := repository.NewDHIS2Repository(db)
	reminderRepo := repository.NewReminderRepository(db)

	// Services
	auditSvc := service.NewAuditService(auditRepo)
	authSvc := service.NewAuthService(userRepo, refreshTokenRepo, cfg)
	userSvc := service.NewUserService(userRepo, facilityRepo, auditSvc)
	facilitySvc := service.NewFacilityService(facilityRepo, auditSvc)
	registrationSvc := service.NewRegistrationService(registrationRepo, clientNumberRepo, facilityRepo, auditSvc)
	fpReportSvc := service.NewFPReportService(registrationRepo, facilityRepo)
	dhisSyncSvc := service.NewDHIS2SyncService(cfg, fpReportSvc, facilityRepo, dhisRepo)
	reminderSvc := service.NewReminderService(reminderRepo, fpReportSvc, auditSvc, reportingLocation(cfg.DBTimezone))

	// Handlers
	authHandler := handler.NewAuthHandler(authSvc, auditSvc, userRepo)
	userHandler := handler.NewUserHandler(userSvc, facilityRepo)
	facilityHandler := handler.NewFacilityHandler(facilitySvc)
	optionSetHandler := handler.NewOptionSetHandler(optionSetRepo)
	registrationHandler := handler.NewRegistrationHandler(registrationSvc, facilityRepo)
	auditHandler := handler.NewAuditHandler(auditSvc, facilityRepo, userSvc)
	fpReportHandler := handler.NewFPReportHandler(fpReportSvc, facilityRepo, dhisRepo, dhisSyncSvc)
	reminderHandler := handler.NewReminderHandler(reminderSvc)

	r := gin.Default()
	r.Use(middleware.CORS())

	routes.Setup(r, routes.Handlers{
		Auth:         authHandler,
		User:         userHandler,
		Facility:     facilityHandler,
		OptionSet:    optionSetHandler,
		Registration: registrationHandler,
		Audit:        auditHandler,
		FPReport:     fpReportHandler,
		Reminder:     reminderHandler,
	}, authSvc, auditSvc, cfg)

	port := cfg.AppPort
	log.Printf("Starting HMIS FP Register server on :%s", port)
	if err := r.Run(":" + port); err != nil {
		log.Fatalf("Server failed: %v", err)
	}
}

// reportingLocation is the time zone report deadlines are read in (DB_TIMEZONE).
// A host without a time zone database, or an unset name, falls back to East
// Africa Time, which Uganda keeps all year.
func reportingLocation(name string) *time.Location {
	if name != "" {
		if loc, err := time.LoadLocation(name); err == nil {
			return loc
		} else {
			log.Printf("Warning: time zone %q not available (%v); report reminders use East Africa Time (UTC+3)", name, err)
		}
	}
	return time.FixedZone("EAT", 3*60*60)
}
