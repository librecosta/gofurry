import { useEffect, useState } from 'react'
import { Dialog } from '../../../ui/floating/Dialog'
import { Button } from '../../../ui/actions/Actions'
import { DataList, DataRow } from '../../../ui/display/DataRow'
import { SearchField } from '../../../ui/fields/SearchField'
import { readOriginal, readTags, shootingTime } from '../uploads/photography'
import type { Locale } from '../../../i18n/preferences'
import type { Picture } from './images'

const fields = [
  ['Model', '设备', 'Camera'],
  ['LensModel', '镜头', 'Lens'],
  ['FNumber', '光圈', 'Aperture'],
  ['ExposureTime', '曝光时间 (s)', 'Exposure (s)'],
  ['ISO', 'ISO', 'ISO'],
  ['FocalLength', '焦距 (mm)', 'Focal length (mm)'],
  ['ColorSpace', '色彩空间', 'Color space'],
]
export function Photography({ image, tag, locale }: { image: Picture; tag: string; locale: Locale }) {
  const zh = locale === 'zh'
  const [show, expand] = useState(false),
    [open, dialog] = useState(false),
    [query, search] = useState('')
  const [tags, set] = useState<Record<string, unknown>>(),
    [error, fail] = useState(false)
  const [copied, copy] = useState<boolean>()
  const read = open && image.bytes > 1048576 ? 'full' : open || show ? 'head' : undefined
  useEffect(() => {
    if (!read) {
      set(undefined)
      return
    }
    const op = new AbortController()
    set(undefined)
    fail(false)
    void readOriginal(image, tag, op.signal, read === 'head')
      .then(file => readTags(file, true))
      .then(data => {
        if (!op.signal.aborted) set(data)
      })
      .catch(() => {
        if (!op.signal.aborted) fail(true)
      })
    return () => op.abort()
  }, [read, image.content_id, tag])
  async function copyValue(value: string) {
    try {
      await navigator.clipboard.writeText(value)
      copy(true)
    } catch {
      copy(false)
    }
  }
  const coords =
    tags && Number.isFinite(tags.latitude) && Number.isFinite(tags.longitude)
      ? [tags.latitude, tags.longitude].join(', ')
      : ''
  const place = tags?.Location ?? tags?.City ?? tags?.SubLocation
  const when = tags && shootingTime(tags)
  const title = zh ? '查看全部元数据' : 'View all metadata'
  const rows = Object.entries(tags ?? {})
    .filter(([, v]) => v != null && !ArrayBuffer.isView(v))
    .map(([k, v]) => [k, typeof v === 'object' ? JSON.stringify(v) : String(v)])
  const status = error
    ? zh
      ? '无法读取元数据'
      : 'Could not read metadata'
    : !tags
      ? '…'
      : !rows.length
        ? zh
          ? '未读取到可显示的字段'
          : 'No readable fields'
        : null
  return (
    <>
      <details onToggle={e => expand(e.currentTarget.open)}>
        <summary>{zh ? '拍摄信息' : 'Photography'}</summary>
        {status && <p role="status">{status}</p>}
        {tags && (
          <DataList>
            {!image.taken_at && when?.taken_at && (
              <DataRow label={zh ? '拍摄时间' : 'Captured'}>{String(tags.DateTimeOriginal)}</DataRow>
            )}
            {fields.map(([key, cn, en]) =>
              tags[key] != null ? (
                <DataRow key={key} label={zh ? cn : en}>
                  {String(tags[key])}
                </DataRow>
              ) : null,
            )}
          </DataList>
        )}
        {(coords || place != null) && (
          <details>
            <summary>{zh ? '位置信息' : 'Location'}</summary>
            {place != null && <p>{String(place)}</p>}
            {coords && (
              <>
                <p>{coords}</p>
                <Button size="sm" variant="ghost" onClick={() => void copyValue(coords)}>
                  {copied === true
                    ? zh
                      ? '已复制'
                      : 'Copied'
                    : copied === false
                      ? zh
                        ? '复制失败'
                        : 'Copy failed'
                      : zh
                        ? '复制坐标'
                        : 'Copy coordinates'}
                </Button>
              </>
            )}
            {tags?.GPSAltitude != null && (
              <p>
                {zh ? '海拔' : 'Altitude'} {String(tags.GPSAltitude)} m
              </p>
            )}
          </details>
        )}
      </details>
      <Button
        size="sm"
        variant="ghost"
        onClick={() => {
          copy(undefined)
          search('')
          dialog(true)
        }}
      >
        {title}
      </Button>
      {open && (
        <Dialog open title={title} closeLabel={zh ? '关闭' : 'Close'} onOpenChange={dialog}>
          <SearchField
            aria-label={zh ? '搜索元数据' : 'Search metadata'}
            placeholder={zh ? '搜索元数据' : 'Search metadata'}
            value={query}
            onValueChange={search}
            clearLabel={zh ? '清除搜索' : 'Clear search'}
          />
          {status && <p role="status">{status}</p>}
          <DataList>
            {rows
              .filter(row => row.join(' ').toLowerCase().includes(query.toLowerCase()))
              .map(([k, v]) => (
                <DataRow
                  key={k}
                  label={k}
                  layout="stacked"
                  action={
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={(zh ? '复制 ' : 'Copy ') + k}
                      onClick={() => void copyValue(v)}
                    >
                      {zh ? '复制' : 'Copy'}
                    </Button>
                  }
                >
                  <span style={{ overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' }}>{v}</span>
                </DataRow>
              ))}
          </DataList>
          {copied !== undefined && (
            <span role="status">{copied ? (zh ? '已复制' : 'Copied') : zh ? '复制失败' : 'Copy failed'}</span>
          )}
        </Dialog>
      )}
    </>
  )
}
