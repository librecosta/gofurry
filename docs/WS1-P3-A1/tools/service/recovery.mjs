// Node 22+. Integer minute model, not observed R2 performance.
// 50 ordered claims/minute. Successful pass #1 rejoins AFTER five minutes.
// Arrivals are due groups, not the number of users or new uploads.
for (const perMinute of [5, 20, 25, 30]) {
  for (const hours of [6, 24, 48]) {
    let initial = hours * 60 * perMinute
    let remainingOld = initial
    let firstOldDrained, normal
    let due = [{ n: initial, old: true, first: true }]
    let head = 0
    let waiting = Array.from({length:6}, () => [])
    let outstanding = initial
    for (let minute = 0; minute < 30 * 24 * 60; minute++) {
      const active = waiting[minute % 6]
      due.push(...active)
      waiting[minute % 6] = []
      due.push({ n: perMinute, old: false, first: true })
      outstanding += perMinute
      let slots = 50
      while (slots > 0 && head < due.length) {
        const part = due[head]
        const done = Math.min(slots, part.n)
        if (part.first) {
          waiting[minute % 6].push({n:done,old:part.old,first:false})
        } else {
          outstanding -= done
          if (part.old) remainingOld -= done
        }
        slots -= done
        part.n -= done
        if (part.n === 0) head++
      }
      if (!remainingOld && firstOldDrained == null) firstOldDrained = minute
      if (!remainingOld && outstanding <= perMinute * 6) { normal = minute; break }
      if (!remainingOld && perMinute >= 25) break
    }
    console.log(JSON.stringify({per_min:perMinute, outage_h:hours, backlogged:initial,
      last_old_min:firstOldDrained, steady_min:normal ?? null, outstanding_on_stop:outstanding}))
  }
}
