package main

import (
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"os"
	"strings"
	"time"

	"github.com/librecosta/gofurry/services/api/internal/platform"
	"github.com/librecosta/gofurry/services/api/internal/storage"
)

type reader interface {
	ListRecovery(context.Context, string, string, int32) storage.Listing
	CheckRecovery(context.Context, string) storage.Observation
}

func (o options) scan(ctx context.Context, point manifest) error {
	cfg, e := platform.LoadConfig(o.config)
	if e != nil || cfg.Gallery == nil || cfg.Gallery.Environment != point.Environment || cfg.Gallery.Storage == nil {
		return errors.New("require matching private object storage")
	}
	store := storage.New(*cfg.Gallery.Storage)
	defer store.Close()
	return o.observe(ctx, point, store, output)
}

func (o options) observe(ctx context.Context, m manifest, store reader, emit func(any) error) error {
	cursor, e := base64.RawURLEncoding.DecodeString(o.after)
	if e != nil || len(cursor) > 4096 || o.pages < 1 || o.pages > 2000 || o.rate < 1 || o.rate > 50 || o.limit < 1 || o.limit > 500 ||
		(o.prefix != "gallery/" && o.prefix != "support/") {
		return errors.New("invalid prefix, continuation or request budget")
	}
	token := string(cursor)
	pages, heads := 0, 0
	defer func() { fmt.Fprintf(os.Stderr, "LIST=%d HEAD=%d\n", pages, heads) }()
	tick := time.NewTicker(time.Second / time.Duration(o.rate))
	defer tick.Stop()
	wait := func() bool {
		select {
		case <-ctx.Done():
			return false
		case <-tick.C:
			return true
		}
	}
	last := ""
	for pages < o.pages {
		if !wait() {
			return ctx.Err()
		}
		step, cancel := context.WithTimeout(ctx, 5*time.Second)
		page := store.ListRecovery(step, o.prefix, token, int32(o.limit))
		cancel()
		pages++
		if page.Status != "" {
			return errors.New("LIST incomplete; discard this invocation and retry the previous continuation")
		}
		for _, key := range page.Keys {
			if !strings.HasPrefix(key, o.prefix) || key <= last || strings.ContainsAny(key, "?#\r\n") {
				return errInvalid
			}
			last = key
			if !wait() {
				return ctx.Err()
			}
			step, cancel = context.WithTimeout(ctx, 5*time.Second)
			v := store.CheckRecovery(step, key)
			cancel()
			heads++
			// A conflicting HEAD cannot undo LIST. Keep it inconclusive.
			switch v.Status {
			case "present", "denied", "timeout", "unavailable":
			default:
				v.Status = "unknown"
			}
			if err := emit(object{Point: m.ID, Environment: m.Environment, Bucket: "private", Key: key, State: v.Status, Bytes: v.Bytes, MIME: v.MIME, SHA: v.SHA256}); err != nil {
				return err
			}
		}
		token = page.Next
		if token == "" {
			fmt.Fprintln(os.Stderr, "end of prefix")
			return ctx.Err()
		}
	}
	fmt.Fprintln(os.Stderr, "next="+base64.RawURLEncoding.EncodeToString([]byte(token)))
	return ctx.Err()
}
