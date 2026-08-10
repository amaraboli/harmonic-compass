import { useState } from 'react';
import { chordDisplayName, pc } from '../engine/theory.js';
import { romanTemplate } from '../engine/knowledge.js';
import { updateSong, updateTemplate } from '../engine/storage.js';

function LibraryCard({ item, kind, onLoad, onDelete, onRefresh, relations }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({});
  const [keyPick, setKeyPick] = useState('');

  const romanStr = (item.romanTemplate || []).join(' – ');
  const cStr = (item.cChords || []).map(c => chordDisplayName(c, false)).join(' – ');
  const isSong = kind === 'songs';

  /* Songs with section markers get a per-section chord chart — the way a
     real lead sheet reads (Intro: ... / Verse: ... / Chorus: ...), with a
     repeat count instead of writing the loop out N times. Falls back to the
     old flat display for songs saved before sections existed. */
  const secBlocks = (isSong && item.sections && item.sections.length > 0)
    ? [...item.sections].sort((a, b) => a.at - b.at).map((s, i, arr) => {
        const end = i + 1 < arr.length ? arr[i + 1].at : item.chords.length;
        const chordSlice = (item.chords || []).slice(s.at, end);
        const romanSlice = (item.romanTemplate || []).slice(s.at, end);
        return {
          id: s.id,
          name: s.name,
          reps: s.reps,
          chordStr: chordSlice.map(c => chordDisplayName(c, false)).join(' – '),
          romanStr: romanSlice.join(' – '),
        };
      })
    : null;

  const startEdit = (e) => {
    e.stopPropagation();
    setDraft(isSong
      ? { title: item.title, artist: item.artist || '', label: item.label || '', notes: item.notes || '' }
      : { name: item.name || '', notes: item.notes || '' });
    setEditing(true);
  };
  const saveEdit = async (e) => {
    e.stopPropagation();
    if (isSong) await updateSong(item.id, draft);
    else await updateTemplate(item.id, draft);
    setEditing(false);
    onRefresh();
  };
  const handleLoad = () => {
    if (editing) return;
    onLoad(item, keyPick === '' ? null : parseInt(keyPick, 10));
  };

  const KEY_OPTS = [
    {pc:0,n:'C'},{pc:1,n:'D♭'},{pc:2,n:'D'},{pc:3,n:'E♭'},{pc:4,n:'E'},{pc:5,n:'F'},
    {pc:6,n:'F♯'},{pc:7,n:'G'},{pc:8,n:'A♭'},{pc:9,n:'A'},{pc:10,n:'B♭'},{pc:11,n:'B'},
  ];
  const homeKeyPc = isSong ? item.originalKey : 0;

  return (
    <div className={`lib-card ${isSong ? 'song' : 'template'}`} onClick={handleLoad}>
      <div className="lib-card-actions">
        {!editing && <button className="lib-card-action" onClick={startEdit}>edit</button>}
        {!editing && <button className="lib-card-action danger" onClick={(e)=>onDelete(item, e)}>delete</button>}
        {editing && <button className="lib-card-action" onClick={saveEdit}>save</button>}
        {editing && <button className="lib-card-action" onClick={(e)=>{e.stopPropagation(); setEditing(false);}}>cancel</button>}
      </div>

      {editing ? (
        <div onClick={e=>e.stopPropagation()} style={{display:'flex', flexDirection:'column', gap:'6px'}}>
          {isSong ? (
            <>
              <input className="lib-edit-field" value={draft.title} placeholder="title" onChange={e=>setDraft({...draft, title:e.target.value})} />
              <input className="lib-edit-field" value={draft.artist} placeholder="artist" onChange={e=>setDraft({...draft, artist:e.target.value})} />
              <input className="lib-edit-field" value={draft.label} placeholder="section (verse, chorus…)" onChange={e=>setDraft({...draft, label:e.target.value})} />
            </>
          ) : (
            <input className="lib-edit-field" value={draft.name} placeholder="name this template (optional)" onChange={e=>setDraft({...draft, name:e.target.value})} />
          )}
          <textarea className="lib-edit-field" value={draft.notes} placeholder="your understanding — why it works, improv ideas" style={{minHeight:'54px', resize:'vertical'}} onChange={e=>setDraft({...draft, notes:e.target.value})} />
        </div>
      ) : isSong ? (
        <>
          <div className="lib-card-head">
            <div className="lib-card-title italic">{item.title}</div>
            <div className="lib-card-meta">{item.originalKeyName} {item.mode}</div>
          </div>
          {item.artist && <div style={{fontFamily:'var(--mono)', fontSize:'10px', color:'var(--mute)', letterSpacing:'0.1em', marginBottom:'8px'}}>{item.artist}{item.label ? ' · ' + item.label : ''}</div>}
          {secBlocks ? (
            <div className="lib-card-sections">
              {secBlocks.map(sec => (
                <div key={sec.id} className="lib-card-section-row">
                  <div className="lib-card-section-name">
                    {sec.name}{sec.reps > 1 ? <span className="lib-card-section-reps"> ×{sec.reps}</span> : null}
                  </div>
                  <div className="lib-card-section-body">
                    <div className="lib-card-section-chords">{sec.chordStr}</div>
                    <div className="lib-card-section-roman">{sec.romanStr}</div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <>
              <div className="lib-card-roman">{romanStr}</div>
              <div className="lib-card-c">{cStr}</div>
            </>
          )}
          {item.notes && <div className="lib-card-notes">{item.notes}</div>}
          {item.timeSignature && (
            <div style={{fontFamily:'var(--mono)', fontSize:'9px', color:'var(--mute)', letterSpacing:'0.12em', marginTop:'8px', textTransform:'uppercase'}}>
              {item.timeSignature} · default {item.defaultBeats === 0.5 ? '½' : item.defaultBeats === 1.5 ? '1½' : item.defaultBeats} beat{item.defaultBeats===1?'':'s'}
            </div>
          )}
          {relations && relations.length > 0 && (
            <div className="lib-card-relation">
              same shape, different colors: {relations.slice(0,3).map(r => r.title).join(', ')}
            </div>
          )}
        </>
      ) : (
        <>
          <div className="lib-card-head">
            <div className="lib-card-title">{item.name || romanStr}</div>
            <div className="lib-card-meta">{item.mode}</div>
          </div>
          {item.name && <div className="lib-card-roman">{romanStr}</div>}
          <div className="lib-card-c">{cStr}</div>
          {item.notes && <div className="lib-card-notes">{item.notes}</div>}
          {item.relativeDurations && item.relativeDurations.some(d => d !== 1) && (
            <div style={{fontFamily:'var(--mono)', fontSize:'9px', color:'var(--gold)', letterSpacing:'0.08em', marginTop:'6px'}}>
              rhythm: {item.relativeDurations.map(d => d === 0.5 ? '½' : d === 1.5 ? '1½' : String(d)).join(' · ')}
            </div>
          )}
          {item.songCount > 0 && (
            <div className="lib-card-tag">
              <span className="pip-count">{item.songCount}</span> song{item.songCount===1?'':'s'} use this
              {item.sourceSongs && item.sourceSongs.length > 0 && (
                <span> · {item.sourceSongs.slice(0,2).map(s => s.songTitle).join(', ')}{item.sourceSongs.length > 2 ? '…' : ''}</span>
              )}
            </div>
          )}
          {relations && (
            <>
              {relations.variants.length > 0 && (
                <div className="lib-card-relation">same shape, different colors: {relations.variants.slice(0,2).map(r=>r.label).join(' · ')}</div>
              )}
              {relations.opens.length > 0 && (
                <div className="lib-card-relation">this opens: {relations.opens.slice(0,2).map(r=>r.label).join(' · ')}</div>
              )}
              {relations.extendsFrom.length > 0 && (
                <div className="lib-card-relation">begins with: {relations.extendsFrom.slice(0,2).map(r=>r.label).join(' · ')}</div>
              )}
            </>
          )}
        </>
      )}

      {!editing && (
        <div className="lib-card-load" onClick={e=>e.stopPropagation()}>
          <span>load in</span>
          <select value={keyPick} onChange={e=>setKeyPick(e.target.value)}>
            <option value="">{KEY_OPTS.find(k=>k.pc===homeKeyPc)?.n || 'C'}{isSong ? ' (original)' : ''}</option>
            {KEY_OPTS.filter(k=>k.pc!==homeKeyPc).map(k => <option key={k.pc} value={k.pc}>{k.n}</option>)}
          </select>
          <div className="lib-card-load-group">
            {secBlocks && (
              <button
                className="lib-card-load-unique"
                onClick={(e) => { e.stopPropagation(); onLoad(item, keyPick === '' ? null : parseInt(keyPick, 10), { uniqueOnly: true }); }}
                title="Load just the distinct sections once each — skip exact repeats"
              >unique →</button>
            )}
            <button onClick={handleLoad}>load →</button>
          </div>
        </div>
      )}
    </div>
  );
}



export { LibraryCard };
