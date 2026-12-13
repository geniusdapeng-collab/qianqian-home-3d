// Original miniature portraits for the household team.
const palettes = [
  ['#e8b273','#4b3931','#226055'],['#dfaa8c','#623b2d','#f4ede3'],
  ['#b5d2c6','#433c3c','#ce744f'],['#ecc78c','#573626','#42505b'],
  ['#bfcfac','#303633','#f8e3ab'],['#b9cad0','#2f3946','#576d7b'],['#f2c8b3','#905244','#4c7b73']
]
export function portrait(i){
  const [bg,hair,shirt]=palettes[i]
  const fringe=[
    'M10 23Q13 3 29 9Q42 11 39 25Q32 21 28 15Q23 22 10 23',
    'M9 23Q8 9 23 8Q41 8 39 25L32 18L32 22L20 21L16 17L15 22Z',
    'M11 20Q6 8 21 9L17 4L30 9Q41 10 37 24L33 18L26 21L27 17Z',
    'M11 23Q7 9 21 9Q41 5 37 24L32 15L13 19Z',
    'M9 25Q7 10 24 8Q41 8 39 25L34 20L32 14Q28 20 15 20Z',
    'M11 24Q7 8 22 9Q38 5 37 23L32 17H15Z',
    'M9 25Q8 7 25 8Q41 8 38 26L34 23L31 16Q22 23 13 20L12 26Z'
  ][i]
  const glasses=[2,3,6].includes(i)
  return `<svg width="42" height="42" aria-hidden="true" viewBox="0 0 48 48" style="border-radius:50%;flex:none">
    <rect width="48" height="48" fill="${bg}"/>
    ${[0,1,4,6].includes(i)?`<path fill="${hair}" d="M8 36Q11 29 10 20Q10 9 24 9Q38 9 38 20L40 36Q28 44 8 36"/>`:''}
    ${i===4?'<circle cx="28" cy="8" r="7" fill="'+hair+'"/>':''}
    <path fill="${shirt}" d="M3 52Q6 37 24 37Q42 37 45 52"/>
    <path d="M20 34V39Q24 44 28 39V34" fill="#eeaf87"/>
    <rect x="10" y="23" width="28" height="6" rx="3" fill="#f6b88b"/>
    <rect x="12" y="10" width="24" height="27" rx="12" fill="#ffd1a3"/>
    <path fill="${hair}" d="${fringe}"/>
    <path stroke="#462c26" stroke-width="2" d="M19 24V25M29 24V25" stroke-linecap="round"/>
    ${glasses?'<g stroke="#4c3a32" stroke-width="1.2" fill="none"><circle cx="18.5" cy="24.5" r="4"/><circle cx="29.5" cy="24.5" r="4"/><path d="M22.5 24h3"/></g>':''}
    <path stroke="#a45344" fill="none" stroke-width="1.5" stroke-linecap="round" d="M21.5 30Q24 32.5 26.5 30"/>
    </svg>`
}
