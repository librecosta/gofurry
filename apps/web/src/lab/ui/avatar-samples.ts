// Local Gallery artwork with landmarks for checking crop position and alpha.
export type Sample = 'landscape' | 'portrait' | 'square' | 'transparent'
const dimensions = { landscape: [1600, 1000], portrait: [1000, 1600], square: [1000, 1000], transparent: [1000, 1000] }

export function sampleImage(sample: Sample) {
  const canvas = document.createElement('canvas')
  const [width, height] = dimensions[sample]
  canvas.width = width
  canvas.height = height
  const g = canvas.getContext('2d')!
  g.translate((width - 1000) / 2, (height - 1000) / 2)
  const fill = (color: string, path: string) => {
    g.fillStyle = color
    g.fill(new Path2D(path))
  }
  if (sample !== 'transparent') {
    const sky = g.createLinearGradient(0, -300, 0, 550)
    sky.addColorStop(0, '#6594aa')
    sky.addColorStop(.6, '#f3b799')
    sky.addColorStop(1, '#ffe1ad')
    g.fillStyle = sky
    g.fillRect(-300, -300, 1600, 1600)
  }
  g.fillStyle = '#fff1bd'
  g.beginPath()
  g.arc(654, 322, 156, 0, 2 * Math.PI)
  g.fill()
  fill('#bc8080', 'M-300 340L-70 460L235 306L500 490L673 418L918 260L1300 360V800H-300Z')
  fill('#795c72', 'M-300 490L-90 390L56 465L331 214L573 471L722 390L889 492L1167 300L1300 480V760H-300Z')
  fill('#f9d4b8', 'M185 347L331 214L469 360L356 297L375 350L294 285L282 319L264 310Z')
  fill('#4b5269', 'M331 214L573 471L722 390L800 536L387 640L440 505L360 435L393 421Z')
  fill('#275561', 'M-300 445Q0 489 376 625L683 621Q1021 430 1300 373V725H-300Z')
  fill('#77b1ad', 'M-300 631H1300V1300H-300Z')
  fill('#ffe0a6', 'M573 645H714L655 662H758L598 683L676 697H507L636 674H547L656 651ZM551 720H696L602 739H666L524 754L584 735Z')
  fill('#173948', 'M-300 665Q135 680 580 925Q938 765 1300 706V1300H-300Z')
  function pine(x: number, y: number, size: number) {
    g.save()
    g.translate(x, y)
    g.scale(size, size)
    fill('#173948', 'M0 -100L-12 -65L-6 -69L-19 -40L-10 -43L-24 -15L-3 -18V2H3V-18L24 -15L10 -43L19 -40L6 -69L12 -65Z')
    g.restore()
  }
  for (const tree of [[-165, 725, 4], [45, 764, 3], [156, 812, 4.2], [295, 871, 2.9], [359, 883, 2], [840, 877, 2.9], [952, 868, 4], [1161, 817, 5]]) {
    pine(tree[0], tree[1], tree[2])
  }
  return new Promise<Blob | null>(resolve => canvas.toBlob(resolve, sample === 'transparent' ? 'image/png' : 'image/jpeg', .94))
}
