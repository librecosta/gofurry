import { FolderIcon } from '@phosphor-icons/react/dist/csr/Folder'
import { CheckIcon } from '@phosphor-icons/react/dist/csr/Check'
import { XIcon } from '@phosphor-icons/react/dist/csr/X'
import { WarningIcon } from '@phosphor-icons/react/dist/csr/Warning'
import { InfoIcon } from '@phosphor-icons/react/dist/csr/Info'
import styles from './ColorSamples.module.scss'

export function Surfaces({ zh }: { zh: boolean }) {
  return (
    <div className={styles.sheet}>
      <h1>Neutral Graphite</h1>
      <div className={styles.columns}>
        <section>
          <h3>{zh ? '文字与操作' : 'Text & actions'}</h3>
          <div className={styles.typeList}>
            {['strong', 'primary', 'secondary', 'muted', 'disabled', 'inverse'].map((name, i) => (
              <div key={name}>
                <code>text-{name}</code>
                <span style={{ color: 'var(--text-' + name + ')' }}>
                  {
                    [
                      '私人图库 · Gallery',
                      'Natural light 自然光',
                      'Illustrations / 壁纸与插画',
                      '2026-12-26 · 2.48 MB',
                      'Unavailable 暂不可用',
                      'Workspace 工作台',
                    ][i]
                  }
                </span>
              </div>
            ))}
            <div>
              <code>link</code>
              <a href="?preview=full#inspector-panel">{zh ? '图库预览' : 'Gallery preview'}</a>
            </div>
            <div>
              <code>brand</code>
              <b>GoFurry Workspace</b>
            </div>
          </div>
          <div className={styles.actions}>
            <a href="#button">{zh ? '主操作' : 'Primary action'}</a>
            <a href="#icon-button">{zh ? '图标按钮' : 'Icon buttons'}</a>
            <span>{zh ? '品牌强调' : 'Brand accent'}</span>
          </div>
          <div className={styles.tones}>
            {(['success', 'warning', 'danger', 'info'] as const).map((tone, i) => {
              const Icon = [CheckIcon, WarningIcon, XIcon, InfoIcon][i]
              return (
                <span
                  key={tone}
                  style={{ background: 'var(--' + tone + '-surface)', color: 'var(--' + tone + ')' }}
                >
                  <Icon />
                  {zh
                    ? ['已保存', '容量不足', '读取失败', '仅自己可见'][i]
                    : ['Saved', 'Low storage', 'Read failed', 'Private'][i]}
                </span>
              )
            })}
          </div>
        </section>
        <section>
          <h3>{zh ? '表面与边界' : 'Surfaces & borders'}</h3>
          <div className={styles.surfaces}>
            {['canvas', 'shell', 'surface', 'field', 'elevated', 'hover', 'active', 'selected'].map(
              (s, i) => (
                <div key={s} style={{ background: 'var(--' + s + ')' }}>
                  <FolderIcon />
                  <strong>{s}</strong>
                  <span>海岸 · Coast</span>
                  <small>{i + 1}.25 MB</small>
                </div>
              ),
            )}
          </div>
          <div className={styles.lines}>
            {[
              'divider-subtle',
              'divider',
              'control-border',
              'control-hover-border',
              'control-border-strong',
              'focus-indicator',
            ].map(k => (
              <code key={k} style={{ borderColor: 'var(--' + k + ')' }}>
                {k}
              </code>
            ))}
          </div>
        </section>
      </div>
    </div>
  )
}
