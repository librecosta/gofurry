package wallpaper

import (
	"context"
	"os"
)

func (s *Service) ImportObject(ctx context.Context, file *os.File, typ string) (Asset, error) {
	return s.ImportAssetObject(ctx, file, typ, false)
}

func (s *Service) ImportAssetObject(ctx context.Context, file *os.File, typ string, preview bool) (Asset, error) {
	a, e := ValidateAsset(ctx, file, typ, preview)
	if e != nil {
		return a, e
	}
	if s.objects == nil {
		return a, ErrUnavailable
	}
	if e = s.ensure(ctx, a, file); e != nil {
		return Asset{}, e
	}
	a.URL = s.objects.URL(a.Key)
	return a, nil
}
