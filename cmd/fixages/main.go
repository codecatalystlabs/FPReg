// Command fixages brings the age group on every register entry in line with the
// HMIS bands the dashboard and the monthly report use (<15, 15-19, 20-24, 25-49, 50+).
//
//	go run ./cmd/fixages            # repair the database named in .env
//	go run ./cmd/fixages -dry-run   # show what would change, write nothing
//
// It is idempotent: run it again whenever entries are imported or edited in bulk.
package main

import (
	"flag"
	"fmt"
	"log"

	"fpreg/internal/config"
	"fpreg/internal/database"
)

func main() {
	dryRun := flag.Bool("dry-run", false, "report what would change without writing")
	flag.Parse()

	cfg := config.Load()
	cfg.AppEnv = "" // keep GORM quiet: only warnings and errors
	db := database.Connect(cfg)

	res, err := database.RepairRegistrationAgeGroups(db, *dryRun)
	if err != nil {
		log.Fatalf("age repair failed (nothing was changed): %v", err)
	}

	if *dryRun {
		fmt.Println("DRY RUN - nothing was written. Result if applied:")
	} else {
		fmt.Println("Age groups repaired:")
	}
	fmt.Print(res)
}
