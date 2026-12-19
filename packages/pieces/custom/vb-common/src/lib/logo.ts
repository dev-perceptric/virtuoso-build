export function vbLogo(letter: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#3F76FF"/><text x="32" y="42" font-family="Inter,Arial,sans-serif" font-size="28" font-weight="600" fill="#FFFFFF" text-anchor="middle">${letter}</text></svg>`
  return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`
}
