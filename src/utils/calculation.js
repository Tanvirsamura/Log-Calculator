export function inchesFromPercentage(percent) {
  if (percent >= 1 && percent <= 8) return 0
  if (percent >= 9 && percent <= 16) return 1
  if (percent >= 17 && percent <= 25) return 2
  if (percent >= 26 && percent <= 33) return 3
  if (percent >= 34 && percent <= 41) return 4
  if (percent >= 42 && percent <= 50) return 5
  if (percent >= 51 && percent <= 58) return 6
  if (percent >= 59 && percent <= 66) return 7
  if (percent >= 67 && percent <= 75) return 8
  if (percent >= 76 && percent <= 83) return 9
  if (percent >= 84 && percent <= 91) return 10
  if (percent >= 92 && percent <= 99) return 11
  if (percent === 100) return 12
  return 0
}

export function calculateLog(length, girth) {
  const l = Number(length)
  const g = Number(girth)
  if (!l || !g || g <= 0) return { rawOutput: 0, feet: 0, inches: 0 }

  const rawOutput = (g * g * l) / 2304
  let feet = Math.floor(rawOutput)
  const percentage = rawOutput === feet ? 0 : Math.round((rawOutput - feet) * 100)
  let inches = inchesFromPercentage(percentage)
  if (inches === 12) {
    feet += 1
    inches = 0
  }
  return { rawOutput: Number(rawOutput.toFixed(12)), feet, inches }
}

export function normalizeTotal(feet = 0, inches = 0) {
  const totalInches = Number(feet || 0) * 12 + Number(inches || 0)
  return {
    feet: Math.floor(totalInches / 12),
    inches: totalInches % 12,
  }
}

export function normalizeLogRows(rows) {
  const valid = rows.filter((row) => Number(row.girth) > 0 && Number(row.length) > 0)
  let totalFeet = 0
  let totalInches = 0
  valid.forEach((row) => {
    const calculated = calculateLog(row.length, row.girth)
    totalFeet += calculated.feet
    totalInches += calculated.inches
  })
  const normalized = normalizeTotal(totalFeet, totalInches)
  return {
    totalLogs: valid.length,
    totalFeet: normalized.feet,
    totalInches: normalized.inches,
  }
}

export function formatOutput(feet, inches) {
  return `${Number(feet || 0)} Feet ${Number(inches || 0)} Inches`
}

