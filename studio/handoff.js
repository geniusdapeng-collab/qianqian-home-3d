// The parent owns the 3D renderer. Only pass the approved demonstration fields.
const visit = document.createElement('button');
visit.id = 'visit3d';
visit.className = 'btn dark';
visit.textContent = '进入 3D 试演';
visit.onclick = () => {
  try {
    if (!p || !spacesReady(p)) throw Error('请先完成每一层的户型标定');
    if (p.pendingAnalysis) go(3);
    personalize(p);
    const data = editionData(p,true);
    $('theater')?.contentWindow.postMessage({kind:'pause'},'*');
    stopPreview();
    const tracks = data.scenes.map(s => voiceTrack(s,p));
    parent.showDesign(data, tracks, p.style, section === 3 ? activeScene : 0);
  } catch (error) { toast(error.message); }
};
document.querySelector('.bar .right').prepend(visit);
window.openSection = n => go(n);
window.canLeave = () => !dirty && !conflicts.size;

window.useNarration = (tracks,express) => {
  PACK.tracks = tracks;
  PACK.express = express;
};
