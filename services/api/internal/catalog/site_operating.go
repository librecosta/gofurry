package catalog

import (
	"context"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgtype"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

const (
	SiteOperatingActive    = "active"
	SiteOperatingSuspended = "suspended"
	SiteOperatingReadOnly  = "read_only"
	SiteOperatingClosed    = "closed"
)

func SiteOperatingStatus(value string) bool {
	switch value {
	case SiteOperatingActive, SiteOperatingSuspended, SiteOperatingReadOnly, SiteOperatingClosed:
		return true
	}
	return false
}

func saveSiteOperating(ctx context.Context, q *dbgen.Queries, site dbgen.Site, in SiteManagementEdit, actor string) error {
	if !SiteOperatingStatus(in.OperatingStatus) || in.SuspendedVisitAllowed && in.OperatingStatus != SiteOperatingSuspended {
		return ErrInvalid
	}
	var date pgtype.Date
	if in.OperatingEffectiveOn != "" {
		parsed, err := time.Parse(time.DateOnly, in.OperatingEffectiveOn)
		if err != nil || parsed.Year() < 1 {
			return ErrInvalid
		}
		date = pgtype.Date{Time: parsed, Valid: true}
	}
	for _, text := range in.Localizations {
		note := strings.TrimSpace(text.OperatingNote)
		if !validText(note, 0, 400, true) || htmlOpening.MatchString(note) {
			return ErrInvalid
		}
		if err := q.SetSiteOperatingNote(ctx, dbgen.SetSiteOperatingNoteParams{SiteID: site.ID, Locale: text.Locale, OperatingNote: note}); err != nil {
			return err
		}
	}
	if err := q.UpdateSiteOperating(ctx, dbgen.UpdateSiteOperatingParams{ID: site.ID, OperatingStatus: in.OperatingStatus,
		OperatingEffectiveOn: date, SuspendedVisitAllowed: in.SuspendedVisitAllowed, Actor: actor}); err != nil {
		return err
	}
	if site.OperatingStatus == SiteOperatingClosed && in.OperatingStatus != SiteOperatingClosed {
		_, err := q.OpenSiteAddressPeriods(ctx, site.ID)
		return err
	}
	return nil
}
