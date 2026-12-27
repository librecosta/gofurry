import { createRoot } from 'react-dom/client'
import { Table, TableHeaderCell, TableCell } from '../src/ui/display/Table'

export function mount() {
  const host = document.createElement('div')
  host.dataset.workspaceDesign = ''
  host.style.cssText = 'position:fixed;inset:70px auto auto 0;width:240px'
  document.body.append(host)
  const root = createRoot(host)
  root.render(
    <>
      <Table caption="Empty">
        <tbody />
      </Table>
      <Table caption="One row" id="report">
        <thead>
          <tr>
            <TableHeaderCell colSpan={2}>Report</TableHeaderCell>
          </tr>
        </thead>
        <tbody>
          <tr>
            <TableHeaderCell scope="row" verticalAlign="top">
              Notes
            </TableHeaderCell>
            <TableCell overflow="wrap">海岸线 / WinterPortraitArchiveReferencePhotography2026</TableCell>
          </tr>
        </tbody>
        <tfoot>
          <tr>
            <TableCell colSpan={2}>1 note</TableCell>
          </tr>
        </tfoot>
      </Table>
      <Table caption="Unbroken">
        <tbody>
          <tr>
            <TableCell overflow="nowrap">2026-12-26 16:00:00 UTC · 12,345,678,900,000</TableCell>
            <td>MB</td>
          </tr>
        </tbody>
      </Table>
    </>,
  )
  return () => {
    root.unmount()
    host.remove()
  }
}
