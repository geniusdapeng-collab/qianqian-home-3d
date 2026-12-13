const paths={
  brand:'M2 10 12 2l10 8v10a1 1 0 0 1-1 1h-5V10l-4-3-5 4v10H3a1 1 0 0 1-1-1zM12 12v9',
  door:'M3 21h18M6 21V4l10-2v19M16 5h3v16M13 12v1',
  sun:'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0',
  book:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  cup:'M4 3v6a3 3 0 0 0 6 0V3M7 3v18M19 21V3q-5 3-4 11h4',
  film:'M2 7h20v13H2zM2 7V4l19-2 1 3zM4 11h16M7 7l3 4m4-4 3 4',
  moon:'M21 14A9.5 9.5 0 0 1 10 3a9.5 9.5 0 1 0 11 11Z',
  leaf:'M20 3C14 6 3 2 4 14c1 8 19 9 16-11ZM3 22l12-12',
  light:'M9 18c0-5-4-4-4-10a7 7 0 0 1 14 0c0 6-4 5-4 10ZM10 21h4',
  curtain:'M2 3h20M3 3v18h6L6 13Q9 10 9 3m12 0v18h-6l3-8q-3-3-3-10M3 13h3m12 0h3',
  temp:'M10 13V5a3 3 0 1 1 6 0v8a5 5 0 1 1-6 0ZM13 9v8M4 6h2m-2 5h2',
  expand:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
  sound:'M3 9v6h4l5 4V5L7 9H3m13-1q4 4 0 8m3-11q7 7 0 14',
  mute:'M3 9v6h4l5 4V5L7 9H3m13 0 6 6m-6 0 6-6',
  pen:'M3 21l1-5L17 3q1-1 2 0l2 2q1 1 0 2L8 20zM14 6l4 4M12 21h9',
  map:'M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16M15 5v16',
  down:'M6 9l6 6 6-6',
  pin:'M20 10q0 5-8 12Q4 15 4 10a8 8 0 1 1 16 0M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  close:'M5 5l14 14M5 19 19 5',
  settings:'M3 7h4m5 0h9M3 17h9m5 0h4M7 5h5v4H7zM12 15h5v4h-5z',
  play:'M6 3l14 9-14 9z',stop:'M5 5h14v14H5z',
  send:'M12 20V4m-7 7 7-7 7 7',
  photo:'M2 7h5l2-3h6l2 3h5v13H2zM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  star:'M10 4Q11 13 19 13 11 14 10 22 9 14 1 13 9 12 10 4ZM19 2v6m-3-3h6',
  help:'M22 12a10 10 0 1 0-20 0 10 10 0 1 0 20 0M9 9a3 3 0 1 1 4 3q-1 0-1 2m0 3v.1',
  switch:'M4 8h16l-4-4m4 12H4l4 4',
  clock:'M22 12a10 10 0 1 0-20 0 10 10 0 1 0 20 0M12 6v6l4 2'
}
export const icon=k=>`<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${paths[k]}"/></svg>`
export const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
export const btn=(id,key,title,caption='')=>`<button type="button" id="${id}" aria-label="${title}" title="${title}">${icon(key)}${caption?'<span>'+caption+'</span>':''}</button>`
