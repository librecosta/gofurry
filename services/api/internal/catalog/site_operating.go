package catalog

import (
	"context"
	json "encoding/json/v2"
	"strings"
	"time"
	"uuid"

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

type SiteOperatingCorrection struct {
	ID          string            `json:"id"`
	EffectiveOn string            `json:"effective_on"`
	Notes       map[string]string `json:"notes"`
}

func siteOperatingDate(value string) (pgtype.Date, error) {
	if value == "" {
		return pgtype.Date{}, nil
	}
	parsed, err := time.Parse(time.DateOnly, value)
	if err != nil || parsed.Year() < 1 {
		return pgtype.Date{}, ErrInvalid
	}
	return pgtype.Date{Time: parsed, Valid: true}, nil
}

func correctSiteOperatingHistory(ctx context.Context, q *dbgen.Queries, site uuid.UUID, corrections []SiteOperatingCorrection) error {
	if len(corrections) > 64 {
		return ErrInvalid
	}
	for _, change := range corrections {
		id, err := uuid.Parse(change.ID)
		if err != nil {
			return ErrInvalid
		}
		date, err := siteOperatingDate(change.EffectiveOn)
		if err != nil {
			return err
		}
		notes := map[string]string{}
		for locale, note := range change.Notes {
			note = strings.TrimSpace(note)
			if locale != "en" && locale != "zh" || !validText(note, 0, 400, true) || htmlOpening.MatchString(note) {
				return ErrInvalid
			}
			if note != "" {
				notes[locale] = note
			}
		}
		snapshot, err := json.Marshal(notes)
		if err != nil {
			return err
		}
		matched, err := q.CorrectHistoricalOperatingChange(ctx, dbgen.CorrectHistoricalOperatingChangeParams{SiteID: site, EventID: id, EffectiveOn: date, Notes: snapshot})
		if err != nil {
			return err
		}
		if matched != 1 {
			return ErrInvalid
		}
	}
	return nil
}

func saveSiteOperating(ctx context.Context, q *dbgen.Queries, site dbgen.Site, in SiteManagementEdit, actor string) error {
	if !SiteOperatingStatus(in.OperatingStatus) || in.SuspendedVisitAllowed && in.OperatingStatus != SiteOperatingSuspended {
		return ErrInvalid
	}
	date, err := siteOperatingDate(in.OperatingEffectiveOn)
	if err != nil {
		return err
	}
	notes := map[string]string{}
	for _, text := range in.Localizations {
		note := strings.TrimSpace(text.OperatingNote)
		if !validText(note, 0, 400, true) || htmlOpening.MatchString(note) {
			return ErrInvalid
		}
		if note != "" {
			notes[text.Locale] = note
		}
		if err := q.SetSiteOperatingNote(ctx, dbgen.SetSiteOperatingNoteParams{SiteID: site.ID, Locale: text.Locale, OperatingNote: note}); err != nil {
			return err
		}
	}
	if err := q.UpdateSiteOperating(ctx, dbgen.UpdateSiteOperatingParams{ID: site.ID, OperatingStatus: in.OperatingStatus,
		OperatingEffectiveOn: date, SuspendedVisitAllowed: in.SuspendedVisitAllowed, Actor: actor}); err != nil {
		return err
	}
	snapshot, err := json.Marshal(notes)
	if err != nil {
		return err
	}
	if site.OperatingStatus != in.OperatingStatus {
		err = q.RecordSiteOperatingChange(ctx, dbgen.RecordSiteOperatingChangeParams{SiteID: site.ID, PreviousStatus: site.OperatingStatus,
			OperatingStatus: in.OperatingStatus, EffectiveOn: date, Actor: actor, Notes: snapshot})
	} else {
		err = q.CorrectSiteOperatingChange(ctx, dbgen.CorrectSiteOperatingChangeParams{SiteID: site.ID,
			OperatingStatus: in.OperatingStatus, EffectiveOn: date, Notes: snapshot})
	}
	if err != nil {
		return err
	}
	if site.OperatingStatus == SiteOperatingClosed && in.OperatingStatus != SiteOperatingClosed {
		_, err := q.OpenSiteAddressPeriods(ctx, site.ID)
		return err
	}
	return nil
}
